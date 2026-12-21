/** Shared metadata and deadlines for requests initiated by the mobile app. */
export const APP_USER_AGENT = 'Planar/0.1.0 (mobile)';
export const APP_USER_AGENT_HEADERS = { 'User-Agent': APP_USER_AGENT } as const;

/** Keeps the deadline active while the response body is being consumed. */
export async function requestWithTimeout<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  consume: (response: Response) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = new Headers(init.headers);
  headers.set('User-Agent', APP_USER_AGENT);

  try {
    const response = await fetch(url, { ...init, headers, signal: controller.signal });
    return await consume(response);
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Network request timed out');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
