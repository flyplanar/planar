import assert from 'node:assert/strict';
import test from 'node:test';
import { normalisePublicHttpsEndpoint, publicHttpsEndpointOrNull } from './data.ts';

test('normalisePublicHttpsEndpoint keeps a public HTTPS base and removes trailing slashes', () => {
  assert.equal(normalisePublicHttpsEndpoint(' https://data.example.org/releases/// '), 'https://data.example.org/releases');
});

test('normalisePublicHttpsEndpoint rejects non-HTTPS and URL credentials or parameters', () => {
  for (const value of [
    'http://data.example.org',
    'https://user:secret@data.example.org',
    'https://data.example.org?token=secret',
    'https://data.example.org#fragment',
    'not a URL',
  ]) {
    assert.throws(() => normalisePublicHttpsEndpoint(value));
  }
});

test('publicHttpsEndpointOrNull never throws, so a bad saved address cannot block the app', () => {
  assert.equal(publicHttpsEndpointOrNull('https://data.example.org/'), 'https://data.example.org');
  for (const value of [null, undefined, '', '   ', 'http://data.example.org', 'data.example.org', 'https://a.example?x=1']) {
    assert.equal(publicHttpsEndpointOrNull(value), null);
  }
});
