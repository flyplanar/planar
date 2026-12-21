import { test } from 'node:test';
import assert from 'node:assert/strict';
import { destinationPoint, distanceM, type LatLon, type TrackPoint } from '@planar/shared';
import { pressureAtAltitudeHpa } from './isa.ts';
import { filterFixes, filterStateAfter, initialFilter, KALMAN, type FilterState } from './kalman.ts';
import { toTrackPoint } from './sample.ts';
import { DEFAULT_PROFILE, simulateFlight } from './simulate.ts';

const CDG = { lat: 49.0097, lon: 2.5479 };
const FCO = { lat: 41.8003, lon: 12.2389 };
const START = 1_700_000_000_000;
/** Seconds from the start of a simulated flight to liftoff (taxi + takeoff roll). */
const LIFTOFF_S = DEFAULT_PROFILE.taxiS + DEFAULT_PROFILE.rollS;

/** Deterministic PRNG (mulberry32) with Gaussian draws, so every run sees the same noise. */
function rng(seed: number) {
  let a = seed >>> 0;
  const uniform = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
  return { uniform, gauss };
}

interface Sample {
  truth: TrackPoint;
  fix: TrackPoint;
}

interface NoiseOptions {
  seed?: number;
  posSigmaM?: number;
  altSigmaM?: number;
  /** Fraction of fixes replaced by a gross outlier 1–5 km away. */
  outliers?: number;
}

/**
 * Airborne part of a simulated flight at 1 Hz, with Gaussian GNSS noise on position, speed,
 * course and altitude. The ground part is left out: the simulator holds the position still
 * during the takeoff and landing rolls while reporting a speed, which no filter should believe.
 */
function noisyFlight(dep: LatLon, arr: LatLon, from: number, to: number, opts: NoiseOptions = {}): Sample[] {
  const { posSigmaM = 12, altSigmaM = 10, outliers = 0 } = opts;
  const r = rng(opts.seed ?? 1);
  const sim = simulateFlight(dep, arr);
  const end = Math.min(to, sim.durationS - LIFTOFF_S);
  const out: Sample[] = [];
  for (let t = from; t <= end; t++) {
    const truth = toTrackPoint(sim.at(LIFTOFF_S + t, START));
    const outlier = r.uniform() < outliers;
    const dE = outlier ? 0 : r.gauss() * posSigmaM;
    const dN = outlier ? 1000 + r.uniform() * 4000 : r.gauss() * posSigmaM;
    const pos = destinationPoint(truth, (Math.atan2(dE, dN) * 180) / Math.PI + (outlier ? r.uniform() * 360 : 0), Math.hypot(dE, dN));
    out.push({
      truth,
      fix: {
        ...truth,
        lat: pos.lat,
        lon: pos.lon,
        altGnssM: truth.altGnssM! + r.gauss() * altSigmaM,
        groundSpeedMps: Math.max(0, truth.groundSpeedMps! + r.gauss() * 0.5),
        trackDeg: (truth.trackDeg! + r.gauss() + 360) % 360,
        horizontalAccuracyM: posSigmaM * 1.5,
      },
    });
  }
  return out;
}

const rms = (xs: readonly number[]) => Math.sqrt(xs.reduce((s, x) => s + x * x, 0) / xs.length);

/** Filtered point at each truth time (absent when the fix was rejected). */
function byTime(points: readonly TrackPoint[]): Map<number, TrackPoint> {
  return new Map(points.map((p) => [p.t, p]));
}

test('filtered position is clearly closer to the truth than the raw fixes', () => {
  const samples = noisyFlight(CDG, FCO, 0, 3000);
  const { accepted, rejected } = filterFixes(initialFilter(), samples.map((s) => s.fix));
  assert.equal(rejected, 0);
  assert.equal(accepted.length, samples.length);
  // Skip the first minute while the filter settles.
  const settled = samples.slice(60);
  const out = byTime(accepted);
  const raw = rms(settled.map((s) => distanceM(s.fix, s.truth)));
  const filtered = rms(settled.map((s) => distanceM(out.get(s.truth.t)!, s.truth)));
  assert.ok(filtered < raw * 0.6, `raw ${raw.toFixed(1)} m, filtered ${filtered.toFixed(1)} m`);
  // Speed and course stay close to the truth.
  const speedErr = rms(settled.map((s) => out.get(s.truth.t)!.groundSpeedMps! - s.truth.groundSpeedMps!));
  assert.ok(speedErr < 2, `speed rms ${speedErr.toFixed(2)} m/s`);
});

test('gross outliers are rejected and never reach the output', () => {
  const samples = noisyFlight(CDG, FCO, 0, 2000, { outliers: 0.02, seed: 7 });
  const outliers = samples.filter((s) => distanceM(s.fix, s.truth) > 500).length;
  assert.ok(outliers > 20);
  const { accepted, rejected, state } = filterFixes(initialFilter(), samples.map((s) => s.fix));
  // The first point must seed the filter, so a gross error there cannot be rejected in advance.
  const badSeed = distanceM(samples[0]!.fix, samples[0]!.truth) > 500;
  assert.equal(rejected + state.pending.length, outliers - Number(badSeed));
  const truth = byTime(samples.map((s) => s.truth));
  const worst = Math.max(...accepted.filter((p) => !badSeed || p.t !== samples[0]!.fix.t).map((p) => distanceM(p, truth.get(p.t)!)));
  assert.ok(worst < 100, `worst ${worst.toFixed(0)} m`);
});

test('a bad first fix is replaced once the real track proves it wrong', () => {
  const samples = noisyFlight(CDG, FCO, 1500, 1700, { seed: 3 });
  const bad: TrackPoint = { ...samples[0]!.fix, t: samples[0]!.fix.t - 1000, lat: samples[0]!.fix.lat + 0.5, horizontalAccuracyM: 65 };
  const { accepted, rejected, state } = filterFixes(initialFilter(), [bad, ...samples.map((s) => s.fix)]);
  // Bad seed + every real fix: the held ones are replayed after the re-initialisation.
  assert.equal(accepted.length, samples.length + 1);
  assert.equal(rejected, 0);
  assert.equal(state.pending.length, 0);
  const lastOut = accepted[accepted.length - 1]!;
  assert.ok(distanceM(lastOut, samples[samples.length - 1]!.truth) < 50);
});

test('a real jump re-initialises the filter after a few consistent fixes', () => {
  const samples = noisyFlight(CDG, FCO, 1500, 1800, { seed: 4 });
  // From the middle on, every fix is 30 km further north (e.g. the OS fixed a wrong solution).
  const shifted = samples.map((s, i) =>
    i < 150 ? s : { truth: { ...s.truth, lat: s.truth.lat + 0.27 }, fix: { ...s.fix, lat: s.fix.lat + 0.27 } },
  );
  const { accepted, rejected } = filterFixes(initialFilter(), shifted.map((s) => s.fix));
  assert.equal(rejected, 0);
  assert.equal(accepted.length, shifted.length);
  const out = byTime(accepted);
  const tail = shifted.slice(-100).map((s) => distanceM(out.get(s.truth.t)!, s.truth));
  assert.ok(Math.max(...tail) < 60, `max ${Math.max(...tail).toFixed(0)} m`);
});

test('a long gap restarts the filter on the next fix', () => {
  const samples = noisyFlight(CDG, FCO, 1500, 1900, { seed: 5 });
  const withGap = [...samples.slice(0, 100), ...samples.slice(100 + 180)];
  const { accepted, rejected } = filterFixes(initialFilter(), withGap.map((s) => s.fix));
  assert.equal(rejected, 0);
  assert.equal(accepted.length, withGap.length);
  const after = accepted[100]!;
  assert.equal(after.t, samples[280]!.fix.t);
  assert.ok(distanceM(after, samples[280]!.truth) < 60);
});

test('crossing the antimeridian is seamless', () => {
  const a = { lat: 50, lon: 170 };
  const b = { lat: 52, lon: -170 };
  const samples = noisyFlight(a, b, 1500, 3500, { seed: 6 });
  assert.ok(samples.some((s) => s.truth.lon > 179) && samples.some((s) => s.truth.lon < -179));
  const { accepted, rejected } = filterFixes(initialFilter(), samples.map((s) => s.fix));
  assert.equal(rejected, 0);
  assert.ok(accepted.every((p) => p.lon >= -180 && p.lon <= 180));
  const out = byTime(accepted);
  const settled = samples.slice(60);
  const raw = rms(settled.map((s) => distanceM(s.fix, s.truth)));
  const filtered = rms(settled.map((s) => distanceM(out.get(s.truth.t)!, s.truth)));
  assert.ok(filtered < raw * 0.6, `raw ${raw.toFixed(1)} m, filtered ${filtered.toFixed(1)} m`);
  // Course stays continuous over the crossing (~80° east-north-east, never a 360° flip).
  const tracks = accepted.slice(60).map((p) => p.trackDeg!);
  assert.ok(tracks.every((t) => t > 40 && t < 120), `${Math.min(...tracks)}–${Math.max(...tracks)}`);
});

test('vertical speed has the right sign and size in climb, cruise and descent', () => {
  // Stop at touchdown; the fixed-location landing roll is not an airborne descent sample.
  const samples = noisyFlight(CDG, FCO, 0, 99_999, { seed: 8 }).slice(0, -LIFTOFF_S);
  const { accepted } = filterFixes(initialFilter(), samples.map((s) => s.fix));
  const out = byTime(accepted);
  // Truth from the noise-free altitudes, ±10 s.
  const truthVs = (i: number) => (samples[i + 10]!.truth.altGnssM! - samples[i - 10]!.truth.altGnssM!) / 20;
  const check = (label: string, from: number, to: number, expected: number, tol: number) => {
    const errs: number[] = [];
    for (let i = from; i < to; i++) {
      const vs = out.get(samples[i]!.truth.t)!.verticalSpeedMps;
      assert.notEqual(vs, null, `${label} at ${i}`);
      errs.push(vs! - truthVs(i));
    }
    const mean = errs.reduce((s, e) => s + e, 0) / errs.length;
    assert.ok(Math.abs(mean) < tol / 2 && rms(errs) < tol, `${label}: mean ${mean.toFixed(2)}, rms ${rms(errs).toFixed(2)} (expected ${expected})`);
  };
  const climbEnd = Math.floor(11_000 / DEFAULT_PROFILE.climbRateMps);
  const descentStart = samples.length - Math.floor(11_000 / DEFAULT_PROFILE.descentRateMps);
  check('climb', 120, climbEnd - 60, 11, 1.5);
  check('cruise', climbEnd + 120, descentStart - 60, 0, 1);
  check('descent', descentStart + 120, samples.length - 30, -9, 1.5);
  // Smoothed altitude beats the raw one.
  const settled = samples.slice(60);
  const rawAlt = rms(settled.map((s) => s.fix.altGnssM! - s.truth.altGnssM!));
  const altErr = rms(settled.map((s) => out.get(s.truth.t)!.altGnssM! - s.truth.altGnssM!));
  assert.ok(altErr < rawAlt * 0.7, `raw ${rawAlt.toFixed(1)} m, filtered ${altErr.toFixed(1)} m`);
});

test('a falling cabin pressure only makes the vertical filter quicker, never moves it on its own', () => {
  // Level, then a 10 m/s climb starting at t = 120 s; the cabin climbs at 2 m/s from t = 100 s.
  const fixes = (withCabin: boolean): TrackPoint[] => {
    const r = rng(9);
    return Array.from({ length: 240 }, (_, i) => {
      const t = START + i * 1000;
      const alt = 3000 + Math.max(0, i - 120) * 10;
      const cabinAlt = 500 + Math.max(0, i - 100) * 2;
      return {
        t,
        lat: 48 + i * 0.002,
        lon: 2,
        altGnssM: alt + r.gauss() * 8,
        groundSpeedMps: 222,
        trackDeg: 0,
        verticalSpeedMps: null,
        pressureHpa: withCabin ? pressureAtAltitudeHpa(cabinAlt) : null,
        horizontalAccuracyM: 10,
        source: 'gnss',
        phase: 'unknown',
      };
    });
  };
  const plain = filterFixes(initialFilter(), fixes(false)).accepted;
  const hinted = filterFixes(initialFilter(), fixes(true)).accepted;
  // Before the cabin moves, the barometer changes nothing.
  for (let i = 0; i < 100; i++) assert.equal(hinted[i]!.altGnssM, plain[i]!.altGnssM);
  // After the climb starts, the hinted filter reaches 7 m/s sooner.
  const reach = (pts: TrackPoint[]) => pts.findIndex((p, i) => i > 120 && (p.verticalSpeedMps ?? 0) > 7);
  assert.ok(reach(hinted) > 120 && reach(hinted) < reach(plain), `${reach(hinted)} vs ${reach(plain)}`);
});

test('state survives a JSON round-trip and batching does not change the result', () => {
  const fixes = noisyFlight(CDG, FCO, 500, 1500, { outliers: 0.02, seed: 10 }).map((s) => s.fix);
  const whole = filterFixes(initialFilter(), fixes);
  let state: FilterState = initialFilter();
  const parts: TrackPoint[] = [];
  let rejected = 0;
  for (let i = 0; i < fixes.length; i += 37) {
    const r = filterFixes(JSON.parse(JSON.stringify(state)) as FilterState, fixes.slice(i, i + 37));
    state = r.state;
    parts.push(...r.accepted);
    rejected += r.rejected;
  }
  assert.equal(JSON.stringify(parts), JSON.stringify(whole.accepted));
  assert.equal(rejected, whole.rejected);
  // Determinism.
  assert.equal(JSON.stringify(filterFixes(initialFilter(), fixes)), JSON.stringify(whole));
});

test('filterStateAfter resumes from stored points without rejecting the next fixes', () => {
  const fixes = noisyFlight(CDG, FCO, 1000, 1600, { seed: 11 }).map((s) => s.fix);
  const first = filterFixes(initialFilter(), fixes.slice(0, 400));
  const resumed = filterStateAfter(first.accepted);
  assert.ok(resumed.horizontal && resumed.vertical);
  const next = filterFixes(resumed, fixes.slice(400));
  assert.equal(next.rejected, 0);
  assert.equal(next.accepted.length, fixes.length - 400);
  // Points from other sources (simulated, estimated) are not replayed.
  assert.equal(filterStateAfter(first.accepted.map((p) => ({ ...p, source: 'simulated' as const }))).horizontal, null);
});

test('bad coordinates, out of order fixes and coarse seeds are rejected', () => {
  const [a, b] = noisyFlight(CDG, FCO, 1000, 1001).map((s) => s.fix);
  const r = filterFixes(initialFilter(), [{ ...a!, horizontalAccuracyM: 1500 }, { ...a!, lat: 95 }, a!, { ...a!, t: a!.t - 1 }, b!]);
  assert.equal(r.accepted.length, 2);
  assert.equal(r.rejected, 3);
  assert.ok(KALMAN.reinitAfter >= 2);
});

test('a fix stamped in the future does not freeze the filter until the clock catches up', () => {
  const fixes = noisyFlight(CDG, FCO, 1000, 1300, { seed: 12 }).map((s) => s.fix);
  const future = { ...fixes[100]!, t: fixes[100]!.t + 3_600_000 };
  const before = filterFixes(initialFilter(), [...fixes.slice(0, 101), future]);
  // The bogus fix is far past the gap, plausible at that "speed": it re-seeds the filter.
  assert.equal(before.state.last?.t, future.t);
  // Split across batches too: the stale run is part of the persisted state.
  const mid = filterFixes(JSON.parse(JSON.stringify(before.state)) as FilterState, fixes.slice(101, 102));
  assert.equal(mid.accepted.length, 0);
  assert.equal(mid.state.stale?.length, 1);
  const after = filterFixes(mid.state, fixes.slice(102));
  // The real fixes that proved the clock wrong are replayed, and tracking goes on with them.
  assert.equal(after.accepted.length, fixes.length - 101);
  assert.equal(after.accepted[0]!.t, fixes[101]!.t);
  assert.equal(after.state.last?.t, fixes[fixes.length - 1]!.t);
  assert.deepEqual(after.state.stale, []);
});

test('fixes only slightly late are plain out of order fixes, not a reason to reset', () => {
  const fixes = noisyFlight(CDG, FCO, 1000, 1100, { seed: 13 }).map((s) => s.fix);
  const first = filterFixes(initialFilter(), fixes.slice(0, 80));
  const replayed = filterFixes(first.state, [...fixes.slice(70, 80), ...fixes.slice(80)]);
  assert.equal(replayed.rejected, 10);
  assert.equal(replayed.accepted.length, fixes.length - 80);
  assert.equal(replayed.accepted[0]!.t, fixes[80]!.t);
});
