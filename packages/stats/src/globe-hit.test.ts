import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createGlobeProjection,
  findNearestGlobeRoute,
  globeHorizonPoint,
  globeRadius,
  GLOBE_RADIUS_RATIO,
  globeUnitVector,
  projectGlobeVector,
} from './globe-hit.ts';

const VIEWPORT = {
  width: 400,
  height: 400,
  centerLonRad: 0,
  centerLatRad: 0,
};

test('findNearestGlobeRoute hits a front-hemisphere route near the tap point', () => {
  const equator = {
    id: 'eq',
    points: [globeUnitVector(0, -30), globeUnitVector(0, 0), globeUnitVector(0, 30)],
  };
  assert.equal(findNearestGlobeRoute(200, 200, VIEWPORT, [equator], 18), 'eq');
  assert.equal(findNearestGlobeRoute(200, 214, VIEWPORT, [equator], 18), 'eq');
  assert.equal(findNearestGlobeRoute(200, 230, VIEWPORT, [equator], 18), null);
});

test('findNearestGlobeRoute ignores routes on the back hemisphere', () => {
  const farSide = {
    id: 'back',
    points: [globeUnitVector(0, 150), globeUnitVector(0, 180), globeUnitVector(0, -150)],
  };
  assert.equal(findNearestGlobeRoute(200, 200, VIEWPORT, [farSide], 30), null);
});

test('findNearestGlobeRoute picks the closest visible route and clips at the horizon', () => {
  const radius = 400 * GLOBE_RADIUS_RATIO;
  const near = { id: 'near', points: [globeUnitVector(2, -20), globeUnitVector(2, 20)] };
  const far = { id: 'far', points: [globeUnitVector(8, -20), globeUnitVector(8, 20)] };
  const targetY = 200 - radius * Math.sin((3 * Math.PI) / 180);
  assert.equal(findNearestGlobeRoute(200, targetY, VIEWPORT, [far, near], 25), 'near');

  // Segment crossing the eastern horizon at lon=90° should be hittable on the visible rim.
  const limb = { id: 'limb', points: [globeUnitVector(0, 70), globeUnitVector(0, 110)] };
  assert.equal(findNearestGlobeRoute(200 + radius - 2, 200, VIEWPORT, [limb], 10), 'limb');
  // Far outside the sphere should not hit.
  assert.equal(findNearestGlobeRoute(200 + radius + 25, 200, VIEWPORT, [limb], 10), null);
});

test('findNearestGlobeRoute gives overlapping routes to the first one listed', () => {
  const points = [globeUnitVector(0, -30), globeUnitVector(0, 30)];
  const routes = [
    { id: 'latest', points },
    { id: 'older', points },
  ];
  assert.equal(findNearestGlobeRoute(200, 205, VIEWPORT, routes, 18), 'latest');
  assert.equal(findNearestGlobeRoute(200, 218, VIEWPORT, routes, 18), 'latest');
});

test('findNearestGlobeRoute handles empty inputs and zero-size viewports', () => {
  const route = { id: 'r', points: [globeUnitVector(0, -10), globeUnitVector(0, 10)] };
  assert.equal(findNearestGlobeRoute(0, 0, { ...VIEWPORT, width: 0 }, [route]), null);
  assert.equal(findNearestGlobeRoute(200, 200, VIEWPORT, []), null);
});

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
