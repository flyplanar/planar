import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M_PER_FT, pressureAltitudeM, pressureAtAltitudeHpa } from './isa.ts';
import { gateFixes, initialGate, rejectFix, toTrackPoint, type RawLocation } from './sample.ts';

test('ISA: sea level is 0 m', () => {
  assert.ok(Math.abs(pressureAltitudeM(1013.25)) < 1e-9);
});

test('ISA: typical cabin pressures (6 000 ft ≈ 812 hPa, 8 000 ft ≈ 753 hPa)', () => {
  assert.ok(Math.abs(pressureAltitudeM(812) / M_PER_FT - 6000) < 60);
  assert.ok(Math.abs(pressureAltitudeM(753) / M_PER_FT - 8000) < 60);
});

test('ISA: inverse round-trips', () => {
  for (const h of [0, 500, 1829, 2438, 5000]) {
    assert.ok(Math.abs(pressureAltitudeM(pressureAtAltitudeHpa(h)) - h) < 1e-6);
  }
});

test('ISA: rejects non-positive pressure', () => {
  assert.throws(() => pressureAltitudeM(0), RangeError);
});

const fix = (t: number, lat: number, lon: number, extra: Partial<RawLocation['coords']> = {}): RawLocation => ({
  timestamp: t,
  coords: { latitude: lat, longitude: lon, altitude: 10_000, altitudeAccuracy: 15, accuracy: 10, speed: 240, heading: 120, ...extra },
});

test('toTrackPoint drops invalid speed, heading and accuracy (iOS reports -1)', () => {
  const p = toTrackPoint(fix(0, 48, 2, { speed: -1, heading: -1, accuracy: -1 }), 812);
  assert.equal(p.groundSpeedMps, null);
  assert.equal(p.trackDeg, null);
  assert.equal(p.horizontalAccuracyM, null);
  assert.equal(p.pressureHpa, 812);
  assert.equal(p.source, 'gnss');
});

test('rejectFix accepts an airliner and rejects a teleport', () => {
  const a = toTrackPoint(fix(0, 48, 2));
  const b = toTrackPoint(fix(10_000, 48.01, 2.03)); // ~2.4 km in 10 s ≈ 240 m/s
  const c = toTrackPoint(fix(20_000, 49, 3)); // ~130 km in 10 s
  assert.equal(rejectFix(null, a), null);
  assert.equal(rejectFix(a, b), null);
  assert.equal(rejectFix(b, c), 'implausible_speed');
  assert.equal(rejectFix(b, a), 'out_of_order');
  assert.equal(rejectFix(null, toTrackPoint(fix(0, 95, 2))), 'bad_coordinates');
});

test('toTrackPoint drops altitude the OS marks invalid and heading when nearly stopped', () => {
  // iOS: verticalAccuracy < 0 = invalid altitude.
  assert.equal(toTrackPoint(fix(0, 48, 2, { altitudeAccuracy: -1 })).altGnssM, null);
  // Android (expo-location): altitude 0 and verticalAccuracyMeters 0 when the fix has none.
  const android = toTrackPoint(fix(0, 48, 2, { altitude: 0, altitudeAccuracy: 0, speed: 0, heading: 0 }));
  assert.equal(android.altGnssM, null);
  assert.equal(android.trackDeg, null);
  assert.equal(android.groundSpeedMps, 0);
  assert.equal(toTrackPoint(fix(0, 48, 2)).altGnssM, 10_000);
});

test('toTrackPoint keeps ellipsoidal and mean-sea-level altitude separate', () => {
  const point = toTrackPoint(fix(0, 48, 2, { altitude: 132, mslAltitude: 88 }));
  assert.equal(point.altGnssM, 132);
  assert.equal(point.altMslM, 88);
});

/** Eastbound cruise at 50°N, 250 m/s, one fix per second starting at 30°W. */
const cruise = (n: number, t0 = 1_000_000) =>
  Array.from({ length: n }, (_, i) => toTrackPoint(fix(t0 + i * 1000, 50, -30 + (i * 250) / (111_320 * Math.cos((50 * Math.PI) / 180)))));

test('gateFixes recovers from a bad first fix instead of rejecting the real track', () => {
  const bad = toTrackPoint(fix(999_000, 49, 2.5, { accuracy: 65 })); // Wi-Fi fix at the airline base
  const { state, accepted, rejected } = gateFixes(initialGate(), [bad, ...cruise(60)]);
  assert.equal(accepted.length, 61); // bad seed + every cruise fix after the re-seed
  assert.equal(rejected, 0);
  assert.equal(state.ref?.t, 1_000_000 + 59_000);
});

test('gateFixes drops an isolated spike and keeps the reference', () => {
  const pts = cruise(10);
  const spike = toTrackPoint(fix(pts[4]!.t + 500, 10, 10));
  const { accepted, rejected, state } = gateFixes(initialGate(), [...pts.slice(0, 5), spike, ...pts.slice(5)]);
  assert.equal(accepted.length, 10);
  assert.equal(rejected, 1);
  assert.equal(state.pending.length, 0);
});

test('gateFixes will not seed on a coarse cell fix and carries state across batches', () => {
  const coarse = toTrackPoint(fix(0, 48, 2, { accuracy: 1500 }));
  const a = gateFixes(initialGate(), [coarse]);
  assert.equal(a.accepted.length, 0);
  assert.equal(a.state.ref, null);
  const pts = cruise(4);
  const b = gateFixes(a.state, pts.slice(0, 2));
  const c = gateFixes(b.state, pts.slice(2));
  assert.equal(b.accepted.length + c.accepted.length, 4);
});
