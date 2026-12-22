import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boundsTogether, frameBounds, type Bounds, type MapFrame } from './frame.ts';

const size = { width: 393, height: 640 };
const area = { top: 100, right: 345, bottom: 280, left: 48 };

/** Where a point lands in the view for a given frame. */
function project([lon, lat]: [number, number], frame: MapFrame) {
  const y = (l: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (l * Math.PI) / 360)) / (2 * Math.PI);
  const world = 512 * 2 ** frame.zoom;
  return {
    x: size.width / 2 + ((lon - frame.center[0]) / 360) * world,
    y: size.height / 2 + (y(lat) - y(frame.center[1])) * world,
  };
}

test('a route lands inside the visible area, centred', () => {
  const bounds: Bounds = [-8.7, 41.2, 7.2, 43.7];
  const frame = frameBounds(bounds, size, area, 6);
  const nw = project([bounds[0], bounds[3]], frame);
  const se = project([bounds[2], bounds[1]], frame);
  assert.ok(nw.x >= area.left - 0.01 && se.x <= area.right + 0.01);
  assert.ok(nw.y >= area.top - 0.01 && se.y <= area.bottom + 0.01);
  assert.ok(Math.abs((nw.x + se.x) / 2 - (area.left + area.right) / 2) < 0.01);
  assert.ok(Math.abs((nw.y + se.y) / 2 - (area.top + area.bottom) / 2) < 0.01);
});

test('a short hop stays at the zoom limit', () => {
  assert.equal(frameBounds([7.2, 43.6, 7.3, 43.7], size, area, 6).zoom, 6);
});

test('the world always covers the view', () => {
  const frame = frameBounds([-170, -60, 175, 75], size, area, 6);
  const world = 512 * 2 ** frame.zoom;
  assert.ok(world >= size.height - 0.01);
  assert.ok(Number.isFinite(frame.center[1]) && Math.abs(frame.center[1]) <= 85.06);
});

test('a route across the antimeridian keeps a valid longitude', () => {
  const [lon] = frameBounds([140, 35, 238, 60], size, area, 6).center;
  assert.ok(lon >= -180 && lon <= 180);
});

test('routes too far apart: the first ones are framed, the others left out', () => {
  const near: Bounds = [-9, 41, 7, 44];
  const next: Bounds = [7, 25, 52, 44];
  const pacific: Bounds = [140, -34, 242, 36];
  assert.deepEqual(boundsTogether([near, next, pacific], size, area), [-9, 25, 52, 44]);
  assert.deepEqual(boundsTogether([pacific], size, area), pacific);
  assert.equal(boundsTogether([], size, area), null);
});
