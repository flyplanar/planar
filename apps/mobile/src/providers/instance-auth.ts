import { normalisePlanarInstanceUrl } from '@planar/shared';

export const INSTANCE_REDIRECT_URI = 'planar://instance';

export type AuthCallbackError = 'state-mismatch' | 'access-denied' | 'invalid-callback';

export class InstanceAuthError extends Error {
  override name = 'InstanceAuthError';
  readonly reason: AuthCallbackError;

  constructor(reason: AuthCallbackError) {
    super(reason);
    this.reason = reason;
  }
}

/** Base64url without padding, implemented without relying on Buffer or browser globals. */
export function base64UrlEncode(bytes: Uint8Array): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const hasB = i + 1 < bytes.length;
    const hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1]! : 0;
    const c = hasC ? bytes[i + 2]! : 0;
    result += alphabet[a >> 2];
    result += alphabet[((a & 3) << 4) | (b >> 4)];
    if (hasB) result += alphabet[((b & 15) << 2) | (c >> 6)];
    if (hasC) result += alphabet[c & 63];
  }
  return result;
}

export function sha256Base64ToUrl(value: string): string {
  return value.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function isValidCodeVerifier(value: string): boolean {
  return value.length >= 43 && value.length <= 128 && /^[A-Za-z0-9._~-]+$/.test(value);
}

export function createConnectUrl(
  instanceUrl: string,
  state: string,
  challenge: string,
  device: string,
): string {
  const baseUrl = normalisePlanarInstanceUrl(instanceUrl);
  const url = new URL(`${baseUrl}/connect`);
  url.searchParams.set('redirect_uri', INSTANCE_REDIRECT_URI);
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (device.trim()) url.searchParams.set('device', device.trim().slice(0, 80));
  return url.toString();
}

/** State is checked before looking at either the denial flag or one-time code. */
export function readAuthCallback(callbackUrl: string, expectedState: string): string {
  let callback: URL;
  try {
    callback = new URL(callbackUrl);
  } catch {
    throw new InstanceAuthError('invalid-callback');
  }
  if (callback.protocol !== 'planar:' || callback.hostname !== 'instance' || callback.pathname !== '') {
    throw new InstanceAuthError('invalid-callback');
  }
  if (!expectedState || callback.searchParams.getAll('state').length !== 1 || callback.searchParams.get('state') !== expectedState) {
    throw new InstanceAuthError('state-mismatch');
  }
  if (callback.searchParams.getAll('code').length > 1 || callback.searchParams.getAll('error').length > 1) {
    throw new InstanceAuthError('invalid-callback');
  }
  if (callback.searchParams.get('error') === 'access_denied') {
    throw new InstanceAuthError('access-denied');
  }
  const code = callback.searchParams.get('code');
  if (!code) throw new InstanceAuthError('invalid-callback');
  return code;
}
