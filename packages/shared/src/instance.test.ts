import assert from 'node:assert/strict';
import test from 'node:test';
import { ProviderError } from './aerodatabox.ts';
import {
  fetchPlanarInstancePosition,
  parseInstanceProvider,
  currentInstanceUsage, fetchPlanarInstanceInbound, fetchPlanarInstanceRoute, fetchPlanarInstanceStatus, fetchPlanarInstanceTrack,
  instanceRequestsLeft, isPrivateHost, normalisePlanarInstanceUrl, parseInstanceUsage, planarInstanceUrls,
} from './instance.ts';
import type { StatusFetch } from './aerodatabox.ts';
import { allowsOtherLiveSources, statusSourceName } from './status-provider.ts';

const report = {
  provider: 'aerodatabox',
  number: 'AF6',
  carrierIata: 'AF',
  carrierIcao: 'AFR',
  airline: 'Air France',
  status: 'scheduled',
  rawStatus: 'Expected',
  departure: { airportCode: 'CDG', gateTime: { scheduled: null, estimated: null, actual: null }, terminal: null, gate: null, baggageBelt: null },
  arrival: { airportCode: 'JFK', gateTime: { scheduled: null, estimated: null, actual: null }, terminal: null, gate: null, baggageBelt: null },
  aircraft: null,
  delayMinutes: 0,
  arrivalDelayMinutes: null,
  mayBeCancelled: false,
  updatedAt: '2026-12-21T00:00:00Z',
  fetchedAt: 1,
};

function response(status: number, body: unknown) {
  return { status, json: async () => body };
}

test('instance URLs are web addresses and lose their trailing slashes', () => {
  assert.equal(normalisePlanarInstanceUrl(' https://flight.example/planar/// '), 'https://flight.example/planar');
  assert.equal(normalisePlanarInstanceUrl('http://192.168.1.10:3000/'), 'http://192.168.1.10:3000');
  assert.throws(() => normalisePlanarInstanceUrl('ftp://flight.example'), ProviderError);
  assert.throws(() => normalisePlanarInstanceUrl('https://user:pass@flight.example'), ProviderError);
});

test('an address without a scheme is tried over HTTPS first', () => {
  assert.deepEqual(planarInstanceUrls(' planar:3000 '), ['https://planar:3000', 'http://planar:3000']);
  assert.deepEqual(planarInstanceUrls('100.101.102.103:3000'), ['https://100.101.102.103:3000', 'http://100.101.102.103:3000']);
  assert.deepEqual(planarInstanceUrls('http://planar.lan'), ['http://planar.lan']);
  assert.throws(() => planarInstanceUrls('not an address'), ProviderError);
});

test('home network and VPN addresses are told from public ones', () => {
  for (const host of ['localhost', 'nas', 'nas.local', 'planar.tail1234.ts.net', 'planar.home.arpa', '10.8.0.1', '172.20.1.1', '192.168.1.10', '100.64.0.1', '[fd7a:115c::1]', '[::1]']) {
    assert.equal(isPrivateHost(host), true, host);
  }
  for (const host of ['flight.example', 'ts.net.example', '100.128.0.1', '172.32.0.1', '8.8.8.8', '[2001:db8::1]', 'local.example']) {
    assert.equal(isPrivateHost(host), false, host);
  }
});

test('instance status sends a bearer token and keeps backend attribution', async () => {
  let requestUrl = '';
  let auth = '';
  const get: StatusFetch = async (url, init) => {
    requestUrl = url;
    auth = init.headers.Authorization ?? '';
    return response(200, { report, attribution: { name: 'AeroDataBox', url: 'https://aerodatabox.com' } });
  };
  const result = await fetchPlanarInstanceStatus(
    { instanceUrl: 'https://flight.example/', key: 'secret-token', flightNumber: 'af 6', date: '2026-12-21', from: 'cdg', to: 'jfk' },
    get,
  );
  assert.equal(requestUrl, 'https://flight.example/v1/flights/AF6/2026-12-21?from=CDG&to=JFK');
  assert.equal(auth, 'Bearer secret-token');
  assert.equal(result?.provider, 'instance');
  assert.deepEqual(result?.attribution, { name: 'AeroDataBox', url: 'https://aerodatabox.com' });
  assert.equal(statusSourceName(result!), 'AeroDataBox');
  assert.equal(allowsOtherLiveSources(result), true);
});

test('FlightAware data stays apart from other live sources, even through an instance', async () => {
  const get: StatusFetch = async () =>
    response(200, { report: { ...report, provider: 'flightaware' }, attribution: { name: 'FlightAware', url: 'https://www.flightaware.com' } });
  const result = await fetchPlanarInstanceStatus({ instanceUrl: 'https://flight.example', key: 't', flightNumber: 'AF6', date: '2026-12-21', from: 'CDG', to: 'JFK' }, get);
  assert.equal(result?.provider, 'instance');
  assert.equal(allowsOtherLiveSources(result), false);
  assert.equal(allowsOtherLiveSources({ provider: 'flightaware' }), false);
  assert.equal(allowsOtherLiveSources({ provider: 'airlabs' }), true);
  assert.equal(allowsOtherLiveSources(null), true);
  assert.equal(statusSourceName({ provider: 'airlabs' }), 'AirLabs');
});

test('instance status maps not found, authentication, rate limiting, and invalid reports', async () => {
  const query = { instanceUrl: 'https://flight.example', key: 'token', flightNumber: 'AF6', date: '2026-12-21', from: 'CDG', to: 'JFK' };
  const notFound = await fetchPlanarInstanceStatus(query, async () => response(404, {}));
  assert.equal(notFound, null);
  await assert.rejects(() => fetchPlanarInstanceStatus(query, async () => response(401, {})), (error: unknown) => error instanceof ProviderError && error.kind === 'auth');
  await assert.rejects(() => fetchPlanarInstanceStatus(query, async () => response(429, {})), (error: unknown) => error instanceof ProviderError && error.kind === 'quota');
  await assert.rejects(() => fetchPlanarInstanceStatus(query, async () => response(200, { report, attribution: { name: 'AeroDataBox', url: 'http://insecure.example' } })), (error: unknown) => error instanceof ProviderError && error.kind === 'format');
});

const access = { instanceUrl: 'https://flight.example', key: 'token' };
const af6 = { ...access, flightNumber: 'AF6', date: '2026-12-21', from: 'CDG', to: 'JFK' };
const attribution = { name: 'FlightAware', url: 'https://www.flightaware.com' };

test('a route is searched on the instance, which names its own source', async () => {
  let asked = '';
  const row = { number: 'XX1', airline: null, departureAt: 1000, arrivalAt: 2000, departureLocal: null, arrivalLocal: null, aircraft: 'A320' };
  const found = await fetchPlanarInstanceRoute({ ...access, from: 'nce', to: 'LFPO', date: '2026-12-21' }, async (url) => {
    asked = url;
    return response(200, { flights: [row, { airline: 'no number' }, null], attribution });
  });
  assert.equal(asked, 'https://flight.example/v1/routes/NCE/LFPO/2026-12-21');
  assert.deepEqual(found, { flights: [row], attribution });
  assert.deepEqual(await fetchPlanarInstanceRoute({ ...access, from: 'NCE', to: 'ORY', date: '2026-12-21' }, async () => response(200, { flights: [], attribution: null })), { flights: [], attribution: null });
});

test('an instance that is too old, or has no key, says so', async () => {
  const route = { ...access, from: 'NCE', to: 'ORY', date: '2026-12-21' };
  await assert.rejects(fetchPlanarInstanceRoute(route, async () => response(404, {})), { name: 'InstanceLacksError', reason: 'outdated' });
  await assert.rejects(fetchPlanarInstanceRoute(route, async () => response(503, { error: 'provider_not_configured' })), { name: 'InstanceLacksError', reason: 'no-key' });
  await assert.rejects(fetchPlanarInstanceRoute(route, async () => response(503, null)), { name: 'ProviderError', kind: 'http' });
  assert.equal(await fetchPlanarInstanceInbound(af6, async () => response(404, {})), null);
  assert.deepEqual(await fetchPlanarInstanceTrack(af6, async () => response(404, {})), []);
});

test('the previous flight and the path keep the source of the instance', async () => {
  const position = { t: 5, lat: 48, lon: 2, altitudeFt: 35000, groundSpeedKt: 450, trackDeg: null };
  const inbound = await fetchPlanarInstanceInbound(af6, async () => response(200, { report: { ...report, provider: 'flightaware' }, position, attribution }));
  assert.deepEqual([inbound?.report.provider, inbound?.report.source, inbound?.position], ['instance', 'flightaware', position]);
  assert.deepEqual(await fetchPlanarInstanceTrack(af6, async () => response(200, { positions: [position, { t: 6, lat: 200, lon: 2 }], attribution })), [position]);
});

test('the limits of the instance are read from its answers and start again with the day and the month', () => {
  const now = Date.parse('2026-12-31T23:00:00Z');
  const usage = parseInstanceUsage('day=3/30, month=45/40', now)!;
  assert.deepEqual(usage, { day: { used: 3, limit: 30 }, month: { used: 45, limit: 40 }, at: now });
  assert.equal(instanceRequestsLeft(usage), 0);
  assert.equal(instanceRequestsLeft(currentInstanceUsage(usage, now + 2 * 3_600_000)), 30);
  assert.equal(instanceRequestsLeft(parseInstanceUsage('day=3, month=45', now)!), null);
  for (const header of [null, '', 'day=3/30', 'day=x, month=4']) assert.equal(parseInstanceUsage(header, now), null);
});

test('the position of a flight and the provider of the instance', async () => {
  const urls: string[] = [];
  const answer = (status: number, body: unknown): StatusFetch => async (url) => (urls.push(url), { status, headers: new Headers(), json: async () => body }) as never;
  const position = { t: 1, lat: 22, lon: 110, altitudeFt: 34000, groundSpeedKt: 420, trackDeg: 260 };
  assert.deepEqual(await fetchPlanarInstancePosition(af6, answer(200, { position, attribution })), position);
  assert.match(urls[0]!, /\/v1\/flights\/AF6\/2026-12-21\/position\?from=CDG&to=JFK$/);
  assert.equal(await fetchPlanarInstancePosition(af6, answer(404, { error: 'position_not_found' })), null);
  assert.deepEqual(parseInstanceProvider({ current: 'flightaware', available: ['aerodatabox', 'flightaware', 'new'], canChange: true }), {
    current: 'flightaware', available: ['aerodatabox', 'flightaware'], canChange: true,
  });
  assert.equal(parseInstanceProvider({ error: 'not_found' }), null);
});
