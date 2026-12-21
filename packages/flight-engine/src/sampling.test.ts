import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialSamplingState, profileFor, SLOWDOWN_AFTER_MS, stepSampling } from './sampling.ts';
import { annotatePhases, initialPhaseState } from './phases.ts';
import { toTrackPoint } from './sample.ts';
import { simulateFlight } from './simulate.ts';

const fix = (t: number, phase: 'cruise' | 'climb' | 'parked' | 'taxi', vs: number | null = 0) => ({ t, phase, verticalSpeedMps: vs });

test('profileFor: cruise only when level, parked when parked', () => {
  assert.equal(profileFor({ phase: 'cruise', verticalSpeedMps: 0.5 }), 'cruise');
  assert.equal(profileFor({ phase: 'cruise', verticalSpeedMps: null }), 'cruise');
  assert.equal(profileFor({ phase: 'cruise', verticalSpeedMps: -4 }), 'dynamic');
  assert.equal(profileFor({ phase: 'parked', verticalSpeedMps: null }), 'parked');
  assert.equal(profileFor({ phase: 'approach', verticalSpeedMps: -5 }), 'dynamic');
});

test('slows down only after a lasting calm, speeds up at once', () => {
  let s = stepSampling(initialSamplingState(), [fix(0, 'cruise'), fix(60_000, 'cruise')]);
  assert.equal(s.profile, 'dynamic');
  s = stepSampling(s, [fix(SLOWDOWN_AFTER_MS, 'cruise')]);
  assert.equal(s.profile, 'cruise');
  s = stepSampling(s, [fix(SLOWDOWN_AFTER_MS + 4_000, 'cruise', -6)]);
  assert.equal(s.profile, 'dynamic');
  assert.equal(s.candidateSince, null);
});

test('a short level-off restarts the wait', () => {
  let s = stepSampling(initialSamplingState(), [fix(0, 'cruise'), fix(100_000, 'climb', 5), fix(110_000, 'cruise')]);
  s = stepSampling(s, [fix(200_000, 'cruise')]);
  assert.equal(s.profile, 'dynamic');
  s = stepSampling(s, [fix(110_000 + SLOWDOWN_AFTER_MS, 'cruise')]);
  assert.equal(s.profile, 'cruise');
});

test('parked follows the same wait, and leaving parked is immediate', () => {
  let s = stepSampling(initialSamplingState(), [fix(0, 'parked', null), fix(SLOWDOWN_AFTER_MS, 'parked', null)]);
  assert.equal(s.profile, 'parked');
  s = stepSampling(s, [fix(SLOWDOWN_AFTER_MS + 1_000, 'taxi', null)]);
  assert.equal(s.profile, 'dynamic');
});

test('a simulated long haul samples sparsely in cruise and fully around takeoff and landing', () => {
  const CDG = { lat: 49.0097, lon: 2.5479 };
  const JFK = { lat: 40.6413, lon: -73.7781 };
  const sim = simulateFlight(CDG, JFK);
  const fixes = Array.from({ length: Math.floor(sim.durationS) }, (_, i) => toTrackPoint(sim.at(i, 0)));
  const { points } = annotatePhases(initialPhaseState(), fixes);
  let s = initialSamplingState();
  const profiles = points.map((p) => (s = stepSampling(s, [p])).profile);
  const share = profiles.filter((p) => p === 'cruise').length / profiles.length;
  assert.ok(share > 0.6, `cruise share ${share}`);
  for (const i of [0, 60, profiles.length - 60, profiles.length - 1]) assert.notEqual(profiles[i], 'cruise', `fix ${i}`);
  // Every non-cruise phase is sampled at full rate.
  points.forEach((p, i) => {
    if (p.phase === 'takeoff' || p.phase === 'approach' || p.phase === 'landing') assert.equal(profiles[i], 'dynamic', `${p.phase} at ${i}`);
  });
});
