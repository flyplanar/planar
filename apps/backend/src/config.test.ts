import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readConfig } from './config.ts';

const goodToken = '3f9c2a7d41be8e05c6a19f72d3b4e8a1c07d5f2e9b6a4c3d8e1f0a2b5c7d9e4f';
const base = { PLANAR_INSTANCE_TOKEN: goodToken, AERODATABOX_KEY: 'k9f2Lq7Xw3', AERODATABOX_GATEWAY: 'rapidapi' };

function parseEnvFile(path: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
    if (match) env[match[1]!] = match[2]!;
  }
  return env;
}

test('a random instance token and the documented defaults are accepted', () => {
  const config = readConfig(base);
  assert.equal(config.instanceToken, goodToken);
  assert.equal(config.watchLimitPerToken, 20);
  assert.equal(config.watchLimitTotal, 1000);
  assert.equal(readConfig({ ...base, WATCH_LIMIT_PER_TOKEN: '5' }).watchLimitPerToken, 5);
  assert.throws(() => readConfig({ ...base, WATCH_LIMIT_TOTAL: '0' }), /WATCH_LIMIT_TOTAL/);
});

test('the server refuses to start with the example file or a weak instance token', () => {
  const example = parseEnvFile(new URL('../.env.example', import.meta.url).pathname);
  assert.throws(() => readConfig(example), /PLANAR_INSTANCE_TOKEN/);
  for (const weak of [
    '',
    'short-token',
    'replace-with-a-random-value-of-at-least-32-characters',
    'changeme-changeme-changeme-changeme-1234',
    'a'.repeat(64),
    'abcabcabcabcabcabcabcabcabcabcabcabc',
  ]) {
    assert.throws(() => readConfig({ ...base, PLANAR_INSTANCE_TOKEN: weak }), /PLANAR_INSTANCE_TOKEN/, weak);
  }
  assert.throws(() => readConfig({ ...base, AERODATABOX_KEY: 'replace-with-your-key' }), /AERODATABOX_KEY/);
  assert.throws(() => readConfig({ ...base, AERODATABOX_KEY: '' }), /AERODATABOX_KEY/);
});
