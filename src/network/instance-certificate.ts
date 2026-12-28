/** The native side that reads and accepts certificates the system does not trust (iOS only for now). */
import { requireOptionalNativeModule } from 'expo';

export interface ServerCertificate {
  /** The system accepts it: there is nothing to ask. */
  trusted: boolean;
  problem: 'unknown-authority' | 'expired' | 'other-address';
  /** SHA-256, lowercase hexadecimal. */
  fingerprint: string;
  name: string;
}

interface InstanceTrustModule {
  inspect(url: string, timeoutMs: number): Promise<ServerCertificate | null>;
  request(request: {
    url: string;
    method: string;
    headers: Record<string, string>;
    body: string | null;
    timeoutMs: number;
    fingerprint: string;
  }): Promise<{ status: number; headers: Record<string, string>; body: string }>;
}

const native = requireOptionalNativeModule<InstanceTrustModule>('InstanceTrust');

/** The certificate a server presents when the system refuses it, or null when that is not the problem. */
export async function untrustedCertificate(url: string): Promise<ServerCertificate | null> {
  if (!native || !url.startsWith('https:')) return null;
  const certificate = await native.inspect(url, 10_000).catch(() => null);
  return certificate && !certificate.trusted ? certificate : null;
}

/** `fetch` for a server whose certificate the user accepted. Bodies are text, which is all an instance speaks. */
export async function fetchPinned(url: string, init: RequestInit, timeoutMs: number, fingerprint: string): Promise<Response> {
  if (!native) throw new Error('Pinned certificates are not available on this platform');
  const headers: Record<string, string> = {};
  new Headers(init.headers).forEach((value, name) => {
    headers[name] = value;
  });
  const sent = native.request({
    url,
    method: init.method ?? 'GET',
    headers,
    body: typeof init.body === 'string' ? init.body : null,
    timeoutMs,
    fingerprint,
  });
  const stopped = new Promise<never>((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('Request stopped'))));
  const answer = await Promise.race([sent, stopped]);
  const empty = answer.status === 204 || answer.status === 304;
  return new Response(empty ? null : answer.body, { status: answer.status, headers: answer.headers });
}
