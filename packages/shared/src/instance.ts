import { ProviderError, type FlightStatusReport, type StatusFetch } from './aerodatabox.ts';
import { isPlace, type AircraftPosition } from './aircraft-trace.ts';
import type { InboundFlight } from './inbound.ts';
import type { RouteFlight } from './route-search.ts';
import type { StatusProviderId } from './status-provider.ts';

export interface PlanarInstanceStatusQuery {
  instanceUrl?: string;
  key: string;
  flightNumber: string;
  date: string;
  from?: string | null;
  to?: string | null;
}

export interface PlanarInstanceAttribution {
  name: string;
  url: string;
}

/** Accepts plain HTTP: whoever sends a request there must have the user's agreement first. */
export function normalisePlanarInstanceUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new ProviderError('format', 'Instance URL must be a valid address');
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname || url.username || url.password || url.search || url.hash) {
    throw new ProviderError('format', 'Instance URL must use HTTPS or HTTP and cannot include credentials or query values');
  }
  return url.toString().replace(/\/+$/, '');
}

/** Addresses to try for what the user typed: without a scheme, HTTPS first and plain HTTP next. */
export function planarInstanceUrls(typed: string): string[] {
  const address = typed.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(address)) return [normalisePlanarInstanceUrl(address)];
  return [normalisePlanarInstanceUrl(`https://${address}`), normalisePlanarInstanceUrl(`http://${address}`)];
}

/** Whether an address belongs to a home network or a VPN (Tailscale included), as far as its name or number tells. */
export function isPrivateHost(host: string): boolean {
  const name = host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  const ip = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(name);
  if (ip) {
    const a = Number(ip[1]);
    const b = Number(ip[2]);
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  if (name.includes(':')) return name === '::1' || /^f[cd]|^fe[89ab]/.test(name);
  return !name.includes('.') || /\.(local|lan|home|internal|localhost|test|home\.arpa|ts\.net)$/.test(name);
}

/** The instance answers, but cannot do this: its version is too old, or it has no flight data key. */
export class InstanceLacksError extends ProviderError {
  override name = 'InstanceLacksError';
  readonly reason: 'outdated' | 'no-key';
  constructor(reason: InstanceLacksError['reason']) {
    super('http', reason === 'outdated' ? 'The Planar instance is too old for this' : 'The Planar instance has no flight data key');
    this.reason = reason;
  }
}

type InstanceAccess = Pick<PlanarInstanceStatusQuery, 'instanceUrl' | 'key'>;

/** One authenticated request; null for a 404, which an instance without that route answers as well. */
async function askInstance(access: InstanceAccess, path: string, get: StatusFetch): Promise<Record<string, unknown> | null> {
  const instanceUrl = normalisePlanarInstanceUrl(access.instanceUrl ?? '');
  const response = await get(`${instanceUrl}${path}`, { headers: { Accept: 'application/json', Authorization: `Bearer ${access.key.trim()}` } });
  if (response.status === 404) return null;
  if (response.status === 401) throw new ProviderError('auth', 'The Planar instance rejected its token');
  if (response.status === 429) throw new ProviderError('quota', 'The Planar instance rate limit was reached');
  if (response.status === 400) throw new ProviderError('format', 'The Planar instance rejected the flight query');
  // A proxy in front of an instance that restarts answers 503 too.
  if (response.status === 503 && ((await response.json().catch(() => null)) as { error?: unknown } | null)?.error === 'provider_not_configured') throw new InstanceLacksError('no-key');
  if (response.status < 200 || response.status >= 300) throw new ProviderError('http', `Planar instance returned ${response.status}`);
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object') throw new ProviderError('format', 'The Planar instance returned an invalid response');
  return body as Record<string, unknown>;
}

/** An IATA code, or the ICAO one of an airport without it. */
function airportCodeOf(value: string | null | undefined): string {
  const code = value?.trim().toUpperCase() ?? '';
  if (!/^[A-Z]{3,4}$/.test(code)) throw new ProviderError('format', 'Airport codes must contain three or four letters');
  return code;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function flightPath(query: PlanarInstanceStatusQuery, part = ''): string {
  const number = query.flightNumber.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z0-9]{2,12}$/.test(number) || !DATE.test(query.date)) throw new ProviderError('format', 'Flight number and date are required');
  return `/v1/flights/${encodeURIComponent(number)}/${query.date}${part}?from=${airportCodeOf(query.from)}&to=${airportCodeOf(query.to)}`;
}

function attributionOf(value: unknown): PlanarInstanceAttribution {
  const { name, url } = (value ?? {}) as Partial<PlanarInstanceAttribution>;
  if (typeof name !== 'string' || typeof url !== 'string') throw new ProviderError('format', 'The Planar instance returned invalid provider attribution');
  try {
    if (new URL(url).protocol !== 'https:') throw new Error('insecure attribution');
  } catch {
    throw new ProviderError('format', 'The Planar instance returned an invalid provider attribution URL');
  }
  return { name, url };
}

function reportOf(body: Record<string, unknown>): FlightStatusReport {
  if (!body.report || typeof body.report !== 'object') throw new ProviderError('format', 'The Planar instance response is missing its report');
  const report = body.report as FlightStatusReport;
  return {
    ...report,
    provider: 'instance',
    // The source keeps its own terms of use, even through an instance.
    source: String(report.provider ?? ''),
    attribution: attributionOf(body.attribution),
  };
}

/** Status of a flight, with the attribution of the provider the instance asked. */
export async function fetchPlanarInstanceStatus(query: PlanarInstanceStatusQuery, get: StatusFetch): Promise<FlightStatusReport | null> {
  const body = await askInstance(query, flightPath(query), get);
  return body && reportOf(body);
}

const positionOf = (value: unknown): AircraftPosition | null => {
  const p = value as Partial<AircraftPosition> | null;
  if (!p || typeof p.t !== 'number' || !isPlace(p.lat, p.lon)) return null;
  const number = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  return { t: p.t, lat: p.lat!, lon: p.lon!, altitudeFt: number(p.altitudeFt), groundSpeedKt: number(p.groundSpeedKt), trackDeg: number(p.trackDeg) };
};

/** The flight the aircraft makes just before; null when the instance does not know it or is too old to tell. */
export async function fetchPlanarInstanceInbound(query: PlanarInstanceStatusQuery, get: StatusFetch): Promise<InboundFlight | null> {
  const body = await askInstance(query, flightPath(query, '/inbound'), get);
  return body && { report: reportOf(body), position: positionOf(body.position) };
}

/** The path a finished flight flew, when the instance has it from FlightAware; empty otherwise. */
export async function fetchPlanarInstanceTrack(query: PlanarInstanceStatusQuery, get: StatusFetch): Promise<AircraftPosition[]> {
  const body = await askInstance(query, flightPath(query, '/track'), get);
  return Array.isArray(body?.positions) ? body.positions.flatMap((p) => positionOf(p) ?? []) : [];
}

/** Where the aircraft of a flight is, when the instance has it from FlightAware; null otherwise, or on an instance too old to tell. */
export async function fetchPlanarInstancePosition(query: PlanarInstanceStatusQuery, get: StatusFetch): Promise<AircraftPosition | null> {
  const body = await askInstance(query, flightPath(query, '/position'), get);
  return body && positionOf(body.position);
}

/** The provider an instance asks, and those it has a key for. */
export interface InstanceProvider {
  current: Exclude<StatusProviderId, 'instance'>;
  available: Exclude<StatusProviderId, 'instance'>[];
  /** This account may change it: it is the same for everyone on the instance. */
  canChange: boolean;
}

export function parseInstanceProvider(value: unknown): InstanceProvider | null {
  const body = value as { current?: unknown; available?: unknown; canChange?: unknown } | null;
  const known = (id: unknown): id is InstanceProvider['current'] => id === 'aerodatabox' || id === 'flightaware' || id === 'airlabs';
  if (!body || !known(body.current) || !Array.isArray(body.available)) return null;
  return { current: body.current, available: body.available.filter(known), canChange: body.canChange === true };
}

export interface InstanceRoute {
  flights: RouteFlight[];
  /** Null when no provider of the instance lists a flight. */
  attribution: PlanarInstanceAttribution | null;
}

export async function fetchPlanarInstanceRoute(query: InstanceAccess & { from: string; to: string; date: string }, get: StatusFetch): Promise<InstanceRoute> {
  if (!DATE.test(query.date)) throw new ProviderError('format', 'A date is required');
  const body = await askInstance(query, `/v1/routes/${airportCodeOf(query.from)}/${airportCodeOf(query.to)}/${query.date}`, get);
  // A route without flights is an empty list: only an instance that does not have this answers 404.
  if (!body) throw new InstanceLacksError('outdated');
  if (!Array.isArray(body.flights)) throw new ProviderError('format', 'The Planar instance returned an invalid list of flights');
  const text = (value: unknown) => (typeof value === 'string' && value ? value : null);
  const time = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
  const flights = body.flights.flatMap((value: unknown): RouteFlight[] => {
    const flight = value as Partial<Record<keyof RouteFlight, unknown>> | null;
    const number = text(flight?.number);
    return flight && number
      ? [{
          number, airline: text(flight.airline), aircraft: text(flight.aircraft),
          departureAt: time(flight.departureAt), arrivalAt: time(flight.arrivalAt),
          departureLocal: text(flight.departureLocal), arrivalLocal: text(flight.arrivalLocal),
        }]
      : [];
  });
  return { flights, attribution: flights.length ? attributionOf(body.attribution) : null };
}

/** Requests to its providers an instance counted, and what it allows; a null limit means there is none. */
export interface InstanceUsage {
  /** The connected account, since midnight UTC. */
  day: { used: number; limit: number | null };
  /** Every account of the instance, since the first of the month, UTC. */
  month: { used: number; limit: number | null };
  /** When it said so (ms). */
  at: number;
}

/** Reads the `X-Planar-Usage` header, "day=3/30, month=45/200"; null when it is missing or something else. */
export function parseInstanceUsage(header: string | null | undefined, now: number): InstanceUsage | null {
  const count = (name: string) => {
    const found = new RegExp(`(?:^|,)\\s*${name}=(\\d+)(?:/(\\d+))?\\s*(?=,|$)`).exec(header ?? '');
    return found && { used: Number(found[1]), limit: found[2] === undefined ? null : Number(found[2]) };
  };
  const day = count('day');
  const month = count('month');
  return day && month ? { day, month, at: now } : null;
}

/** The usage as of now: each count starts again at zero with its day or month, UTC. */
export function currentInstanceUsage(usage: InstanceUsage, now: number): InstanceUsage {
  const same = (length: number) => new Date(usage.at).toISOString().slice(0, length) === new Date(now).toISOString().slice(0, length);
  return { at: usage.at, day: same(10) ? usage.day : { ...usage.day, used: 0 }, month: same(7) ? usage.month : { ...usage.month, used: 0 } };
}

/** Requests the instance still allows; null without a limit. */
export function instanceRequestsLeft({ day, month }: InstanceUsage): number | null {
  const left = [day, month].flatMap(({ used, limit }) => (limit === null ? [] : [Math.max(0, limit - used)]));
  return left.length ? Math.min(...left) : null;
}
