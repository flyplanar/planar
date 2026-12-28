/** Requests to a relay. It is a stranger's server: what it answers is checked, and it never gets a key. */
import { readLimited } from '@/network/read-limited';
import { requestWithTimeout } from '@/network/request';
import { fromBase64Url, PACKET_LIMIT, type Slot } from './protocol';

const TIMEOUT_MS = 20_000;
/** Every answer but a packet is a few lines of JSON. */
const ANSWER_LIMIT = 4096;
const readJson = async (response: Response): Promise<unknown> => JSON.parse(new TextDecoder().decode(await readLimited(response, ANSWER_LIMIT)));

export type RelayRefusal =
  | 'unknown' // No such space, or the token does not open it.
  | 'used'
  | 'gone'
  | 'stale'
  | 'full'
  | 'later' // Too many requests, or too busy.
  | 'other';

export class RelayError extends Error {
  override name = 'RelayError';
  readonly refusal: RelayRefusal;
  readonly closedBy: 'owner' | 'reader' | 'expired' | null;
  readonly revision: number | null;
  readonly retryAfterMs: number;
  constructor(refusal: RelayRefusal, details: { closedBy?: unknown; revision?: unknown; retryAfterMs?: number } = {}) {
    super(`relay: ${refusal}`);
    this.refusal = refusal;
    this.closedBy = details.closedBy === 'owner' || details.closedBy === 'reader' || details.closedBy === 'expired' ? details.closedBy : null;
    this.revision = revisionOf(details.revision);
    this.retryAfterMs = details.retryAfterMs ?? 0;
  }
}

/** Far beyond any real use, and still far from the largest number the relay accepts. */
const MAX_REVISION = 1e15;
const revisionOf = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < MAX_REVISION ? value : null);

const REFUSALS: Record<string, RelayRefusal> = {
  not_found: 'unknown',
  invite_used: 'used',
  gone: 'gone',
  stale_revision: 'stale',
  relay_full: 'full',
  slow_down: 'later',
  busy: 'later',
};

interface Call {
  relay: string;
  path: string;
  method: 'GET' | 'PUT' | 'POST' | 'DELETE';
  token?: string;
  headers?: Record<string, string>;
  body?: string | Uint8Array;
}

async function call<T>({ relay, path, method, token, headers, body }: Call, read: (response: Response) => Promise<T>): Promise<T> {
  // A relay on the developer's own machine, in development only.
  const trial = __DEV__ && relay.startsWith('http://localhost') ? { fingerprint: null } : undefined;
  return requestWithTimeout(
    `${relay}${path}`,
    {
      method,
      credentials: 'omit',
      // No relay sends its visitors elsewhere: the tokens stay with the one the user agreed to.
      redirect: 'error',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : body ? { 'Content-Type': 'application/octet-stream' } : {}),
        ...headers,
      },
      body: body as BodyInit | undefined,
    },
    TIMEOUT_MS,
    async (response) => {
      if (response.ok) return read(response);
      const answer = (await readJson(response).catch(() => null)) as { error?: unknown; closedBy?: unknown; revision?: unknown } | null;
      // Without the relay's own word for it, a 404 or 410 may come from any server in between.
      const refusal = (typeof answer?.error === 'string' && REFUSALS[answer.error]) || (response.status === 429 || response.status === 503 ? 'later' : 'other');
      const seconds = Number(response.headers.get('retry-after'));
      throw new RelayError(refusal, { ...answer, retryAfterMs: Number.isFinite(seconds) ? Math.min(Math.max(seconds, 0), 3600) * 1000 : 0 });
    },
    undefined,
    trial,
  );
}

/** Reads the answer all the same: left alone, one without end would go on filling the memory. */
const nothing = async (response: Response) => void (await readLimited(response, ANSWER_LIMIT));
const at = (space: string, rest = '') => `/v1/spaces/${space}${rest}`;

type Revisions = Record<Slot, number>;
function revisionsOf(value: unknown): Revisions {
  const { history, upcoming } = (value ?? {}) as Partial<Record<Slot, unknown>>;
  const result = { history: revisionOf(history), upcoming: revisionOf(upcoming) };
  if (result.history === null || result.upcoming === null) throw new RelayError('other');
  return result as Revisions;
}

/** Opens a space for a friend to join, or puts back one the relay lost (`reader`: they had already joined). */
export const putSpace = (relay: string, space: string, token: string, given: { invite: string } | { reader: string }) =>
  call({ relay, path: at(space), method: 'PUT', token, body: JSON.stringify(given) }, nothing);

export const claimSpace = (relay: string, space: string, invite: string, reader: string) =>
  call({ relay, path: at(space, '/claim'), method: 'POST', body: JSON.stringify({ invite, reader }) }, nothing);

export const deleteSpace = (relay: string, space: string, token: string) => call({ relay, path: at(space), method: 'DELETE', token }, nothing);

export const readSpace = (relay: string, space: string, token: string) =>
  call({ relay, path: at(space), method: 'GET', token }, async (response) => {
    const answer = (await readJson(response)) as { role?: unknown; packets?: unknown; reader?: unknown; inviteExpiresAt?: unknown } | null;
    let reader: string | null = null;
    if (typeof answer?.reader === 'string') {
      fromBase64Url(answer.reader, 32);
      reader = answer.reader;
    }
    const expires = typeof answer?.inviteExpiresAt === 'string' ? Date.parse(answer.inviteExpiresAt) : NaN;
    return { role: answer?.role, packets: revisionsOf(answer?.packets), reader, inviteExpiresAt: Number.isFinite(expires) ? expires : null };
  });

export const writePacket = (relay: string, space: string, token: string, slot: Slot, revision: number, packet: Uint8Array) =>
  call({ relay, path: at(space, `/packets/${slot}`), method: 'PUT', token, headers: { 'Relay-Revision': String(revision) }, body: packet }, nothing);

export const readPacket = (relay: string, space: string, token: string, slot: Slot) =>
  call({ relay, path: at(space, `/packets/${slot}`), method: 'GET', token }, async (response) => {
    const revision = revisionOf(Number(response.headers.get('relay-revision')));
    if (!revision) throw new RelayError('other');
    return { revision, packet: await readLimited(response, PACKET_LIMIT[slot]) };
  });

/** Whether a Planar relay answers there: it refuses a made-up space in its own words. */
export async function isRelay(relay: string): Promise<boolean> {
  try {
    await call({ relay, path: at('A'.repeat(22)), method: 'GET', token: 'A'.repeat(43) }, nothing);
    return false;
  } catch (error) {
    if (error instanceof RelayError) return error.refusal === 'unknown';
    throw error;
  }
}
