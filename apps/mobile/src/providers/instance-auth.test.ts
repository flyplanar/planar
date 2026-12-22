import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { base64UrlEncode, createConnectUrl, InstanceAuthError, isValidCodeVerifier, readAuthCallback, sha256Base64ToUrl } from './instance-auth.ts';

test('PKCE verifier and S256 challenge use unpadded base64url', () => {
  const bytes = Uint8Array.from({ length: 32 }, (_, index) => index);
  const verifier = base64UrlEncode(bytes);
  const challenge = sha256Base64ToUrl(createHash('sha256').update(verifier).digest('base64'));
  assert.equal(challenge, createHash('sha256').update(verifier).digest('base64url'));

  assert.equal(verifier.length, 43);
  assert.equal(isValidCodeVerifier(verifier), true);
  assert.match(challenge, /^[A-Za-z0-9_-]+$/);
  assert.equal(challenge.includes('='), false);
  assert.equal(isValidCodeVerifier('short'), false);
  assert.equal(isValidCodeVerifier(`${verifier}=`), false);
});

test('connect URL uses the exact redirect and S256 parameters', () => {
  const url = new URL(createConnectUrl('https://flight.example/', 'state-1', 'challenge-1', 'iPhone Hugo'));
  assert.equal(url.pathname, '/connect');
  assert.equal(url.searchParams.get('redirect_uri'), 'planar://instance');
  assert.equal(url.searchParams.get('state'), 'state-1');
  assert.equal(url.searchParams.get('code_challenge'), 'challenge-1');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('device'), 'iPhone Hugo');
});

test('authorization callback validates state before access_denied and code', () => {
  assert.throws(
    () => readAuthCallback('planar://instance?error=access_denied&state=wrong', 'right'),
    (error: unknown) => error instanceof InstanceAuthError && error.reason === 'state-mismatch',
  );
  assert.throws(
    () => readAuthCallback('planar://instance?error=access_denied&state=right', 'right'),
    (error: unknown) => error instanceof InstanceAuthError && error.reason === 'access-denied',
  );
  assert.equal(readAuthCallback('planar://instance?code=one-time&state=right', 'right'), 'one-time');
  assert.throws(() => readAuthCallback('planar://instance?code=one&state=right&state=right', 'right'));
});
