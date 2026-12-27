import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FlightStatusReport } from './aerodatabox.ts';
import { daysAhead, LAUNCH_INTERVAL_MS, providersFor, refreshInterval } from './refresh-policy.ts';

const HOUR = 3_600_000;
const now = new Date(2026, 5, 10, 12, 0);
const flight = (hours: number) => {
  const at = now.getTime() + hours * HOUR;
  const d = new Date(at);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { departure_date: date, departure_at: at, duration_min: 90 };
};

test('both keys: FlightAware close to the day, AeroDataBox further away', () => {
  const keys = ['aerodatabox', 'flightaware'] as const;
  assert.deepEqual(providersFor('aerodatabox', keys, 0), ['flightaware', 'aerodatabox']);
  assert.deepEqual(providersFor('flightaware', keys, 1), ['flightaware', 'aerodatabox']);
  assert.deepEqual(providersFor('flightaware', keys, 2), ['aerodatabox', 'flightaware']);
});

test('one key, or an instance chosen on purpose, is asked alone', () => {
  assert.deepEqual(providersFor('aerodatabox', ['aerodatabox'], 0), ['aerodatabox']);
  assert.deepEqual(providersFor('instance', ['instance', 'aerodatabox', 'flightaware'], 0), ['instance']);
  assert.deepEqual(providersFor('airlabs', ['aerodatabox'], 0), []);
});

test('the closer the flight, the shorter the interval', () => {
  const at = (hours: number) => refreshInterval('aerodatabox', flight(hours), null, now);
  assert.equal(at(1), 10 * 60_000);
  assert.equal(refreshInterval('flightaware', flight(1), null, now), 5 * 60_000);
  assert.equal(at(60), LAUNCH_INTERVAL_MS);
  const steps = [1, 10, 60, 100, 500, 2000].map(at);
  assert.deepEqual(steps, [...steps].sort((a, b) => a - b));
  // Reports are dropped after seven days: the longest interval must come back before that.
  assert.ok(at(8000) < 7 * 24 * HOUR);
  assert.equal(refreshInterval('flightaware', flight(60), null, now), 3 * HOUR);
});

test('a finished flight is not asked about any more, a flying one often', () => {
  assert.equal(refreshInterval('aerodatabox', flight(-10), null, now), Infinity);
  const flying = { status: 'airborne', departure: { gateTime: {} }, arrival: { gateTime: {}, runwayTime: {} } } as unknown as FlightStatusReport;
  assert.equal(refreshInterval('flightaware', flight(-1), flying, now), 10 * 60_000);
});

test('days ahead count calendar days', () => {
  assert.equal(daysAhead('2026-06-10', now), 0);
  assert.equal(daysAhead('2026-06-13', now), 3);
  assert.equal(daysAhead('2026-06-09', now), -1);
});
