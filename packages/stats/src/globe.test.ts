import assert from 'node:assert/strict';
import test from 'node:test';
import { projectOrthographic, sampleGreatCircle } from './globe.ts';

test('orthographic projection centres the selected coordinate', () => {
  const projected = projectOrthographic({ lat: 48, lon: 2 }, { latitude: 48, longitude: 2 });
  assert.ok(Math.abs(projected.x) < 1e-12);
  assert.ok(Math.abs(projected.y) < 1e-12);
  assert.ok(Math.abs(projected.depth - 1) < 1e-12);
});

test('orthographic projection marks the far side as hidden', () => {
  const projected = projectOrthographic({ lat: 0, lon: 180 }, { latitude: 0, longitude: 0 });
  assert.ok(Math.abs(projected.x) < 1e-12);
  assert.ok(Math.abs(projected.y) < 1e-12);
  assert.ok(projected.depth < -0.999999);
});

test('great-circle sampling crosses the antimeridian by the short route', () => {
  const route = sampleGreatCircle({ lat: 0, lon: 170 }, { lat: 0, lon: -170 }, 8);
  assert.equal(route.length, 9);
  assert.equal(route[0]?.lon, 170);
  assert.equal(route.at(-1)?.lon, -170);
  assert.ok(Math.abs(Math.abs(route[4]!.lon) - 180) < 1e-8);
  assert.ok(route.every((point) => Math.abs(point.lon) > 160));
});

test('great-circle sampling handles identical and nearly antipodal coordinates', () => {
  assert.deepEqual(sampleGreatCircle({ lat: 2, lon: 3 }, { lat: 2, lon: 3 }, 10), [
    { lat: 2, lon: 3 },
    { lat: 2, lon: 3 },
  ]);
  const route = sampleGreatCircle({ lat: 0, lon: 0 }, { lat: 0, lon: 179.999 }, 12);
  assert.equal(route.length, 13);
  assert.ok(route.every((point) => Number.isFinite(point.lat) && Number.isFinite(point.lon)));
});
