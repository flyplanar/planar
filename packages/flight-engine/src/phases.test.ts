import { test } from 'node:test';
import assert from 'node:assert/strict';
import { annotatePhases, initialPhaseState, phaseStateAfter } from './phases.ts';
import { toTrackPoint } from './sample.ts';
import { simulateFlight } from './simulate.ts';

const CDG = { lat: 49.0097, lon: 2.5479 };
const JFK = { lat: 40.6413, lon: -73.7781 };

/** Run-length encode the phase sequence, dropping blips shorter than `minRun` fixes. */
function sequence(phases: string[], minRun = 10): string[] {
  const runs: { p: string; n: number }[] = [];
  for (const p of phases) {
    const last = runs[runs.length - 1];
    if (last && last.p === p) last.n++;
    else runs.push({ p, n: 1 });
  }
  const out: string[] = [];
  for (const r of runs) if (r.n >= minRun && out[out.length - 1] !== r.p) out.push(r.p);
  return out;
}

test('phases of a simulated long haul follow the expected order', () => {
  const sim = simulateFlight(CDG, JFK);
  const fixes = Array.from({ length: Math.floor(sim.durationS) }, (_, i) => toTrackPoint(sim.at(i, 0)));
  const { points } = annotatePhases(initialPhaseState(), fixes);
  const seq = sequence(points.map((p) => p.phase));
  assert.deepEqual(seq, ['taxi', 'takeoff', 'climb', 'cruise', 'descent', 'approach', 'landing', 'taxi'], seq.join(' → '));
  const cruise = points[Math.floor(points.length / 2)]!;
  assert.equal(cruise.phase, 'cruise');
  assert.ok(Math.abs(cruise.verticalSpeedMps ?? 99) < 0.5);
  // Two minutes into the climb, the 30 s window holds climb samples only.
  const climbing = points[points.findIndex((p) => p.phase === 'climb') + 120]!;
  assert.equal(climbing.phase, 'climb');
  assert.ok(Math.abs((climbing.verticalSpeedMps ?? 0) - 11) < 1.5, String(climbing.verticalSpeedMps));
});

test('a long stop on the ground becomes parked', () => {
  const still = Array.from({ length: 200 }, (_, i) =>
    toTrackPoint({ timestamp: i * 1000, coords: { latitude: 49, longitude: 2.5, altitude: 100, altitudeAccuracy: 5, accuracy: 5, speed: 0, heading: null } }),
  );
  const { points } = annotatePhases(initialPhaseState(), still);
  assert.equal(points[0]!.phase, 'taxi');
  assert.equal(points[199]!.phase, 'parked');
});

test('phase state carries across batches', () => {
  const sim = simulateFlight(CDG, JFK);
  const fixes = Array.from({ length: 3000 }, (_, i) => toTrackPoint(sim.at(i, 0)));
  const whole = annotatePhases(initialPhaseState(), fixes).points.map((p) => p.phase);
  const a = annotatePhases(initialPhaseState(), fixes.slice(0, 1234));
  const b = annotatePhases(a.state, fixes.slice(1234));
  assert.deepEqual([...a.points, ...b.points].map((p) => p.phase), whole);
});

const MAD = { lat: 40.4719, lon: -3.5626 };
const phasesOf = (fixes: ReturnType<typeof toTrackPoint>[]) => annotatePhases(initialPhaseState(), fixes).points.map((p) => p.phase);

test('landing at an airport much higher than the departure is detected', () => {
  const sim = simulateFlight(CDG, MAD, { depElevationM: 120, arrElevationM: 610 });
  const fixes = Array.from({ length: Math.floor(sim.durationS) }, (_, i) => toTrackPoint(sim.at(i, 0)));
  const seq = sequence(phasesOf(fixes));
  assert.deepEqual(seq.slice(-2), ['landing', 'taxi'], seq.join(' → '));
});

test('a track that starts in cruise is recognised as flying', () => {
  const sim = simulateFlight(CDG, JFK);
  const fixes = Array.from({ length: 4000 }, (_, i) => toTrackPoint(sim.at(3000 + i, 0)));
  assert.deepEqual(sequence(phasesOf(fixes)), ['cruise']);
});

test('fixes without a valid speed keep the phase; altitude gaps drop the old vertical speed', () => {
  const sim = simulateFlight(CDG, JFK);
  const fixes = Array.from({ length: 6000 }, (_, i) => toTrackPoint(sim.at(i, 0)));
  for (let i = 4000; i < 4005; i++) fixes[i] = { ...fixes[i]!, groundSpeedMps: null, altGnssM: null };
  const phases = phasesOf(fixes);
  assert.ok(phases.slice(3990, 4010).every((p) => p === 'cruise'), phases.slice(3990, 4010).join(','));
  // During the climb (~t = 700 s), 60 s without altitude: the vertical speed is not carried over.
  const climb = Array.from({ length: 900 }, (_, i) => toTrackPoint(sim.at(i, 0)));
  for (let i = 700; i < 760; i++) climb[i] = { ...climb[i]!, altGnssM: null };
  const out = annotatePhases(initialPhaseState(), climb).points;
  assert.equal(out[750]!.verticalSpeedMps, null);
});

test('phaseStateAfter rebuilds the detector from stored points', () => {
  const sim = simulateFlight(CDG, JFK);
  const fixes = Array.from({ length: 5000 }, (_, i) => toTrackPoint(sim.at(i, 0)));
  const whole = annotatePhases(initialPhaseState(), fixes);
  const restored = phaseStateAfter(whole.points.slice(0, 3000));
  const rest = annotatePhases(restored, fixes.slice(3000)).points.map((p) => p.phase);
  assert.deepEqual(rest, whole.points.slice(3000).map((p) => p.phase));
});

test('a track started on the approach is flying, and one speed spike on the ground is not', () => {
  const LHR = { lat: 51.47, lon: -0.4543 };
  const sim = simulateFlight(CDG, LHR);
  const end = Math.floor(sim.durationS);
  const late = Array.from({ length: 700 }, (_, i) => toTrackPoint(sim.at(end - 700 + i, 0)));
  const seq = sequence(phasesOf(late), 5);
  assert.ok(!seq.includes('takeoff'), seq.join(' → '));
  assert.deepEqual(seq.slice(-2), ['landing', 'taxi'], seq.join(' → '));

  const taxi = Array.from({ length: 60 }, (_, i) => toTrackPoint(sim.at(i, 0)));
  taxi[30] = { ...taxi[30]!, groundSpeedMps: 120 };
  const ground = new Set(['taxi', 'takeoff', 'parked']);
  assert.ok(phasesOf(taxi).every((p) => ground.has(p)), phasesOf(taxi).join(','));
});
