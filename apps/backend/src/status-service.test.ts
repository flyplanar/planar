import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ProviderError } from '@planar/shared';
import { BackendDatabase } from './database.ts';
import { FlightStatusService, NOT_FOUND_TTL_MS } from './status-service.ts';
import { FakeNetwork, HOUR, MINUTE, flightBody, jsonResponse, testConfig, tp123 } from './testing.ts';

function setup(start: number) {
  const clock = { now: start };
  const network = new FakeNetwork();
  const database = new BackendDatabase(':memory:');
  const service = new FlightStatusService(testConfig(), database, network.fetch, () => clock.now);
  return { clock, network, database, service };
}

test('cache entries expire within the seven day provider licence window', async () => {
  const { clock, network, database, service } = setup(Date.parse('2026-12-20T08:00:00Z'));
  network.provider = () => jsonResponse(flightBody({ departureAt: Date.parse('2026-12-31T09:00:00Z') }));
  try {
    await service.getStatus(tp123);
    clock.now += 8 * 24 * HOUR;
    assert.equal(database.getCacheEntry(service.cacheKey(tp123), clock.now), null);
    await service.getStatus(tp123);
    assert.equal(network.providerCalls, 2);
  } finally {
    database.close();
  }
});

test('a flight days ahead is served from the cache for hours, not for the whole retention period', async () => {
  const { clock, network, database, service } = setup(Date.parse('2026-12-10T08:00:00Z'));
  network.provider = () => jsonResponse(flightBody({ departureAt: Date.parse('2026-12-21T09:00:00Z') }));
  try {
    await service.getStatus(tp123);
    clock.now += 6 * HOUR;
    assert.equal((await service.getStatus(tp123)).cached, true);
    clock.now += 7 * HOUR;
    assert.equal((await service.getStatus(tp123)).cached, false);
    assert.equal(network.providerCalls, 2);
  } finally {
    database.close();
  }
});

test('near departure the cache is only fresh for a few minutes', async () => {
  const departureAt = Date.parse('2026-12-21T09:00:00Z');
  const { clock, network, database, service } = setup(departureAt - 2 * HOUR);
  let gate = '10';
  network.provider = () => jsonResponse(flightBody({ departureAt, gate }));
  try {
    assert.equal((await service.getStatus(tp123)).report?.departure.gate, '10');
    gate = '44';
    clock.now += 3 * MINUTE;
    assert.equal((await service.getStatus(tp123)).report?.departure.gate, '10');
    clock.now += 5 * MINUTE;
    const refreshed = await service.getStatus(tp123);
    assert.equal(refreshed.cached, false);
    assert.equal(refreshed.report?.departure.gate, '44');
    assert.equal(refreshed.fetchedAt, clock.now);
    assert.equal(refreshed.report?.fetchedAt, clock.now);
  } finally {
    database.close();
  }
});

test('a "flight not found" answer is cached briefly', async () => {
  const { clock, network, database, service } = setup(Date.parse('2026-12-20T08:00:00Z'));
  network.provider = () => new Response(null, { status: 204 });
  try {
    assert.equal((await service.getStatus(tp123)).report, null);
    clock.now += 10 * MINUTE;
    const again = await service.getStatus(tp123);
    assert.equal(again.report, null);
    assert.equal(again.cached, true);
    assert.equal(network.providerCalls, 1);
    clock.now += NOT_FOUND_TTL_MS;
    await service.getStatus(tp123);
    assert.equal(network.providerCalls, 2);
  } finally {
    database.close();
  }
});

test('a stale report is only served on transient provider failures when allowed', async () => {
  const departureAt = Date.parse('2026-12-21T09:00:00Z');
  const { clock, network, database, service } = setup(departureAt - HOUR);
  network.provider = () => jsonResponse(flightBody({ departureAt }));
  try {
    const first = await service.getStatus(tp123);
    clock.now += 30 * MINUTE;
    network.provider = () => jsonResponse({}, 429);
    const stale = await service.getStatus(tp123, { allowStale: true });
    assert.equal(stale.stale, true);
    assert.equal(stale.fetchedAt, first.fetchedAt);
    await assert.rejects(service.getStatus(tp123), ProviderError);
    network.provider = () => jsonResponse({}, 401);
    await assert.rejects(service.getStatus(tp123, { allowStale: true }), ProviderError);
  } finally {
    database.close();
  }
});
