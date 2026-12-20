import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distanceM, type TrackPoint } from '@planar/shared';
import { circleRing, deadReckon } from './dead-reckoning.ts';

const last: TrackPoint = {
  t: 0,
  lat: 50,
  lon: -20,
  altGnssM: 11_000,
  groundSpeedMps: 250,
  trackDeg: 270,
  verticalSpeedMps: 0,
  pressureHpa: null,
  horizontalAccuracyM: 10,
  source: 'gnss',
  phase: 'cruise',
};

test('deadReckon extrapolates along the track with a growing uncertainty', () => {
  assert.equal(deadReckon(last, 10_000), null, 'fresh fix: no estimate');
  const a = deadReckon(last, 60_000)!;
  const b = deadReckon(last, 600_000)!;
  assert.ok(Math.abs(distanceM(last, a) - 15_000) < 10);
  assert.ok(a.lon < last.lon, 'westbound');
  assert.ok(b.uncertaintyM > a.uncertaintyM * 5);
  assert.equal(deadReckon({ ...last, groundSpeedMps: 5 }, 60_000), null, 'not on the ground');
  assert.equal(deadReckon(last, 3 * 3600_000), null, 'too old');
});

test('circleRing is closed and at the right radius', () => {
  const ring = circleRing({ lat: 45, lon: 5 }, 10_000);
  assert.deepEqual(ring[0], ring[ring.length - 1]);
  const [lon, lat] = ring[12]!;
  assert.ok(Math.abs(distanceM({ lat: 45, lon: 5 }, { lat, lon }) - 10_000) < 1);
});

test('circleRing stays continuous across the antimeridian', () => {
  const ring = circleRing({ lat: 10, lon: 179.9 }, 50_000);
  for (let i = 1; i < ring.length; i++) assert.ok(Math.abs(ring[i]![0] - ring[i - 1]![0]) < 1, `jump at ${i}`);
  assert.ok(ring.some(([lon]) => lon > 180));
});
