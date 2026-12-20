import { test } from 'node:test';
import assert from 'node:assert/strict';
import { earthLaps, moonProgress, sunPerMille, timeDilationSeconds } from './fun.ts';

test('earthLaps: 100 000 km = 2 laps + ~49.5 %', () => {
  const r = earthLaps(100_000_000);
  assert.equal(r.laps, 2);
  assert.ok(Math.abs(r.progress - 0.4953) < 0.001);
});

test('earthLaps: negative distance clamps to zero', () => {
  assert.deepEqual(earthLaps(-5), { laps: 0, progress: 0, ratio: 0 });
});

test('moonProgress: 1 000 000 km = 1 round trip', () => {
  const r = moonProgress(1_000_000_000);
  assert.equal(r.roundTrips, 1);
  assert.ok(Math.abs(r.ratio - 2.6015) < 0.001);
});

test('sunPerMille: 1 AU = 1000 ‰', () => {
  assert.ok(Math.abs(sunPerMille(149_597_870_700) - 1000) < 1e-9);
});

test('time dilation: 10 h at 250 m/s, 11 km → passenger ages ~30 ns more', () => {
  const r = timeDilationSeconds({ durationS: 36_000, groundSpeedMps: 250, altitudeM: 11_000 });
  assert.ok(r.velocityS < 0 && r.gravityS > 0);
  assert.ok(r.totalS > 25e-9 && r.totalS < 35e-9, `total ${r.totalS}`);
});
