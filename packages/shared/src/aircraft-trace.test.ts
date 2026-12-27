import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adsbTraceUrl, flightTrace, parseAdsbTrace, traceTrackPoints } from './aircraft-trace.ts';
import { interpolateGreatCircle } from './geo.ts';

const NCE = { lat: 43.66, lon: 7.21 };
const ORY = { lat: 48.72, lon: 2.36 };
const start = Date.UTC(2026, 5, 10, 8);
const HOUR = 3_600_000;
const leg = (a: typeof NCE, b: typeof NCE, from: number) =>
  Array.from({ length: 61 }, (_, i) => ({ t: from + i * 60_000, ...interpolateGreatCircle(a, b, i / 60), altitudeFt: 30_000, groundSpeedKt: 400, trackDeg: 330 }));

test('reads a readsb trace, ground altitude included', () => {
  const points = parseAdsbTrace({ icao: '39abcd', timestamp: 1_000, trace: [
    [0, 43.6, 7.2, 'ground', 12.5, 40, 0, null, null, 'adsb_icao', null],
    [4.5, 43.7, 7.3, 1200, 160, 41, 0, 900, null, 'adsb_icao', 1350],
    [9, null, 7.3, 1200],
  ] });
  assert.equal(points.length, 2);
  assert.deepEqual(points[0], { t: 1_000_000, lat: 43.6, lon: 7.2, altitudeFt: 0, groundSpeedKt: 12.5, trackDeg: 40 });
  assert.equal(points[1]!.t, 1_004_500);
  assert.equal(points[1]!.altitudeFt, 1350);
  assert.deepEqual(parseAdsbTrace({ error: 'nope' }), []);
});

test('refuses anything but a 24-bit address', () => {
  assert.throws(() => adsbTraceUrl('../v2'));
  assert.match(adsbTraceUrl('39ABCD'), /full\/39abcd$/);
});

test('keeps only the flight out of a day of rotations', () => {
  const day = [...leg(ORY, NCE, start - 2 * HOUR), ...leg(NCE, ORY, start), ...leg(ORY, NCE, start + 3 * HOUR)];
  const mine = flightTrace(day, { departure: NCE, arrival: ORY, departureAt: start, arrivalAt: start + HOUR });
  assert.equal(mine?.length, 61);
});

test('a path that stops half-way is not a flight', () => {
  const half = leg(NCE, ORY, start).slice(0, 30);
  assert.equal(flightTrace(half, { departure: NCE, arrival: ORY, departureAt: start, arrivalAt: start + HOUR }), null);
});

test('thins long paths and keeps both ends', () => {
  const long = Array.from({ length: 5_000 }, (_, i) => ({ t: i, lat: 0, lon: i / 100, altitudeFt: 1000, groundSpeedKt: 100, trackDeg: null }));
  const points = traceTrackPoints(long);
  assert.equal(points.length, 1500);
  assert.equal(points.at(-1)!.t, 4_999);
  assert.ok(points.every((p, i) => i === 0 || p.t > points[i - 1]!.t));
  assert.equal(Math.round(points[0]!.altGnssM!), 305);
  assert.equal(points[0]!.source, 'imported');
});
