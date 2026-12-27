import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createGlobeProjection,
  globeHorizonPoint,
  globeRadius,
  GLOBE_RADIUS_RATIO,
  globeUnitVector,
  projectGlobeVector,
} from './globe-projection.ts';

test('projectGlobeVector matches the geographic orthographic projection', () => {
  const degrees = Math.PI / 180;
  const transform = createGlobeProjection(25 * degrees, 40 * degrees, 180, 150, 120);
  for (const [lat, lon] of [[0, 0], [48.7, 2.4], [-33.9, 151.2], [64.1, -21.9], [40, 25], [-80, -120]] as const) {
    const projected = projectGlobeVector(globeUnitVector(lat, lon), transform);
    const phi = lat * degrees;
    const dLon = lon * degrees - 25 * degrees;
    const c = 40 * degrees;
    const east = Math.cos(phi) * Math.sin(dLon);
    const north = Math.cos(c) * Math.sin(phi) - Math.sin(c) * Math.cos(phi) * Math.cos(dLon);
    const depth = Math.sin(c) * Math.sin(phi) + Math.cos(c) * Math.cos(phi) * Math.cos(dLon);
    assert.ok(Math.abs(projected.x - (180 + 120 * east)) < 1e-9);
    assert.ok(Math.abs(projected.y - (150 - 120 * north)) < 1e-9);
    assert.ok(Math.abs(projected.depth - depth) < 1e-12);
  }
  // The centre faces the viewer; the pole above it is up on screen.
  const centre = projectGlobeVector(globeUnitVector(40, 25), transform);
  assert.ok(Math.abs(centre.x - 180) < 1e-9 && Math.abs(centre.y - 150) < 1e-9 && Math.abs(centre.depth - 1) < 1e-12);
  assert.ok(projectGlobeVector(globeUnitVector(90, 0), transform).y < 150);
});

test('globeHorizonPoint lands on the rim of the sphere', () => {
  const transform = createGlobeProjection(0, 0, 200, 200, globeRadius(400, 400));
  const a = projectGlobeVector(globeUnitVector(10, 80), transform);
  const b = projectGlobeVector(globeUnitVector(10, 100), transform);
  const edge = globeHorizonPoint(a, b, transform);
  assert.ok(Math.abs(Math.hypot(edge.x - 200, edge.y - 200) - 400 * GLOBE_RADIUS_RATIO) < 1e-9);
});

test('globeRadius uses the shorter side of the canvas', () => {
  assert.equal(globeRadius(390, 300), 300 * GLOBE_RADIUS_RATIO);
  assert.equal(globeRadius(0, 300), 0);
});
