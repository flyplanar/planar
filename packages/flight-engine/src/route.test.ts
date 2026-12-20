import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distanceM, interpolateGreatCircle, destinationPoint, initialBearingDeg } from '@planar/shared';
import { estimateArrival, routeProgress } from './route.ts';
import { gateFixes, initialGate, toTrackPoint } from './sample.ts';
import { simulateFlight } from './simulate.ts';

const CDG = { lat: 49.0097, lon: 2.5479 };
const JFK = { lat: 40.6413, lon: -73.7781 };
const NCE = { lat: 43.6584, lon: 7.2159 };

test('routeProgress: on the route, halfway', () => {
  const mid = interpolateGreatCircle(CDG, JFK, 0.5);
  const p = routeProgress(CDG, JFK, mid);
  assert.ok(Math.abs(p.fraction - 0.5) < 1e-3);
  assert.ok(Math.abs(p.crossTrackM) < 50);
  assert.ok(Math.abs(p.toGoM - p.totalM / 2) < 1000);
});

test('routeProgress: off the route to the right is positive', () => {
  const mid = interpolateGreatCircle(CDG, NCE, 0.5);
  const bearing = initialBearingDeg(mid, NCE);
  const right = destinationPoint(mid, (bearing + 90) % 360, 20_000);
  const p = routeProgress(CDG, NCE, right);
  assert.ok(Math.abs(p.crossTrackM - 20_000) < 200, String(p.crossTrackM));
  assert.ok(routeProgress(CDG, NCE, CDG).alongM === 0);
});

test('estimateArrival only when flying', () => {
  assert.equal(estimateArrival(0, 100_000, 10), null);
  const eta = estimateArrival(0, 240_000, 240)!;
  assert.equal(eta, (1000 + 600) * 1000);
});

test('simulateFlight: plausible long haul, consistent with the fix gate', () => {
  const sim = simulateFlight(CDG, JFK);
  assert.ok(sim.durationS > 6.5 * 3600 && sim.durationS < 8.5 * 3600, String(sim.durationS / 3600));
  const start = 1_000_000;
  const first = sim.at(0, start);
  const last = sim.at(sim.durationS, start);
  assert.ok(distanceM({ lat: first.coords.latitude, lon: first.coords.longitude }, CDG) < 500);
  assert.ok(distanceM({ lat: last.coords.latitude, lon: last.coords.longitude }, JFK) < 500);
  const cruise = sim.at(sim.durationS / 2, start);
  assert.equal(cruise.coords.altitude, 11_000);
  // Every 1 Hz fix passes the plausibility gate.
  const fixes = Array.from({ length: 3600 }, (_, i) => toTrackPoint(sim.at(i * 5, start)));
  const { rejected, accepted } = gateFixes(initialGate(), fixes);
  assert.equal(rejected, 0);
  assert.equal(accepted.length, fixes.length);
});

test('simulateFlight: a short hop never reaches cruise', () => {
  const sim = simulateFlight(CDG, { lat: 49.45, lon: 2.11 }); // ~60 km
  const peak = Math.max(...Array.from({ length: 200 }, (_, i) => sim.at((sim.durationS * i) / 200, 0).coords.altitude ?? 0));
  assert.ok(peak < 6_000 && peak > 1_000, String(peak));
});
