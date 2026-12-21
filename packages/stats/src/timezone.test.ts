import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDateTimeAt, localWallTimeToUtc, timeZoneAt } from './timezone.ts';

test('resolves an airport time zone from bundled data and applies winter local time', () => {
  const jfk = { lat: 40.6413, lon: -73.7781 };
  assert.equal(timeZoneAt(jfk), 'America/New_York');
  assert.deepEqual(localDateTimeAt(Date.parse('2026-01-01T04:30:00Z'), jfk), {
    year: 2025, month: 12, day: 31, hour: 23, minute: 30, timeZone: 'America/New_York',
  });
});

test('converts an airport-local wall clock to UTC with daylight saving time', () => {
  assert.equal(localWallTimeToUtc('2026-04-16', '10:20', { lat: 49.0097, lon: 2.5479 }), Date.parse('2026-04-16T08:20:00Z'));
});
