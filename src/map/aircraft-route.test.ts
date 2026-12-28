import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitRoute } from './aircraft-route.ts';

test('the two parts of a route meet at the aircraft', () => {
  const { flown, left, at } = splitRoute({ lat: 22.3, lon: 113.9 }, { lat: 21.2, lon: 105.8 }, { lat: 22, lon: 110 });
  assert.deepEqual(flown.at(-1), at);
  assert.deepEqual(left[0], at);
  assert.ok(Math.abs(at.lon - 110) < 1e-6);
});

test('a route over the antimeridian stays in one piece', () => {
  const { flown, left } = splitRoute({ lat: 35.5, lon: 139.8 }, { lat: 37.6, lon: -122.4 }, { lat: 48, lon: -170 });
  const lons = [...flown, ...left].map((p) => p.lon);
  for (let i = 1; i < lons.length; i++) assert.ok(Math.abs(lons[i]! - lons[i - 1]!) < 20);
});
