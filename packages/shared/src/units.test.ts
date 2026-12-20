import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compassPoint, convertAltitude, convertSpeed } from './units.ts';
import { destinationPoint, distanceM, runwayPolygon } from './geo.ts';

test('speed conversions', () => {
  assert.ok(Math.abs(convertSpeed(250, 'kmh') - 900) < 1e-9);
  assert.ok(Math.abs(convertSpeed(1852 / 3600, 'kt') - 1) < 1e-12);
  assert.ok(Math.abs(convertSpeed(1609.344 / 3600, 'mph') - 1) < 1e-12);
});

test('altitude conversions', () => {
  assert.ok(Math.abs(convertAltitude(0.3048, 'ft') - 1) < 1e-12);
  assert.equal(convertAltitude(11_000, 'm'), 11_000);
});

test('compass points', () => {
  assert.equal(compassPoint(0), 'N');
  assert.equal(compassPoint(359), 'N');
  assert.equal(compassPoint(90), 'E');
  assert.equal(compassPoint(-90), 'W');
  assert.equal(compassPoint(202.5), 'SSW');
});

test('destinationPoint travels the requested distance', () => {
  const p = { lat: 48.85, lon: 2.35 };
  const q = destinationPoint(p, 37, 120_000);
  assert.ok(Math.abs(distanceM(p, q) - 120_000) < 1);
});

test('destinationPoint wraps longitude across the antimeridian', () => {
  const q = destinationPoint({ lat: 0, lon: 179.9 }, 90, 50_000);
  assert.ok(q.lon < -179 && q.lon > -180);
});

test('runwayPolygon is a closed ring with the right width and length', () => {
  const le = { lat: 49.0, lon: 2.5 };
  const he = destinationPoint(le, 85, 4000);
  const ring = runwayPolygon(le, he, 45);
  assert.equal(ring.length, 5);
  assert.deepEqual(ring[0], ring[4]);
  const pt = (i: number) => ({ lon: ring[i]![0], lat: ring[i]![1] });
  assert.ok(Math.abs(distanceM(pt(0), pt(3)) - 45) < 0.5);
  assert.ok(Math.abs(distanceM(pt(0), pt(1)) - 4000) < 1);
});
