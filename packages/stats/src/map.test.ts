import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decimatePath, distanceBucket, pathsBounds, simplifyForMap, simplifyPath, uniqueAirports } from './map.ts';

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
