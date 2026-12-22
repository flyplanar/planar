/** Shared metadata and deadlines for requests initiated by the mobile app. */
export const APP_USER_AGENT = 'Planar/1.0.0 (mobile)';
export const APP_USER_AGENT_HEADERS = { 'User-Agent': APP_USER_AGENT } as const;

export class NetworkRequestError extends Error {
  override name = 'NetworkRequestError';

  constructor(readonly kind: 'unavailable' | 'timeout') {
    super(kind === 'timeout' ? 'Network request timed out' : 'Network request failed');
  }
}

/** Keeps the deadline active while the response body is being consumed. */
export async function requestWithTimeout<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  consume: (response: Response) => Promise<T>,
  userAgent: string = APP_USER_AGENT,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = new Headers(init.headers);
  headers.set('User-Agent', userAgent);

  try {
    let response: Response;
    try {
      response = await fetch(url, { ...init, headers, signal: controller.signal });
    } catch {
      throw new NetworkRequestError(controller.signal.aborted ? 'timeout' : 'unavailable');
    }
    return await consume(response);
  } catch (error) {
    if (controller.signal.aborted) throw new NetworkRequestError('timeout');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
