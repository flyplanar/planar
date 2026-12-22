import type { PlanarInstanceCredentials } from '@/providers/instance';
import { requestWithTimeout } from '@/network/request';
import { setBackupRetryAfter } from './storage';
import { retryAfterTimestamp } from './pure';

const TIMEOUT_MS = 30_000;

export class BackupApiError extends Error {
  override name = 'BackupApiError';

  constructor(readonly status: number, readonly retryAt: number | null = null) {
    super(`backup-http-${status}`);
  }
}

export class BackupResponseError extends Error {
  override name = 'BackupResponseError';

  constructor() {
    super('backup-invalid-response');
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
  });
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
  return jsonRequest(credentials, `/v1/backup/tracks/${encodeURIComponent(id)}`, { method: 'GET' });
}

async function jsonRequest(credentials: PlanarInstanceCredentials, path: string, init: RequestInit): Promise<unknown> {
  return request(credentials, path, init, async (response) => {
    if (!response.ok) throw backupError(response);
    try {
      return await response.json();
    } catch {
      throw new BackupResponseError();
    }
  });
}

async function emptyRequest(credentials: PlanarInstanceCredentials, path: string, init: RequestInit): Promise<void> {
  await request(credentials, path, init, async (response) => {
    if (!response.ok) throw backupError(response);
    return undefined;
  });
}

async function request<T>(
  credentials: PlanarInstanceCredentials,
  path: string,
  init: RequestInit,
  consume: (response: Response) => Promise<T>,
): Promise<T> {
  try {
    return await requestWithTimeout(
      `${credentials.url}${path}`,
      {
        ...init,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${credentials.token}`,
          ...init.headers,
        },
      },
      TIMEOUT_MS,
      consume,
    );
  } catch (error) {
    if (error instanceof BackupApiError && error.retryAt !== null) {
      await setBackupRetryAfter(error.retryAt).catch(() => undefined);
    }
    throw error;
  }
}

function backupError(response: Response): BackupApiError {
  const retryAt = response.status === 429 ? retryAfterTimestamp(response.headers.get('Retry-After'), Date.now()) : null;
  return new BackupApiError(response.status, retryAt);
}
