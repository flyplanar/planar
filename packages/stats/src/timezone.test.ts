import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localDateTimeAt, localWallTimeToUtc, timeZoneAt, timeZonesAlongPath } from './timezone.ts';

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

test('lists the zones crossed by a route in order of first contact', () => {
  const zones = timeZonesAlongPath([{ lat: 49.0097, lon: 2.5479 }, { lat: 40.6413, lon: -73.7781 }]);
  assert.equal(zones[0], 'Europe/Paris');
  assert.equal(zones.at(-1), 'America/New_York');
  assert.ok(zones.length > 3);
  assert.equal(new Set(zones).size, zones.length);
  assert.deepEqual(timeZonesAlongPath([]), []);
});
