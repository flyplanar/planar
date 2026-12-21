import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateAttitude } from './attitude.ts';

const p = (t: number, trackDeg: number | null, gs: number | null = 230, vs: number | null = 0) => ({ t: t * 1000, trackDeg, groundSpeedMps: gs, verticalSpeedMps: vs });
const near = (a: number, b: number, tol = 0.5) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('level flight is level', () => {
  const a = estimateAttitude([p(0, 90), p(4, 90), p(8, 90)]);
  near(a.pitchDeg, 0);
  near(a.bankDeg, 0);
});

test('climb pitch is the flight-path angle', () => {
  // 2,500 ft/min ≈ 12.7 m/s at 130 m/s → 5.6°.
  near(estimateAttitude([p(0, 90, 130, 12.7)]).pitchDeg, 5.58, 0.05);
  near(estimateAttitude([p(0, 90, 130, -8)]).pitchDeg, -3.52, 0.05);
});

test('standard rate turn at 230 m/s gives the coordinated bank, sign by direction', () => {
  // 3°/s for 4 s: 90 → 102; atan(230 · 3° · π/180 / g) ≈ 50.8° → clamped to 45.
  near(estimateAttitude([p(0, 90), p(4, 102)]).bankDeg, 45);
  // 1°/s: atan(230 · 0.01745 / 9.81) ≈ 22.3°.
  near(estimateAttitude([p(0, 90), p(4, 94)]).bankDeg, 22.25, 0.1);
  near(estimateAttitude([p(0, 94), p(4, 90)]).bankDeg, -22.25, 0.1);
});

test('turn through north wraps', () => {
  near(estimateAttitude([p(0, 358), p(4, 2)]).turnRateDegS, 1, 0.01);
  near(estimateAttitude([p(0, 2), p(4, 358)]).turnRateDegS, -1, 0.01);
});

test('on the ground, without track or too short a span: level', () => {
  assert.deepEqual(estimateAttitude([p(0, 90, 10), p(4, 120, 10)]), { pitchDeg: 0, bankDeg: 0, turnRateDegS: 0 });
  assert.equal(estimateAttitude([p(0, 90), p(1, 100)]).bankDeg, 0);
  assert.equal(estimateAttitude([p(0, 90), p(20, 100), p(40, 110)]).bankDeg, 0);
  assert.equal(estimateAttitude([]).bankDeg, 0);
  assert.equal(estimateAttitude([p(0, 90, 230, null)]).pitchDeg, 0);
});
