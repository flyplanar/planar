import assert from 'node:assert/strict';
import test from 'node:test';
import {
  estimateRouteSolarExposure,
  flightSolarExposure,
  lightPhaseForElevation,
  solarEventsForUtcDay,
  solarPosition,
} from './solar.ts';

const PARIS = { lat: 48.8566, lon: 2.3522 };
const TROMSO = { lat: 69.6492, lon: 18.9553 };

test('solarPosition places the Sun high at Paris solar noon in June and below horizon at midnight', () => {
  const noon = solarPosition(Date.UTC(2026, 5, 21, 11, 52), PARIS);
  assert.ok(noon.elevationDeg > 63 && noon.elevationDeg < 66, `unexpected June noon elevation: ${noon.elevationDeg}`);
  assert.equal(lightPhaseForElevation(noon.elevationDeg), 'day');

  const midnight = solarPosition(Date.UTC(2026, 5, 21, 23, 52), PARIS);
  assert.ok(midnight.elevationDeg < -16 && midnight.elevationDeg > -19, `unexpected June midnight elevation: ${midnight.elevationDeg}`);
  assert.equal(lightPhaseForElevation(midnight.elevationDeg), 'night');
});

test('solarEventsForUtcDay matches Paris equinox sunrise and sunset within a few minutes', () => {
  const events = solarEventsForUtcDay(Date.UTC(2026, 2, 20, 12, 0), PARIS);
  assert.equal(events.polar, null);
  assert.ok(events.sunriseMs !== null && events.sunsetMs !== null);
  // Vernal equinox at 2.35°E: sunrise ~05:50 UTC, sunset ~18:02 UTC.
  const riseHour = (events.sunriseMs - Date.UTC(2026, 2, 20)) / 3_600_000;
  const setHour = (events.sunsetMs - Date.UTC(2026, 2, 20)) / 3_600_000;
  assert.ok(Math.abs(riseHour - 5.86) < 0.15, `sunrise hour ${riseHour}`);
  assert.ok(Math.abs(setHour - 18.04) < 0.15, `sunset hour ${setHour}`);
});

test('solarEventsForUtcDay detects polar day and polar night', () => {
  const summer = solarEventsForUtcDay(Date.UTC(2026, 5, 21, 12, 0), TROMSO);
  assert.equal(summer.polar, 'day');
  assert.equal(summer.sunriseMs, null);
  assert.equal(summer.sunsetMs, null);

  const winter = solarEventsForUtcDay(Date.UTC(2026, 11, 21, 12, 0), TROMSO);
  assert.equal(winter.polar, 'night');
  assert.equal(winter.sunriseMs, null);
  assert.equal(winter.sunsetMs, null);
});

test('flightSolarExposure detects sunset along an evening flight and ignores long gaps', () => {
  const start = Date.UTC(2026, 2, 20, 17, 0);
  const points = [
    { lat: PARIS.lat, lon: PARIS.lon, t: start },
    { lat: PARIS.lat, lon: PARIS.lon, t: start + 10 * 60_000 },
    // Crosses sunset around 18:02 UTC.
    { lat: PARIS.lat, lon: PARIS.lon, t: start + 80 * 60_000 }, // gap > 15 min, skipped
  ];
  const withGap = flightSolarExposure(points);
  assert.equal(Math.round(withGap.totalS), 600);
  assert.equal(Math.round(withGap.dayS), 600);

  const continuous = Array.from({ length: 10 }, (_, i) => ({
    lat: PARIS.lat,
    lon: PARIS.lon,
    t: start + i * 10 * 60_000,
  }));
  const exposure = flightSolarExposure(continuous);
  assert.equal(Math.round(exposure.totalS), 90 * 60);
  assert.ok(exposure.dayS > 0 && exposure.twilightS > 0);
  assert.equal(exposure.events.length, 1);
  assert.equal(exposure.events[0]!.kind, 'sunset');
});

test('estimateRouteSolarExposure handles zero duration and transatlantic night flight', () => {
  const empty = estimateRouteSolarExposure(PARIS, { lat: 40.6413, lon: -73.7781 }, Date.UTC(2026, 0, 15, 22, 0), 0);
  assert.equal(empty.totalS, 0);
  assert.equal(empty.events.length, 0);

  const nightFlight = estimateRouteSolarExposure(
    { lat: 40.6413, lon: -73.7781 },
    PARIS,
    Date.UTC(2026, 0, 15, 23, 0),
    7 * 3600,
  );
  assert.equal(Math.round(nightFlight.totalS), 7 * 3600);
  assert.ok(nightFlight.nightS > 6 * 3600, `expected mostly night, got ${nightFlight.nightS}s`);
});
