import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FlightStatusReport } from './aerodatabox.ts';
import { daysAhead, LAUNCH_INTERVAL_MS, isReportOutdated, providersFor, refreshInterval } from './refresh-policy.ts';

const HOUR = 3_600_000;
const now = new Date(2026, 5, 10, 12, 0);
const flight = (hours: number) => {
  const at = now.getTime() + hours * HOUR;
  const d = new Date(at);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { departure_date: date, departure_at: at, duration_min: 90 };
};

test('only the chosen provider is ever asked, whatever other keys there are', () => {
  const keys = ['aerodatabox', 'flightaware', 'instance'] as const;
  assert.deepEqual(providersFor('aerodatabox', keys), ['aerodatabox']);
  assert.deepEqual(providersFor('flightaware', keys), ['flightaware']);
  assert.deepEqual(providersFor('instance', keys), ['instance']);
  assert.deepEqual(providersFor('airlabs', keys), []);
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
  // Taxiing, which only FlightAware tells apart.
  const left = (provider: string) => ({ ...flying, provider, status: 'departed' }) as unknown as FlightStatusReport;
  assert.equal(refreshInterval('flightaware', flight(-1), left('flightaware'), now), 5 * 60_000);
  assert.equal(refreshInterval('aerodatabox', flight(-1), left('aerodatabox'), now), 20 * 60_000);
});

test('days ahead count calendar days', () => {
  assert.equal(daysAhead('2026-06-10', now), 0);
  assert.equal(daysAhead('2026-06-13', now), 3);
  assert.equal(daysAhead('2026-06-09', now), -1);
});

test('a flight that only looks over by an old report is asked about again', () => {
  const late = flight(-4);
  const at = (ms: number) => new Date(ms).toISOString();
  const times = (ms: number) => ({ gateTime: { scheduled: at(ms), estimated: null, actual: null }, runwayTime: { scheduled: null, estimated: null, actual: null } });
  const report = (status: string, fetchedHoursAgo: number) =>
    ({ status, fetchedAt: now.getTime() - fetchedHoursAgo * HOUR, departure: times(now.getTime() - 4 * HOUR), arrival: times(now.getTime() - 2.5 * HOUR) }) as unknown as FlightStatusReport;
  assert.equal(isReportOutdated(late, report('scheduled', 14), now), true);
  assert.equal(refreshInterval('aerodatabox', late, report('scheduled', 14), now), LAUNCH_INTERVAL_MS);
  // Asked since the expected landing, or final: nothing more to learn here.
  assert.equal(refreshInterval('aerodatabox', late, report('scheduled', 1), now), Infinity);
  assert.equal(refreshInterval('aerodatabox', late, report('arrived', 3), now), Infinity);
  assert.equal(refreshInterval('aerodatabox', late, null, now), Infinity);
});
