import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TrackPoint } from '@planar/shared';
import { summarizeTrack, totals } from './track.ts';

const pt = (t: number, lon: number, speed: number | null, alt: number | null): TrackPoint => ({
  t: t * 1000,
  lat: 0,
  lon,
  altGnssM: alt,
  groundSpeedMps: speed,
  trackDeg: 90,
  verticalSpeedMps: null,
  pressureHpa: null,
  horizontalAccuracyM: 5,
  source: 'gnss',
  phase: 'unknown',
});

test('summarizeTrack: distance, airborne time and maxima', () => {
  // 1° of longitude at the equator ≈ 111.2 km, flown in 463 s at 240 m/s.
  const track = [pt(0, 0, 5, 100), pt(60, 0, 5, 100), pt(523, 1, 240, 10_000), pt(986, 2, 240, 11_000)];
  const s = summarizeTrack(track);
  assert.ok(Math.abs(s.distanceM - 222_390) < 500, String(s.distanceM));
  assert.equal(s.airborneS, 926);
  assert.equal(s.maxAltitudeM, 11_000);
  assert.equal(s.maxGroundSpeedMps, 240);
  assert.equal(s.durationS, 986);
  assert.ok(s.timeDilationS > 0, 'gravity wins at cruise');
});

test('summarizeTrack ignores long gaps and copes with empty tracks', () => {
  const s = summarizeTrack([pt(0, 0, 240, 10_000), pt(3600, 10, 240, 10_000)]);
  assert.equal(s.distanceM, 0);
  const empty = summarizeTrack([]);
  assert.equal(empty.points, 0);
  assert.equal(empty.maxAltitudeM, null);
});

test('totals adds summaries', () => {
  const a = summarizeTrack([pt(0, 0, 240, 10_000), pt(463, 1, 240, 10_000)]);
  const t = totals([a, a]);
  assert.equal(t.flights, 2);
  assert.ok(Math.abs(t.distanceM - 2 * a.distanceM) < 1e-6);
  assert.equal(t.maxAltitudeM, 10_000);
});

test('summarizeTrack ignores GNSS jitter while standing still', () => {
  const jitter = Array.from({ length: 600 }, (_, i) => ({ ...pt(i, (i % 2) * 0.0002, 0, 100), lat: (i % 3) * 0.0001 }));
  assert.equal(summarizeTrack(jitter).distanceM, 0);
});
