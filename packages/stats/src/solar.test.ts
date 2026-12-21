import assert from 'node:assert/strict';
import test from 'node:test';
import {
  downsampleByTime,
  estimateRouteSolarExposure,
  flightSolarExposure,
  horizonDipDeg,
  lightPhaseForElevation,
  solarEventsForUtcDay,
  solarPosition,
  sunriseElevationDeg,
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

const FL350_M = 35_000 * 0.3048;

test('horizonDipDeg follows acos(R / (R + h)) and ignores missing or negative heights', () => {
  assert.ok(Math.abs(horizonDipDeg(11_000) - 3.36) < 0.02, `dip at 11 km: ${horizonDipDeg(11_000)}`);
  assert.equal(horizonDipDeg(0), 0);
  assert.equal(horizonDipDeg(-30), 0);
  assert.equal(horizonDipDeg(null), 0);
  assert.equal(horizonDipDeg(Number.NaN), 0);
  // Outliers are capped, so the visible horizon never drops below the civil-twilight limit.
  assert.equal(horizonDipDeg(80_000), horizonDipDeg(20_000));
  assert.ok(sunriseElevationDeg(80_000) > -6);
});

test('a Sun slightly below the astronomical horizon is daylight at FL350 but twilight on the ground', () => {
  assert.equal(lightPhaseForElevation(-2), 'twilight');
  assert.equal(lightPhaseForElevation(-2, FL350_M), 'day');
  assert.equal(lightPhaseForElevation(-0.5, FL350_M), 'day');
  assert.equal(lightPhaseForElevation(-4.5, FL350_M), 'twilight');
  assert.equal(lightPhaseForElevation(-7, FL350_M), 'night');

  // Paris, 21 December 2026: find the minute the Sun's centre reaches −2° after sunset.
  let t = Date.UTC(2026, 11, 21, 15, 30);
  while (solarPosition(t, PARIS).elevationDeg > -2) t += 60_000;
  const elevation = solarPosition(t, PARIS).elevationDeg;
  assert.ok(elevation < -1.9 && elevation > -2.2, `elevation ${elevation}`);
  const window = Array.from({ length: 11 }, (_, i) => ({ lat: PARIS.lat, lon: PARIS.lon, t: t - 5 * 60_000 + i * 60_000 }));
  const ground = flightSolarExposure(window);
  const cruise = flightSolarExposure(window.map((p) => ({ ...p, altMslM: FL350_M })));
  assert.equal(Math.round(ground.dayS), 0);
  assert.equal(Math.round(cruise.dayS), 600);
});

test('sunset seen from 11 km comes later than on the ground', () => {
  const start = Date.UTC(2026, 11, 21, 15, 0);
  const ground = Array.from({ length: 301 }, (_, i) => ({ lat: PARIS.lat, lon: PARIS.lon, t: start + i * 30_000, altGnssM: 0 }));
  const aloft = ground.map((p) => ({ ...p, altGnssM: 11_000 }));
  const groundSunset = flightSolarExposure(ground).events;
  const aloftSunset = flightSolarExposure(aloft).events;
  assert.equal(groundSunset.length, 1);
  assert.equal(aloftSunset.length, 1);
  assert.equal(aloftSunset[0]!.kind, 'sunset');
  const delayMin = (aloftSunset[0]!.t - groundSunset[0]!.t) / 60_000;
  assert.ok(delayMin > 18 && delayMin < 32, `sunset delay ${delayMin} min`);
  // Ground sunset over Paris on 21 December is around 15:56 UTC.
  const groundHour = (groundSunset[0]!.t - Date.UTC(2026, 11, 21)) / 3_600_000;
  assert.ok(Math.abs(groundHour - 15.93) < 0.1, `ground sunset hour ${groundHour}`);
});

test('the horizon follows the altitude interpolated between samples', () => {
  // Climbing from the ground to 11 km while the Sun sets: the visible horizon drops as it climbs.
  const start = Date.UTC(2026, 11, 21, 15, 40);
  const climb = Array.from({ length: 41 }, (_, i) => ({ lat: PARIS.lat, lon: PARIS.lon, t: start + i * 60_000, altMslM: Math.min(11_000, i * 600) }));
  const flat = climb.map((p) => ({ ...p, altMslM: 0 }));
  assert.ok(flightSolarExposure(climb).dayS > flightSolarExposure(flat).dayS);
});

test('downsampleByTime keeps the ends and both sides of long gaps', () => {
  const start = Date.UTC(2026, 0, 1);
  const raw = Array.from({ length: 3_600 }, (_, i) => ({ t: start + i * 1_000 }));
  const gapped = [...raw, ...raw.map((p) => ({ t: p.t + 2 * 3_600_000 }))];
  const thin = downsampleByTime(gapped, 60_000);
  assert.equal(thin[0], gapped[0]);
  assert.equal(thin[thin.length - 1], gapped[gapped.length - 1]);
  assert.ok(thin.length < 130, `kept ${thin.length} points`);
  assert.ok(thin.includes(gapped[3_599]!) && thin.includes(gapped[3_600]!));
  for (let i = 1; i < thin.length; i++) {
    const dt = thin[i]!.t - thin[i - 1]!.t;
    assert.ok(dt <= 60_000 || thin[i] === gapped[3_600], `unexpected spacing ${dt}`);
  }
});

test('downsampleByTime never turns sparse but continuous samples into a skipped gap', () => {
  const start = Date.UTC(2026, 5, 21, 12);
  // 59 s, then steps of 14.5 min: each one is under MAX_GAP_S, but 59 s + 14.5 min is not.
  const sparse = [0, 59_000, 929_000, 1_799_000].map((dt, i) => ({ lat: PARIS.lat, lon: PARIS.lon + i * 0.5, t: start + dt, altMslM: 10_000 }));
  const thin = downsampleByTime(sparse, 60_000);
  for (let i = 1; i < thin.length; i++) assert.ok(thin[i]!.t - thin[i - 1]!.t <= 15 * 60_000);
  assert.equal(Math.round(flightSolarExposure(sparse).totalS), 1_799);
});

test('flightSolarExposure gives the same split on a 1 Hz track and on its downsampled copy', () => {
  const start = Date.UTC(2026, 2, 20, 16, 0);
  const dense = Array.from({ length: 4 * 3_600 }, (_, i) => {
    const f = i / (4 * 3_600);
    return { lat: PARIS.lat - 10 * f, lon: PARIS.lon - 30 * f, t: start + i * 1_000, altGnssM: 11_000 };
  });
  const full = flightSolarExposure(dense);
  const sparse = flightSolarExposure(dense.filter((_, i) => i % 60 === 0 || i === dense.length - 1));
  assert.ok(Math.abs(full.dayS - sparse.dayS) < 60);
  assert.ok(Math.abs(full.nightS - sparse.nightS) < 60);
  assert.equal(full.events.length, sparse.events.length);
});
