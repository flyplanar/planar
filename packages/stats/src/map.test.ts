import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decimatePath, distanceBucket, nearestLonCopy, pathsBounds, placeAirports, simplifyForMap, simplifyPath, uniqueAirports } from './map.ts';

const line = (n: number) => Array.from({ length: n }, (_, i) => ({ lat: 0, lon: i / 10 }));

test('simplifyPath: a straight line keeps only its endpoints', () => {
  const out = simplifyPath(line(1000), 0.01);
  assert.deepEqual(out, [
    { lat: 0, lon: 0 },
    { lat: 0, lon: 99.9 },
  ]);
});

test('simplifyPath: keeps a corner above the tolerance, drops noise below it', () => {
  const path = [
    { lat: 0, lon: 0 },
    { lat: 0.001, lon: 1 },
    { lat: 0, lon: 2 },
    { lat: 5, lon: 2 },
  ];
  assert.deepEqual(simplifyPath(path, 0.01), [path[0], path[2], path[3]]);
});

test('simplifyPath: short paths are returned as copies', () => {
  const p = [{ lat: 1, lon: 2 }];
  const out = simplifyPath(p, 1);
  assert.deepEqual(out, p);
  assert.notEqual(out, p);
});

test('decimatePath: caps the length and keeps both ends', () => {
  const p = line(1001);
  const out = decimatePath(p, 100);
  assert.ok(out.length <= 100, String(out.length));
  assert.equal(out[0], p[0]);
  assert.equal(out.at(-1), p.at(-1));
  assert.equal(decimatePath(line(5), 10).length, 5);
});

test('simplifyForMap: a zigzag above the tolerance is still capped', () => {
  const zigzag = Array.from({ length: 5000 }, (_, i) => ({ lat: i % 2, lon: i / 100 }));
  const out = simplifyForMap(zigzag, 300);
  assert.ok(out.length <= 300, String(out.length));
  assert.equal(out.at(-1), zigzag.at(-1));
});

test('distanceBucket: short, medium, long, ultra long', () => {
  assert.equal(distanceBucket(500_000), 0);
  assert.equal(distanceBucket(1_500_000), 1);
  assert.equal(distanceBucket(6_000_000), 2);
  assert.equal(distanceBucket(12_000_000), 3);
});

test('pathsBounds: union of paths, null when empty, world when wider than a turn', () => {
  assert.equal(pathsBounds([]), null);
  assert.equal(pathsBounds([[]]), null);
  assert.deepEqual(
    pathsBounds([
      [
        { lat: 48, lon: 2 },
        { lat: 40, lon: -74 },
      ],
      [{ lat: 35, lon: 139 }],
    ]),
    [-74, 35, 139, 48],
  );
  // Unwrapped transpacific path (Tokyo → Los Angeles) next to a flight over Europe.
  assert.deepEqual(
    pathsBounds([
      [
        { lat: 35, lon: 139 },
        { lat: 34, lon: 241 },
      ],
      [{ lat: 48, lon: 2 }],
    ]),
    [2, 34, 241, 48],
  );
  assert.deepEqual(
    pathsBounds([
      [
        { lat: 0, lon: -170 },
        { lat: 10, lon: 200 },
      ],
    ]),
    [-180, 0, 180, 10],
  );
});

test('uniqueAirports: first occurrence of each code', () => {
  const out = uniqueAirports([
    { code: 'CDG', lat: 49, lon: 2.5 },
    { code: 'JFK', lat: 40.6, lon: -73.8 },
    { code: 'CDG', lat: 0, lon: 0 },
  ]);
  assert.deepEqual(
    out.map((a) => a.code),
    ['CDG', 'JFK'],
  );
  assert.equal(out[0]?.lat, 49);
});

test('nearestLonCopy: shifts by whole turns towards the reference', () => {
  assert.equal(nearestLonCopy(-118, 241), 242);
  assert.equal(nearestLonCopy(139, -221), -221);
  assert.equal(nearestLonCopy(2.5, 3), 2.5);
  assert.equal(nearestLonCopy(170, -540), -550);
});

test('placeAirports: airports sit on the ends of unwrapped transpacific paths', () => {
  // NRT → LAX unwrapped eastwards: the path runs 140 → 241.6, LAX is stored at -118.4.
  const nrt = { code: 'NRT', lat: 35.8, lon: 140.4 };
  const lax = { code: 'LAX', lat: 33.9, lon: -118.4 };
  const path = [
    { lat: 35.8, lon: 140.4 },
    { lat: 45, lon: 190 },
    { lat: 33.9, lon: 241.6 },
  ];
  const out = placeAirports([
    { airport: nrt, nearLon: path[0]!.lon },
    { airport: lax, nearLon: path.at(-1)!.lon },
  ]);
  assert.equal(out[0], nrt);
  assert.ok(Math.abs(out[1]!.lon - 241.6) < 1e-9, String(out[1]!.lon));
  assert.equal(lax.lon, -118.4, 'input left untouched');
  // Bounds now hug the path instead of spanning the whole world.
  const bounds = pathsBounds([path, out])!;
  assert.ok(bounds[2] - bounds[0] < 110, String(bounds));
});

test('placeAirports: dedups by code and follows most of the paths using an airport', () => {
  const lax = { code: 'LAX', lat: 33.9, lon: -118.4 };
  const out = placeAirports([
    { airport: lax, nearLon: 241.6 },
    { airport: { ...lax, lat: 0 }, nearLon: -118.4 },
    { airport: lax, nearLon: -118.3 },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0]!.lat, 33.9);
  assert.equal(out[0]!.lon, -118.4);
});
