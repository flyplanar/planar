import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distanceM, greatCirclePath, initialBearingDeg, interpolateGreatCircle } from './geo.ts';

const CDG = { lat: 49.0097, lon: 2.5479 };
const JFK = { lat: 40.6413, lon: -73.7781 };
const NCE = { lat: 43.6584, lon: 7.2159 };

test('distance CDG–JFK ≈ 5 835 km', () => {
  assert.ok(Math.abs(distanceM(CDG, JFK) / 1000 - 5835) < 15);
});

test('distance CDG–NCE ≈ 685 km', () => {
  assert.ok(Math.abs(distanceM(CDG, NCE) / 1000 - 685) < 10);
});

test('distance is zero for identical points', () => {
  assert.equal(distanceM(CDG, CDG), 0);
});

test('initial bearing CDG→JFK is west-north-west', () => {
  const b = initialBearingDeg(CDG, JFK);
  assert.ok(b > 285 && b < 300, `bearing ${b}`);
});

test('interpolation endpoints match inputs', () => {
  const p0 = interpolateGreatCircle(CDG, JFK, 0);
  const p1 = interpolateGreatCircle(CDG, JFK, 1);
  assert.ok(Math.abs(p0.lat - CDG.lat) < 1e-9 && Math.abs(p0.lon - CDG.lon) < 1e-9);
  assert.ok(Math.abs(p1.lat - JFK.lat) < 1e-9 && Math.abs(p1.lon - JFK.lon) < 1e-9);
});

test('great circle path bulges north on a transatlantic route', () => {
  const path = greatCirclePath(CDG, JFK, 10);
  assert.equal(path.length, 11);
  const maxLat = Math.max(...path.map((p) => p.lat));
  assert.ok(maxLat > 51, `max lat ${maxLat}`);
});

test('greatCirclePath stays continuous across the antimeridian (HND → SFO)', () => {
  const path = greatCirclePath({ lat: 35.55, lon: 139.78 }, { lat: 37.62, lon: -122.38 }, 64);
  for (let i = 1; i < path.length; i++) {
    assert.ok(Math.abs(path[i]!.lon - path[i - 1]!.lon) < 10, `jump at ${i}`);
  }
  assert.ok(Math.abs(path[path.length - 1]!.lon - (360 - 122.38)) < 1e-6);
});
