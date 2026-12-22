import { fetchPinned } from './instance-certificate';
import { acceptedRisk, type AcceptedRisk } from './instance-trust';

/** Shared metadata and deadlines for requests initiated by the mobile app. */
export const APP_USER_AGENT = 'Planar/1.0.0 (mobile)';
export const APP_USER_AGENT_HEADERS = { 'User-Agent': APP_USER_AGENT } as const;

export class NetworkRequestError extends Error {
  override name = 'NetworkRequestError';

  constructor(readonly kind: 'unavailable' | 'timeout') {
    super(kind === 'timeout' ? 'Network request timed out' : 'Network request failed');
  }
}

/**
 * Keeps the deadline active while the response body is being consumed.
 * `trial` allows a server the user has not accepted yet, for this request only: it must not carry anything private.
 */
export async function requestWithTimeout<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  consume: (response: Response) => Promise<T>,
  userAgent: string = APP_USER_AGENT,
  trial?: AcceptedRisk,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = new Headers(init.headers);
  headers.set('User-Agent', userAgent);

  try {
    let response: Response;
    try {
      const risk = trial ?? (await acceptedRisk(url));
      if (risk?.fingerprint) {
        response = await fetchPinned(url, { ...init, headers, signal: controller.signal }, timeoutMs, risk.fingerprint);
      } else {
        // iOS lets plain HTTP through for self-hosted instances: only the one the user accepted may use it.
        if (!url.startsWith('https:') && !risk) throw new Error('Plain HTTP was not accepted for this server');
        response = await fetch(url, { ...init, headers, signal: controller.signal });
      }
    } catch {
      throw new NetworkRequestError(controller.signal.aborted ? 'timeout' : 'unavailable');
    }
    return await consume(response);
  } catch (error) {
    if (controller.signal.aborted) throw new NetworkRequestError('timeout');
    // An answer given up halfway would go on downloading: cancelling its reader does not close the connection.
    controller.abort();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
