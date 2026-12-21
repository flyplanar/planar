import assert from 'node:assert/strict';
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
