/**
 * Position engine (J2): Kalman filtering of the phone's GNSS fixes.
 *
 * - Horizontal: constant-velocity filter (E, N, vE, vN) in a local tangent plane. The plane is a
 *   gnomonic projection (great circles are straight lines, so an airliner flying a great circle
 *   at constant speed is exactly the model), built from 3D unit vectors: no longitude arithmetic,
 *   so the antimeridian and the poles need no special case. The plane is re-anchored under the
 *   aircraft before its distortion matters.
 * - Measurements: the GNSS position (noise from the OS accuracy) and, when the OS gives it, the
 *   Doppler velocity (ground speed + course), which is far more precise than differentiating
 *   positions.
 * - Gating: the coarse plausibility check of the fix gate ({@link rejectFix}) plus a χ² test on
 *   the position innovation. Rejected fixes that agree with each other re-initialise the filter
 *   on them (the filter was the outlier), and so does a gap longer than {@link KALMAN.maxGapS}:
 *   the filter can never stay locked on a wrong state.
 * - Vertical: a separate (h, vh) filter smoothing the GNSS altitude, which gives the vertical
 *   speed. The cabin barometer is NOT an altitude sensor (the cabin is pressurised): it only
 *   makes the vertical filter more responsive while the cabin altitude is changing, see
 *   {@link cabinHint}.
 *
 * All state is plain JSON-safe data so tracking can persist it across batches and relaunches.
 */
import { EARTH_RADIUS_M, type LatLon, type TrackPoint } from '@planar/shared';
import { pressureAltitudeM } from './isa.ts';
import { MAX_SEED_ACCURACY_M, MIN_SPEED_FOR_TRACK_MPS, rejectFix } from './sample.ts';

export const KALMAN = {
  /** Horizontal acceleration noise (m/s²): airliner speed changes and rate-one-half turns. */
  accelMps2: 2,
  /** OS accuracies are ~68 % radii; for a 2D Gaussian that radius is ~1.5 σ. */
  accuracyToSigma: 1 / 1.5,
  /** Position σ floor (m): no phone in a cabin is better, whatever it claims. */
  minPosSigmaM: 3,
  /** Position σ when the OS gives no accuracy (m). */
  defaultPosSigmaM: 30,
  /** Doppler speed noise (m/s) and course noise (°). */
  speedSigmaMps: 1,
  trackSigmaDeg: 2,
  /** A speed without a course is used (as "nearly stopped") only below this (m/s). */
  stoppedMaxMps: 5,
  /** Velocity σ of a filter started without a velocity measurement: anything an airliner does. */
  initVelSigmaMps: 150,
  /** χ² gate on the 2D position innovation (2 dof, 99.999 %; keeps rare GNSS noise bursts). */
  gateChi2: 23.03,
  /** χ² gate on the 2D velocity innovation; a failing velocity is ignored, the fix is kept. */
  velocityGateChi2: 13.82,
  /** Consecutive, mutually consistent rejected fixes that re-initialise the filter on them. */
  reinitAfter: 3,
  /** Beyond this without an update the prediction is meaningless: start again from the next fix. */
  maxGapS: 60,
  /**
   * A run of {@link reinitAfter} consistent fixes this far (s) behind the newest accepted time
   * proves that time was a bad clock (a fix stamped in the future). Smaller lags are plain
   * out-of-order fixes; they also heal on their own once real time passes the bad stamp.
   */
  staleResetS: 60,
  /** The plane is moved under the aircraft beyond this distance from its origin (m). */
  reanchorM: 20_000,
  /** Without a Doppler measurement, speed and course are output only when this certain (m/s). */
  maxOutputVelSigmaMps: 3,
} as const;

export const KALMAN_VERTICAL = {
  /** Vertical acceleration noise (m/s²): level-offs, rotation, flare. */
  accelMps2: 1,
  /** Used while the cabin altitude is visibly changing (see {@link cabinHint}). */
  hintedAccelMps2: 2.5,
  /** GNSS altitude is typically ~1.5× worse than the horizontal position. */
  verticalToHorizontal: 1.5,
  minAltSigmaM: 5,
  initVelSigmaMps: 10,
  /** χ² gate on the altitude innovation (1 dof, 99.9 %). */
  gateChi2: 10.83,
  reinitAfter: 3,
  /** Vertical speed is output only when this certain (m/s); otherwise the phase detector estimates it. */
  maxOutputVsSigmaMps: 4,
} as const;

export const KALMAN_CABIN = {
  /** Phone barometers are precise (~0.1 m); the margin covers a reading reused for a whole batch. */
  altSigmaM: 1,
  /** Cabin altitude rates change slowly (pressurisation schedules). */
  accelMps2: 0.1,
  initVelSigmaMps: 1,
  gateChi2: 10.83,
  reinitAfter: 3,
  /** |cabin rate| above this (~150 ft/min) means the pressurisation is following a climb or descent. */
  hintRateMps: 0.75,
  hintMaxSigmaMps: 0.4,
  /** A cabin estimate older than this gives no hint. */
  hintMaxAgeS: 30,
} as const;

/** Horizontal filter: state in the gnomonic plane tangent at `origin`. */
export interface HorizontalState {
  origin: LatLon;
  /** Time of the state (ms). */
  t: number;
  /** [E, N, vE, vN] in metres and m/s. */
  x: number[];
  /** 4×4 covariance, row-major. */
  P: number[];
}

/** One-axis constant-velocity filter: [value, rate] (vertical channel, cabin altitude). */
export interface ChannelState {
  t: number;
  x: number[];
  /** 2×2 covariance, row-major. */
  P: number[];
  /** Consecutive gated-out measurements. */
  misses: number;
}

export interface FilterState {
  horizontal: HorizontalState | null;
  vertical: ChannelState | null;
  /** Cabin pressure altitude: only a hint, never the aircraft altitude. */
  cabin: ChannelState | null;
  /** Last emitted (filtered) point: reference of the coarse plausibility check. */
  last: TrackPoint | null;
  /** Rejected raw fixes that agree with each other; enough of them re-initialise the filter. */
  pending: TrackPoint[];
  /**
   * Consistent fixes far older than the newest accepted time (see {@link KALMAN.staleResetS});
   * enough of them reset the filter on them. Optional: states persisted before it existed lack it.
   */
  stale?: TrackPoint[];
}

export const initialFilter = (): FilterState => ({ horizontal: null, vertical: null, cabin: null, last: null, pending: [], stale: [] });

export interface FilterResult {
  state: FilterState;
  /** Filtered fixes, in time order. */
  accepted: TrackPoint[];
  /** Fixes definitively dropped (fixes still held in `state.pending` are not counted yet). */
  rejected: number;
}

// ---------------------------------------------------------------------------------------------
// Small dense linear algebra on row-major number[] (n ≤ 4: no library needed).

const DEG = Math.PI / 180;

/** Constant-velocity prediction of a [pos(d), vel(d)] state with white acceleration noise. */
function predictCV(x: readonly number[], P: readonly number[], d: number, dt: number, accel: number): { x: number[]; P: number[] } {
  const n = 2 * d;
  const F = identity(n);
  for (let i = 0; i < d; i++) F[i * n + i + d] = dt;
  const nx = x.map((v, i) => (i < d ? v + dt * x[i + d]! : v));
  const q = accel * accel;
  const Q = new Array<number>(n * n).fill(0);
  for (let i = 0; i < d; i++) {
    Q[i * n + i] = (q * dt ** 4) / 4;
    Q[i * n + i + d] = (q * dt ** 3) / 2;
    Q[(i + d) * n + i] = (q * dt ** 3) / 2;
    Q[(i + d) * n + i + d] = q * dt * dt;
  }
  const FP = mul(F, P, n, n, n);
  const FPFt = mul(FP, transpose(F, n, n), n, n, n);
  return { x: nx, P: symmetric(FPFt.map((v, i) => v + Q[i]!), n) };
}

/**
 * Kalman update with a measurement of the state components `idx` (H selects them).
 * Returns the squared Mahalanobis distance of the innovation, to gate before keeping the result.
 */
function update(
  x: readonly number[],
  P: readonly number[],
  n: number,
  idx: readonly number[],
  z: readonly number[],
  R: readonly number[],
): { x: number[]; P: number[]; d2: number } {
  const m = idx.length;
  const y = z.map((v, i) => v - x[idx[i]!]!);
  const S = new Array<number>(m * m);
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) S[i * m + j] = P[idx[i]! * n + idx[j]!]! + R[i * m + j]!;
  const Si = inverse(S, m);
  let d2 = 0;
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) d2 += y[i]! * Si[i * m + j]! * y[j]!;
  // PHt (n×m), K = PHt S⁻¹ (n×m).
  const PHt = new Array<number>(n * m);
  for (let r = 0; r < n; r++) for (let i = 0; i < m; i++) PHt[r * m + i] = P[r * n + idx[i]!]!;
  const K = mul(PHt, Si, n, m, m);
  const nx = x.map((v, r) => {
    let s = v;
    for (let i = 0; i < m; i++) s += K[r * m + i]! * y[i]!;
    return s;
  });
  // P − K (PHt)ᵀ, kept symmetric against rounding.
  const nP = P.map((v, k) => {
    const r = Math.floor(k / n);
    const c = k % n;
    let s = v;
    for (let i = 0; i < m; i++) s -= K[r * m + i]! * PHt[c * m + i]!;
    return s;
  });
  return { x: nx, P: symmetric(nP, n), d2 };
}

function identity(n: number): number[] {
  return Array.from({ length: n * n }, (_, k) => (Math.floor(k / n) === k % n ? 1 : 0));
}

function mul(a: readonly number[], b: readonly number[], n: number, k: number, m: number): number[] {
  const out = new Array<number>(n * m).fill(0);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      let s = 0;
      for (let l = 0; l < k; l++) s += a[i * k + l]! * b[l * m + j]!;
      out[i * m + j] = s;
    }
  return out;
}

function transpose(a: readonly number[], n: number, m: number): number[] {
  const out = new Array<number>(n * m);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) out[j * n + i] = a[i * m + j]!;
  return out;
}

function symmetric(a: number[], n: number): number[] {
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const v = (a[i * n + j]! + a[j * n + i]!) / 2;
      a[i * n + j] = v;
      a[j * n + i] = v;
    }
  return a;
}

/** Inverse of a 1×1 or 2×2 matrix (the only innovation sizes used here). */
function inverse(a: readonly number[], m: number): number[] {
  if (m === 1) return [1 / a[0]!];
  const [p, q, r, s] = [a[0]!, a[1]!, a[2]!, a[3]!];
  const det = p * s - q * r;
  return [s / det, -q / det, -r / det, p / det];
}

// ---------------------------------------------------------------------------------------------
// Tangent plane.

type Vec3 = [number, number, number];

interface Frame {
  /** Unit vector of the point, and its local east and north. */
  u: Vec3;
  e: Vec3;
  n: Vec3;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function frame(p: LatLon): Frame {
  const φ = p.lat * DEG;
  const λ = p.lon * DEG;
  const [sφ, cφ, sλ, cλ] = [Math.sin(φ), Math.cos(φ), Math.sin(λ), Math.cos(λ)];
  return { u: [cφ * cλ, cφ * sλ, sφ], e: [-sλ, cλ, 0], n: [-sφ * cλ, -sφ * sλ, cφ] };
}

/** Gnomonic coordinates (m) of `p` in the plane of `f`, or null on the far hemisphere. */
function toPlane(f: Frame, p: LatLon): [number, number] | null {
  const v = frame(p).u;
  const c = dot(v, f.u);
  if (c <= 1e-6) return null;
  return [(EARTH_RADIUS_M * dot(v, f.e)) / c, (EARTH_RADIUS_M * dot(v, f.n)) / c];
}

function fromPlane(f: Frame, E: number, N: number): LatLon {
  const a = E / EARTH_RADIUS_M;
  const b = N / EARTH_RADIUS_M;
  const v: Vec3 = [f.u[0] + a * f.e[0] + b * f.n[0], f.u[1] + a * f.e[1] + b * f.n[1], f.u[2] + a * f.e[2] + b * f.n[2]];
  const len = Math.hypot(v[0], v[1], v[2]);
  return { lat: Math.asin(v[2] / len) / DEG, lon: Math.atan2(v[1], v[0]) / DEG };
}

/**
 * 2×2 matrix taking (east, north) components in frame `from` to frame `to`: the horizontal
 * vector is rebuilt in 3D and projected on the other frame's axes. Nearly a rotation for frames
 * a few tens of kilometres apart.
 */
function rotation(from: Frame, to: Frame): number[] {
  return [dot(from.e, to.e), dot(from.n, to.e), dot(from.e, to.n), dot(from.n, to.n)];
}

const apply2 = (M: readonly number[], v: readonly [number, number]): [number, number] => [
  M[0]! * v[0] + M[1]! * v[1],
  M[2]! * v[0] + M[3]! * v[1],
];

/** M R Mᵀ for 2×2 matrices. */
const congruence2 = (M: readonly number[], R: readonly number[]): number[] => mul(mul(M, R, 2, 2, 2), transpose(M, 2, 2), 2, 2, 2);

// ---------------------------------------------------------------------------------------------
// Measurements.

function posSigma(p: TrackPoint): number {
  const acc = p.horizontalAccuracyM;
  return acc === null ? KALMAN.defaultPosSigmaM : Math.max(KALMAN.minPosSigmaM, acc * KALMAN.accuracyToSigma);
}

/** Doppler velocity at the fix, in its own local (east, north) frame, with its covariance. */
function velocityAt(p: TrackPoint): { z: [number, number]; R: number[] } | null {
  const v = p.groundSpeedMps;
  if (v === null) return null;
  if (p.trackDeg === null) {
    // A speed without a course says "nearly stopped", which is still worth a lot on the ground.
    if (v >= KALMAN.stoppedMaxMps) return null;
    const s2 = v * v + KALMAN.speedSigmaMps ** 2;
    return { z: [0, 0], R: [s2, 0, 0, s2] };
  }
  const tr = p.trackDeg * DEG;
  const ue = Math.sin(tr);
  const un = Math.cos(tr);
  // Along-track error from the speed, cross-track error from the course.
  const sa2 = KALMAN.speedSigmaMps ** 2;
  const sc2 = Math.max(KALMAN.speedSigmaMps, v * KALMAN.trackSigmaDeg * DEG) ** 2;
  return {
    z: [v * ue, v * un],
    R: [sa2 * ue * ue + sc2 * un * un, (sa2 - sc2) * ue * un, (sa2 - sc2) * ue * un, sa2 * un * un + sc2 * ue * ue],
  };
}

// ---------------------------------------------------------------------------------------------
// Horizontal filter.

function seedHorizontal(p: TrackPoint): HorizontalState {
  const s2 = posSigma(p) ** 2;
  const vel = velocityAt(p);
  const v0 = KALMAN.initVelSigmaMps ** 2;
  const Rv = vel?.R ?? [v0, 0, 0, v0];
  return {
    origin: { lat: p.lat, lon: p.lon },
    t: p.t,
    x: [0, 0, vel?.z[0] ?? 0, vel?.z[1] ?? 0],
    P: [s2, 0, 0, 0, 0, s2, 0, 0, 0, 0, Rv[0]!, Rv[1]!, 0, 0, Rv[2]!, Rv[3]!],
  };
}

/** Move the plane's origin under the current estimate (keeps the projection distortion negligible). */
function reanchor(h: HorizontalState): HorizontalState {
  if (Math.hypot(h.x[0]!, h.x[1]!) < KALMAN.reanchorM) return h;
  const f0 = frame(h.origin);
  const origin = fromPlane(f0, h.x[0]!, h.x[1]!);
  const M = rotation(f0, frame(origin));
  const v = apply2(M, [h.x[2]!, h.x[3]!]);
  // Both position and velocity blocks turn with the axes: T = diag(M, M).
  const T = new Array<number>(16).fill(0);
  for (const off of [0, 2]) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) T[(off + i) * 4 + off + j] = M[i * 2 + j]!;
  const P = symmetric(mul(mul(T, h.P, 4, 4, 4), transpose(T, 4, 4), 4, 4, 4), 4);
  return { origin, t: h.t, x: [0, 0, v[0], v[1]], P };
}

/** Prediction to the fix, position update and χ² distance; null when the fix is not representable. */
function positionUpdate(h: HorizontalState, p: TrackPoint): { h: HorizontalState; d2: number } | null {
  const dt = (p.t - h.t) / 1000;
  const pred = predictCV(h.x, h.P, 2, dt, KALMAN.accelMps2);
  const z = toPlane(frame(h.origin), p);
  if (!z) return null;
  const s2 = posSigma(p) ** 2;
  const u = update(pred.x, pred.P, 4, [0, 1], z, [s2, 0, 0, s2]);
  return { h: { origin: h.origin, t: p.t, x: u.x, P: u.P }, d2: u.d2 };
}

function velocityUpdate(h: HorizontalState, p: TrackPoint): HorizontalState {
  const vel = velocityAt(p);
  if (!vel) return h;
  // The measured velocity is in the fix's own east/north: turn it into the plane's axes.
  const M = rotation(frame(p), frame(h.origin));
  const u = update(h.x, h.P, 4, [2, 3], apply2(M, vel.z), congruence2(M, vel.R));
  return u.d2 <= KALMAN.velocityGateChi2 ? { ...h, x: u.x, P: u.P } : h;
}

// ---------------------------------------------------------------------------------------------
// Vertical channels.

function seedChannel(t: number, value: number, sigma: number, velSigma: number): ChannelState {
  return { t, x: [value, 0], P: [sigma * sigma, 0, 0, velSigma * velSigma], misses: 0 };
}

interface ChannelConfig {
  initVelSigmaMps: number;
  gateChi2: number;
  reinitAfter: number;
}

/** Predict + gated update of a one-axis channel; re-seeds after a long gap or repeated misses. */
function stepChannel(c: ChannelState | null, t: number, z: number, sigma: number, accel: number, cfg: ChannelConfig): ChannelState {
  const dt = (t - (c?.t ?? t)) / 1000;
  if (!c || dt <= 0 || dt > KALMAN.maxGapS) return seedChannel(t, z, sigma, cfg.initVelSigmaMps);
  const pred = predictCV(c.x, c.P, 1, dt, accel);
  const u = update(pred.x, pred.P, 2, [0], [z], [sigma * sigma]);
  if (u.d2 <= cfg.gateChi2) return { t, x: u.x, P: u.P, misses: 0 };
  // Gated out: keep the prediction; repeated misses mean the filter, not the sensor, is wrong.
  if (c.misses + 1 >= cfg.reinitAfter) return seedChannel(t, z, sigma, cfg.initVelSigmaMps);
  return { t, x: pred.x, P: pred.P, misses: c.misses + 1 };
}

/**
 * The cabin barometer measures the CABIN pressure. The pressurisation controller keeps it far
 * below the aircraft's altitude, but schedules it with the climb and descent: the cabin altitude
 * rises while the aircraft climbs and falls while it descends, at a few hundred ft/min whatever
 * the aircraft's own rate. So its magnitude says nothing about the aircraft's altitude or
 * vertical speed, but a clearly changing cabin altitude says that a vertical manoeuvre is under
 * way (on the ground the cabin is open to the outside and does not move).
 *
 * The only use made of it, deliberately conservative: while the cabin altitude is changing, the
 * vertical filter assumes larger vertical accelerations, so it follows a climb or descent onset
 * (or a level-off) with less lag. It never moves the altitude estimate itself and never makes the
 * filter stiffer than without a barometer.
 */
export function cabinHint(cabin: ChannelState | null, t: number): boolean {
  if (!cabin || t - cabin.t > KALMAN_CABIN.hintMaxAgeS * 1000) return false;
  return Math.abs(cabin.x[1]!) >= KALMAN_CABIN.hintRateMps && Math.sqrt(cabin.P[3]!) <= KALMAN_CABIN.hintMaxSigmaMps;
}

function stepCabin(cabin: ChannelState | null, p: TrackPoint): ChannelState | null {
  if (p.pressureHpa === null || !(p.pressureHpa > 0)) return cabin;
  return stepChannel(cabin, p.t, pressureAltitudeM(p.pressureHpa), KALMAN_CABIN.altSigmaM, KALMAN_CABIN.accelMps2, KALMAN_CABIN);
}

function stepVertical(vertical: ChannelState | null, cabin: ChannelState | null, p: TrackPoint): ChannelState | null {
  if (p.altGnssM === null) return vertical;
  const sigma = Math.max(KALMAN_VERTICAL.minAltSigmaM, posSigma(p) * KALMAN_VERTICAL.verticalToHorizontal);
  const accel = cabinHint(cabin, p.t) ? KALMAN_VERTICAL.hintedAccelMps2 : KALMAN_VERTICAL.accelMps2;
  return stepChannel(vertical, p.t, p.altGnssM, sigma, accel, KALMAN_VERTICAL);
}

// ---------------------------------------------------------------------------------------------
// Output.

function emit(h: HorizontalState, vertical: ChannelState | null, raw: TrackPoint): TrackPoint {
  const f0 = frame(h.origin);
  const pos = fromPlane(f0, h.x[0]!, h.x[1]!);
  // Speed and course in the local frame of the estimated position (not the plane's origin).
  const [ve, vn] = apply2(rotation(f0, frame(pos)), [h.x[2]!, h.x[3]!]);
  const speed = Math.hypot(ve, vn);
  const velSigma = Math.sqrt((h.P[10]! + h.P[15]!) / 2);
  const speedKnown = velocityAt(raw) !== null || velSigma <= KALMAN.maxOutputVelSigmaMps;
  // Altitude only where the fix had one (never invented), from the filter when it is current.
  const vFresh = vertical !== null && raw.altGnssM !== null && vertical.t === raw.t;
  const vsKnown = vFresh && Math.sqrt(vertical.P[3]!) <= KALMAN_VERTICAL.maxOutputVsSigmaMps;
  return {
    ...raw,
    lat: pos.lat,
    lon: pos.lon,
    groundSpeedMps: speedKnown ? speed : null,
    trackDeg: speedKnown && speed >= MIN_SPEED_FOR_TRACK_MPS ? (Math.atan2(ve, vn) / DEG + 360) % 360 : null,
    altGnssM: vFresh ? vertical.x[0]! : raw.altGnssM,
    verticalSpeedMps: vsKnown ? vertical.x[1]! : raw.verticalSpeedMps,
    // horizontalAccuracyM stays the OS's own figure: the filter's covariance is only as honest
    // as its model, and dead reckoning builds its uncertainty on this value.
  };
}

// ---------------------------------------------------------------------------------------------
// Batch filtering.

/**
 * Filter a batch of fixes (sorted by time). The result's points carry the smoothed position,
 * ground speed, course, altitude and vertical speed; everything else is the raw fix's.
 */
export function filterFixes(state: FilterState, fixes: readonly TrackPoint[]): FilterResult {
  let { horizontal, vertical, cabin, last } = state;
  let pending = [...state.pending];
  let stale = [...(state.stale ?? [])];
  const accepted: TrackPoint[] = [];
  let rejected = 0;

  const take = (h: HorizontalState, p: TrackPoint) => {
    horizontal = reanchor(h);
    cabin = stepCabin(cabin, p);
    vertical = stepVertical(vertical, cabin, p);
    last = emit(horizontal, vertical, p);
    accepted.push(last);
  };

  /** Start the filter again on `p` (it must be good enough to seed). */
  const seed = (p: TrackPoint) => take(seedHorizontal(p), p);

  const hold = (p: TrackPoint) => {
    if (p.horizontalAccuracyM !== null && p.horizontalAccuracyM > MAX_SEED_ACCURACY_M) {
      rejected++; // too coarse to ever re-initialise the filter
      return;
    }
    const lastPending = pending[pending.length - 1];
    if (lastPending && rejectFix(lastPending, p) === null) {
      pending.push(p);
    } else {
      rejected += pending.length; // the held chain was itself noise
      pending = [p];
    }
    if (pending.length >= KALMAN.reinitAfter) {
      // The filter was the outlier: the held chain is the real trajectory.
      const chain = pending;
      pending = [];
      restartOn(chain);
    }
  };

  /** Re-run `chain` (sorted, mutually consistent) as if the filter had started on its first fix. */
  const restartOn = (chain: readonly TrackPoint[]) => {
    const [first, ...rest] = chain;
    seed(first!);
    for (const q of rest) {
      const u = positionUpdate(horizontal!, q);
      take(u ? velocityUpdate(u.h, q) : seedHorizontal(q), q);
    }
  };

  /**
   * A fix far older than the newest accepted time. Usually a late duplicate, but if real fixes
   * keep arriving there, the newest time came from a fix stamped in the future: without this,
   * every real fix would fail the time-order check until the clock caught up with the bad stamp.
   */
  const holdStale = (p: TrackPoint) => {
    if (p.horizontalAccuracyM !== null && p.horizontalAccuracyM > MAX_SEED_ACCURACY_M) {
      rejected++;
      return;
    }
    const lastStale = stale[stale.length - 1];
    if (lastStale && rejectFix(lastStale, p) === null) {
      stale.push(p);
    } else {
      rejected += stale.length;
      stale = [p];
    }
    if (stale.length >= KALMAN.reinitAfter) {
      // The reference time was wrong: drop everything built on it and restart on the chain.
      rejected += pending.length;
      const chain = stale;
      horizontal = null;
      vertical = null;
      cabin = null;
      last = null;
      pending = [];
      stale = [];
      restartOn(chain);
    }
  };

  for (const fix of fixes) {
    const newestT = Math.max(last?.t ?? -Infinity, pending[pending.length - 1]?.t ?? -Infinity);
    if (rejectFix(null, fix) === 'bad_coordinates') {
      rejected++;
      continue;
    }
    if (fix.t <= newestT) {
      if (newestT - fix.t > KALMAN.staleResetS * 1000) holdStale(fix);
      else rejected++;
      continue;
    }
    if (stale.length) {
      // Time order holds again: the stale fixes were only late, not proof of a bad clock.
      rejected += stale.length;
      stale = [];
    }
    const plausible = rejectFix(last, fix) === null;
    if (!horizontal || (fix.t - horizontal.t) / 1000 > KALMAN.maxGapS) {
      // Nothing to predict from: seed, unless the fix is too coarse or impossible after the gap.
      if (fix.horizontalAccuracyM !== null && fix.horizontalAccuracyM > MAX_SEED_ACCURACY_M) {
        rejected++;
      } else if (plausible || !horizontal) {
        rejected += pending.length;
        pending = [];
        seed(fix);
      } else {
        hold(fix);
      }
      continue;
    }
    const u = plausible ? positionUpdate(horizontal, fix) : null;
    if (u && u.d2 <= KALMAN.gateChi2) {
      rejected += pending.length;
      pending = [];
      take(velocityUpdate(u.h, fix), fix);
    } else {
      hold(fix);
    }
  }
  return { state: { horizontal, vertical, cabin, last, pending, stale }, accepted, rejected };
}

/** Restore from the latest stored filtered point without treating correlated outputs as new fixes. */
export function filterStateAfter(points: readonly TrackPoint[]): FilterState {
  const gnss = points.filter((p) => p.source === 'gnss');
  const end = gnss[gnss.length - 1];
  if (!end) return initialFilter();
  const horizontal = seedHorizontal(end);
  let vertical: ChannelState | null = null;
  if (end.altGnssM !== null) {
    vertical = seedChannel(end.t, end.altGnssM, KALMAN_VERTICAL.minAltSigmaM, KALMAN_VERTICAL.initVelSigmaMps);
    if (end.verticalSpeedMps !== null) {
      vertical.x[1] = end.verticalSpeedMps;
      vertical.P[3] = KALMAN_VERTICAL.maxOutputVsSigmaMps ** 2;
    }
  }
  return { horizontal, vertical, cabin: null, last: end, pending: [], stale: [] };
}
