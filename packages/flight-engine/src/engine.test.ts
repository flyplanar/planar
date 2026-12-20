import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M_PER_FT, pressureAltitudeM, pressureAtAltitudeHpa } from './isa.ts';
import { rejectFix, toTrackPoint, type RawLocation } from './sample.ts';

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
  coords: { latitude: lat, longitude: lon, altitude: 10_000, accuracy: 10, speed: 240, heading: 120, ...extra },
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
