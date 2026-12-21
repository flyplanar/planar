import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildServer, normaliseFlightNumber } from './server.ts';
import { FakeNetwork, HOUR, flightBody, flightDate, jsonResponse, testConfig, token } from './testing.ts';

const auth = { authorization: `Bearer ${token}` };

test('health and OpenAPI are public, while flight status requires the instance token', async () => {
  const app = await buildServer({ config: testConfig(), fetcher: async () => jsonResponse([]) });
  try {
    assert.equal((await app.inject({ method: 'GET', url: '/health' })).statusCode, 200);
    const spec = await app.inject({ method: 'GET', url: '/openapi.json' });
    assert.equal(spec.statusCode, 200);
    assert.match(spec.body, /Planar Instance API/);
    assert.equal((await app.inject({ method: 'GET', url: `/v1/flights/TP123/${flightDate}?from=LIS&to=OPO` })).statusCode, 401);
  } finally {
    await app.close();
  }
});

test('flight status is normalized, attributed, authenticated, and cached', async () => {
  const now = Date.parse('2026-12-20T08:00:00Z');
  const departureAt = Date.parse('2026-12-21T09:00:00Z');
  let calls = 0;
  const app = await buildServer({
    config: testConfig(),
    now: () => now,
    fetcher: async () => {
      calls += 1;
      return jsonResponse(flightBody({ departureAt, gate: '12' }));
    },
  });
  try {
    const url = `/v1/flights/TP123/${flightDate}?from=LIS&to=OPO`;
    const first = await app.inject({ method: 'GET', url, headers: auth });
    const second = await app.inject({ method: 'GET', url, headers: auth });
    assert.equal(first.statusCode, 200);
    assert.equal(first.headers['x-planar-cache'], 'MISS');
    assert.equal(second.headers['x-planar-cache'], 'HIT');
    assert.equal(calls, 1);
    const payload = first.json();
    assert.equal(payload.report.status, 'scheduled');
    assert.equal(payload.report.departure.gate, '12');
    assert.deepEqual(payload.attribution, { name: 'AeroDataBox', url: 'https://aerodatabox.com' });
  } finally {
    await app.close();
  }
});

test('flight numbers are validated after normalisation', async () => {
  assert.equal(normaliseFlightNumber(' tp 123 '), 'TP123');
  assert.equal(normaliseFlightNumber('U2 1234'), 'U21234');
  assert.equal(normaliseFlightNumber('9W12'), '9W12');
  assert.equal(normaliseFlightNumber('TAP1234A'), 'TAP1234A');
  for (const invalid of ['  ', '123456', 'TP', 'TP123456', 'ABCD12', 'TP12AB']) {
    assert.equal(normaliseFlightNumber(invalid), null, invalid);
  }

  const network = new FakeNetwork();
  const app = await buildServer({ config: testConfig(), fetcher: network.fetch });
  try {
    const blank = await app.inject({ method: 'GET', url: `/v1/flights/%20%20/${flightDate}?from=LIS&to=OPO`, headers: auth });
    assert.equal(blank.statusCode, 400);
    assert.equal(blank.json().error, 'invalid_flight_number');
    const watch = await app.inject({
      method: 'POST',
      url: '/v1/watches',
      headers: auth,
      payload: { number: '   ', date: flightDate, from: 'LIS', to: 'OPO', expoPushToken: 'ExponentPushToken[abc123456789]' },
    });
    assert.equal(watch.statusCode, 400);
    assert.equal(network.providerCalls, 0);
    await app.inject({ method: 'GET', url: `/v1/flights/tp%20123/${flightDate}?from=LIS&to=OPO`, headers: auth });
    assert.match(network.providerUrls[0] ?? '', /\/flights\/number\/TP123\//);
  } finally {
    await app.close();
  }
});

test('watch API accepts Expo tokens, deduplicates, enforces limits, and stops a watch by id', async () => {
  const now = Date.parse('2026-12-20T08:00:00Z');
  const departureAt = Date.parse('2026-12-21T09:00:00Z');
  const network = new FakeNetwork();
  network.provider = () => jsonResponse(flightBody({ departureAt }));
  const app = await buildServer({ config: testConfig({ watchLimitPerToken: 1 }), now: () => now, fetcher: network.fetch });
  const payload = {
    number: 'TP123', date: flightDate, from: 'LIS', to: 'OPO',
    expoPushToken: 'ExponentPushToken[abc123456789]', locale: 'en',
  };
  try {
    const created = await app.inject({ method: 'POST', url: '/v1/watches', headers: auth, payload });
    assert.equal(created.statusCode, 201);
    const id = created.json().id as string;

    const again = await app.inject({ method: 'POST', url: '/v1/watches', headers: auth, payload: { ...payload, number: 'tp 123' } });
    assert.equal(again.statusCode, 200);
    assert.equal(again.json().id, id);
    assert.equal(network.providerCalls, 1);

    const limited = await app.inject({ method: 'POST', url: '/v1/watches', headers: auth, payload: { ...payload, number: 'TP124' } });
    assert.equal(limited.statusCode, 429);
    assert.equal(limited.json().error, 'watch_limit_device');

    const deleted = await app.inject({ method: 'DELETE', url: `/v1/watches/${id}`, headers: auth });
    assert.equal(deleted.statusCode, 204);
    const invalid = await app.inject({
      method: 'POST',
      url: '/v1/watches',
      headers: auth,
      payload: { ...payload, expoPushToken: 'not-an-expo-token' },
    });
    assert.equal(invalid.statusCode, 400);
  } finally {
    await app.close();
  }
});

test('the instance-wide watch limit answers 429', async () => {
  const now = Date.parse('2026-12-20T08:00:00Z');
  const network = new FakeNetwork();
  network.provider = () => jsonResponse(flightBody({ departureAt: Date.parse('2026-12-21T09:00:00Z') }));
  const app = await buildServer({ config: testConfig({ watchLimitTotal: 1 }), now: () => now, fetcher: network.fetch });
  try {
    const post = (n: number) => app.inject({
      method: 'POST',
      url: '/v1/watches',
      headers: auth,
      payload: { number: 'TP123', date: flightDate, from: 'LIS', to: 'OPO', expoPushToken: `ExpoPushToken[device${n}abcdef]` },
    });
    assert.equal((await post(1)).statusCode, 201);
    const second = await post(2);
    assert.equal(second.statusCode, 429);
    assert.equal(second.json().error, 'watch_limit_instance');
  } finally {
    await app.close();
  }
});

test('provider quota and instance rate limits use distinct HTTP responses', async () => {
  const quotaApp = await buildServer({ config: testConfig(), fetcher: async () => jsonResponse({}, 429) });
  try {
    const response = await quotaApp.inject({
      method: 'GET',
      url: `/v1/flights/TP123/${flightDate}?from=LIS&to=OPO`,
      headers: auth,
    });
    assert.equal(response.statusCode, 429);
    assert.equal(response.json().error, 'provider_rate_limited');
  } finally {
    await quotaApp.close();
  }

  const limitedApp = await buildServer({
    config: testConfig({ rateLimitMax: 1 }),
    fetcher: async () => new Response(null, { status: 204 }),
  });
  try {
    const request = {
      method: 'GET' as const,
      url: `/v1/flights/TP123/${flightDate}?from=LIS&to=OPO`,
      headers: auth,
    };
    assert.equal((await limitedApp.inject(request)).statusCode, 404);
    const limited = await limitedApp.inject(request);
    assert.equal(limited.statusCode, 429);
    assert.ok(limited.headers['retry-after']);
  } finally {
    await limitedApp.close();
  }
});

test('an expired cache entry is served as STALE while the provider quota is exhausted', async () => {
  let now = Date.parse('2026-12-21T06:00:00Z');
  const departureAt = Date.parse('2026-12-21T09:00:00Z');
  const network = new FakeNetwork();
  network.provider = () => jsonResponse(flightBody({ departureAt, gate: '12' }));
  const app = await buildServer({ config: testConfig(), now: () => now, fetcher: network.fetch });
  try {
    const url = `/v1/flights/TP123/${flightDate}?from=LIS&to=OPO`;
    assert.equal((await app.inject({ method: 'GET', url, headers: auth })).headers['x-planar-cache'], 'MISS');
    now += HOUR;
    network.provider = () => jsonResponse({}, 429);
    const stale = await app.inject({ method: 'GET', url, headers: auth });
    assert.equal(stale.statusCode, 200);
    assert.equal(stale.headers['x-planar-cache'], 'STALE');
    assert.equal(stale.json().report.departure.gate, '12');
  } finally {
    await app.close();
  }
});

test('the full server persists a watch across restart and sends a fake Expo notification', async () => {
  const start = Date.parse('2026-12-19T09:00:00Z');
  const departureAt = Date.parse('2026-12-21T09:00:00Z');
  const clock = { now: start };
  const network = new FakeNetwork();
  let gate = '10';
  network.provider = () => jsonResponse(flightBody({ departureAt, gate }));
  const directory = mkdtempSync(join(process.cwd(), '.test-server-'));
  const databasePath = join(directory, 'server.sqlite');
  const payload = {
    number: 'TP123', date: flightDate, from: 'LIS', to: 'OPO',
    expoPushToken: 'ExponentPushToken[abc123456789]', locale: 'fr',
  };
  let app = await buildServer({
    config: testConfig(), databasePath, now: () => clock.now,
    fetcher: network.fetch, startWatcher: true, watchIntervalMs: 2,
  });

  try {
    const created = await app.inject({ method: 'POST', url: '/v1/watches', headers: auth, payload });
    assert.equal(created.statusCode, 201);
    const id = created.json().id as string;
    assert.equal(network.providerCalls, 1);

    gate = '12';
    clock.now = departureAt - 24 * HOUR;
    await waitFor(() => network.pushes.length === 1);
    assert.equal(network.pushes[0]?.to, payload.expoPushToken);
    assert.match(String(network.pushes[0]?.body), /porte de départ/);
    assert.equal(network.providerCalls, 2);

    await app.close();
    app = await buildServer({
      config: testConfig(), databasePath, now: () => clock.now, fetcher: network.fetch,
      startWatcher: true, watchIntervalMs: 2,
    });
    const duplicate = await app.inject({ method: 'POST', url: '/v1/watches', headers: auth, payload });
    assert.equal(duplicate.statusCode, 200);
    assert.equal(duplicate.json().id, id);
    assert.equal(network.providerCalls, 2, 'restart keeps the watch and status cache in SQLite');

    gate = '14';
    clock.now = departureAt - 3 * HOUR;
    await waitFor(() => network.pushes.length === 2);
    assert.match(String(network.pushes[1]?.body), /porte de départ/);
    assert.equal(network.providerCalls, 3, 'the restarted watcher refreshes at the next checkpoint');
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('server security headers cover success and error responses, and oversized JSON is rejected', async () => {
  const app = await buildServer({ config: testConfig(), fetcher: async () => jsonResponse([]) });
  try {
    for (const response of [
      await app.inject({ method: 'GET', url: '/health' }),
      await app.inject({ method: 'GET', url: '/v1/flights/TP123/2026-12-21?from=LIS&to=OPO' }),
    ]) {
      assert.equal(response.headers['x-content-type-options'], 'nosniff');
      assert.equal(response.headers['x-frame-options'], 'DENY');
      assert.equal(response.headers['referrer-policy'], 'no-referrer');
      assert.equal(response.headers['cross-origin-resource-policy'], 'same-origin');
      assert.equal(response.headers['cache-control'], 'no-store');
    }

    const oversized = await app.inject({
      method: 'POST', url: '/v1/watches', headers: { ...auth, 'content-type': 'application/json' },
      payload: `{"padding":"${'x'.repeat(17 * 1024)}"}`,
    });
    assert.equal(oversized.statusCode, 413);
    assert.equal(oversized.headers['x-content-type-options'], 'nosniff');
  } finally {
    await app.close();
  }
});

test('watch error logs do not include provider credentials or push tokens', async () => {
  const start = Date.parse('2026-12-19T09:00:00Z');
  const departureAt = Date.parse('2026-12-21T09:00:00Z');
  const clock = { now: start };
  const network = new FakeNetwork();
  network.provider = () => jsonResponse(flightBody({ departureAt }));
  const errors: string[] = [];
  const secretKey = 'provider-secret-key-for-log-test';
  const pushToken = 'ExponentPushToken[private-device-token]';
  const app = await buildServer({
    config: testConfig({ aeroDataBoxKey: secretKey }), now: () => clock.now, fetcher: network.fetch,
    startWatcher: true, watchIntervalMs: 2, onWatchError: (message) => errors.push(message),
  });
  try {
    const created = await app.inject({
      method: 'POST', url: '/v1/watches', headers: auth,
      payload: { number: 'TP123', date: flightDate, from: 'LIS', to: 'OPO', expoPushToken: pushToken },
    });
    assert.equal(created.statusCode, 201);
    const nextCheckAt = departureAt - 24 * HOUR;
    clock.now = nextCheckAt;
    network.provider = () => { throw new Error(`request failed: ${secretKey}, ${pushToken}`); };
    await waitFor(() => errors.length > 0);
    const logText = errors.join('\n');
    assert.match(logText, /Flight watch check failed \(network\)/);
    assert.doesNotMatch(logText, new RegExp(secretKey));
    assert.doesNotMatch(logText, new RegExp(pushToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  } finally {
    await app.close();
  }
});

async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 1_000;
  while (!predicate() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  assert.equal(predicate(), true, 'condition should become true within one second');
}
