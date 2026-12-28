import type { PlanarInstanceCredentials } from '@/providers/instance';
import { requestWithTimeout } from '@/network/request';
import { interruptible } from '@/tracking/reset-guard';
import { setBackupRetryAfter } from './storage';
import { BackupResponseError, classifyApiStatus, retryAfterTimestamp, type ApiOutcome } from './pure';

const TIMEOUT_MS = 30_000;
/** A long track weighs several megabytes. The instance itself gives up after two minutes. */
const TRACK_TIMEOUT_MS = 110_000;

export class BackupApiError extends Error {
  override name = 'BackupApiError';

  constructor(readonly status: number, readonly outcome: ApiOutcome, readonly retryAt: number | null = null) {
    super(`backup-http-${status}`);
  }
}

export async function getBackupManifest(credentials: PlanarInstanceCredentials): Promise<unknown> {
  return jsonRequest(credentials, '/v1/backup/manifest', { method: 'GET' });
}

export async function sendBackupFlights(
  credentials: PlanarInstanceCredentials,
  items: readonly { id: string; revision: string; data: Record<string, unknown> }[],
): Promise<unknown> {
  return jsonRequest(credentials, '/v1/backup/flights', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
}

export async function sendBackupTrack(
  credentials: PlanarInstanceCredentials,
  id: string,
  payload: unknown,
): Promise<void> {
  await emptyRequest(credentials, `/v1/backup/tracks/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, TRACK_TIMEOUT_MS);
}

export async function sendBackupDeletions(
  credentials: PlanarInstanceCredentials,
  flights: readonly string[],
  tracks: readonly string[],
): Promise<void> {
  await emptyRequest(credentials, '/v1/backup/deletions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ flights, tracks }),
  });
}

export async function getBackupFlights(credentials: PlanarInstanceCredentials, after: string | null): Promise<unknown> {
  const query = new URLSearchParams({ limit: '200', ...(after === null ? {} : { after }) });
  return jsonRequest(credentials, `/v1/backup/flights?${query.toString()}`, { method: 'GET' });
}

export async function getBackupTrack(credentials: PlanarInstanceCredentials, id: string): Promise<unknown> {
  return jsonRequest(credentials, `/v1/backup/tracks/${encodeURIComponent(id)}`, { method: 'GET' }, TRACK_TIMEOUT_MS);
}

async function jsonRequest(credentials: PlanarInstanceCredentials, path: string, init: RequestInit, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  return request(credentials, path, init, async (response) => {
    if (!response.ok) throw await backupError(response);
    try {
      return await response.json();
    } catch {
      throw new BackupResponseError();
    }
  }, timeoutMs);
}

async function emptyRequest(credentials: PlanarInstanceCredentials, path: string, init: RequestInit, timeoutMs = TIMEOUT_MS): Promise<void> {
  await request(credentials, path, init, async (response) => {
    if (!response.ok) throw await backupError(response);
    return undefined;
  }, timeoutMs);
}

async function request<T>(
  credentials: PlanarInstanceCredentials,
  path: string,
  init: RequestInit,
  consume: (response: Response) => Promise<T>,
  timeoutMs: number,
): Promise<T> {
  try {
    return await interruptible(requestWithTimeout(
      `${credentials.url}${path}`,
      {
        ...init,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${credentials.token}`,
          ...init.headers,
        },
      },
      timeoutMs,
      consume,
    ));
  } catch (error) {
    if (error instanceof BackupApiError && error.retryAt !== null) {
      await setBackupRetryAfter(error.retryAt).catch(() => undefined);
    }
    throw error;
  }
}

async function backupError(response: Response): Promise<BackupApiError> {
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  const outcome = classifyApiStatus(response.status, typeof body?.error === 'string' ? body.error : null);
  const retryAt = outcome === 'rate-limited' ? retryAfterTimestamp(response.headers.get('Retry-After'), Date.now()) : null;
  return new BackupApiError(response.status, outcome, retryAt);
}
