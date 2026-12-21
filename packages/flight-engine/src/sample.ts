import { distanceM, type TrackPoint } from '@planar/shared';

/** Structural subset of an expo-location `LocationObject`, so this package stays platform-free. */
export interface RawLocation {
  timestamp: number;
  /** Optional cabin pressure paired with this fix by a raw-recording replay. */
  pressureHpa?: number | null;
  coords: {
    latitude: number;
    longitude: number;
    altitude: number | null;
    mslAltitude?: number | null;
    accuracy: number | null;
    /** iOS: verticalAccuracy (< 0 = invalid). Android: verticalAccuracyMeters (0 = unknown). */
    altitudeAccuracy?: number | null;
    speed: number | null;
    heading: number | null;
  };
}

/** Faster than any airliner, even with a jet stream: anything above is a glitch. */
export const MAX_PLAUSIBLE_SPEED_MPS = 400;

/** iOS reports -1 for invalid speed, course and accuracy; treat any negative as missing. */
const valid = (v: number | null | undefined): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;

/** Below this ground speed the course over ground is noise (and Android reports 0 when unknown). */
export const MIN_SPEED_FOR_TRACK_MPS = 1;

/**
 * Normalise one OS fix into a TrackPoint (no fusion yet: source = gnss).
 *
 * The altitude is kept only when the OS gives it a positive vertical accuracy: iOS flags an
 * invalid altitude with a negative accuracy, and expo-location on Android passes `altitude = 0`
 * with `verticalAccuracyMeters = 0` when the fix has no altitude.
 */
export function toTrackPoint(raw: RawLocation, pressureHpa: number | null = null): TrackPoint {
  const { coords } = raw;
  const altitudeOk =
    typeof coords.altitude === 'number' &&
    Number.isFinite(coords.altitude) &&
    typeof coords.altitudeAccuracy === 'number' &&
    coords.altitudeAccuracy > 0;
  const speed = valid(coords.speed);
  const heading = valid(coords.heading);
  return {
    t: raw.timestamp,
    lat: coords.latitude,
    lon: coords.longitude,
    altGnssM: altitudeOk ? coords.altitude : null,
    altMslM:
      typeof coords.mslAltitude === 'number' &&
      Number.isFinite(coords.mslAltitude) &&
      typeof coords.altitudeAccuracy === 'number' &&
      coords.altitudeAccuracy > 0
        ? coords.mslAltitude
        : null,
    groundSpeedMps: speed,
    trackDeg: speed !== null && speed >= MIN_SPEED_FOR_TRACK_MPS ? heading : null,
    verticalSpeedMps: null,
    pressureHpa,
    horizontalAccuracyM: valid(coords.accuracy),
    source: 'gnss',
    phase: 'unknown',
  };
}

export type RejectReason = 'out_of_order' | 'bad_coordinates' | 'implausible_speed';

/**
 * Basic outlier gate between consecutive accepted fixes. The full Kalman gating comes in J2;
 * this only drops fixes that are impossible for an airliner.
 */
export function rejectFix(prev: TrackPoint | null, next: TrackPoint): RejectReason | null {
  if (
    !Number.isFinite(next.lat) ||
    !Number.isFinite(next.lon) ||
    Math.abs(next.lat) > 90 ||
    Math.abs(next.lon) > 180
  ) {
    return 'bad_coordinates';
  }
  if (!prev) return null;
  const dt = (next.t - prev.t) / 1000;
  if (dt <= 0) return 'out_of_order';
  const slack = (prev.horizontalAccuracyM ?? 0) + (next.horizontalAccuracyM ?? 0);
  const implied = Math.max(0, distanceM(prev, next) - slack) / dt;
  return implied > MAX_PLAUSIBLE_SPEED_MPS ? 'implausible_speed' : null;
}

/** Fixes coarser than this cannot seed the gate (typically Wi-Fi/cell positions at the gate). */
export const MAX_SEED_ACCURACY_M = 200;
/** Consecutive mutually-consistent rejected fixes that prove the reference was the outlier. */
export const RESEED_AFTER = 3;

export interface GateState {
  /** Last accepted fix: new fixes are checked against it. */
  ref: TrackPoint | null;
  /** Rejected fixes that agree with each other; enough of them replace the reference. */
  pending: TrackPoint[];
}

export const initialGate = (ref: TrackPoint | null = null): GateState => ({ ref, pending: [] });

export interface GateResult {
  state: GateState;
  accepted: TrackPoint[];
  /** Fixes definitively dropped (fixes still held in `state.pending` are not counted yet). */
  rejected: number;
}

/**
 * Plausibility gate over a batch of fixes (sorted by time). Unlike a plain comparison with the
 * last accepted fix, it recovers from a bad reference: if {@link RESEED_AFTER} consecutive
 * rejected fixes are consistent with each other, they are accepted and become the reference.
 */
export function gateFixes(state: GateState, fixes: readonly TrackPoint[]): GateResult {
  let { ref } = state;
  let pending = [...state.pending];
  const accepted: TrackPoint[] = [];
  let rejected = 0;

  for (const fix of fixes) {
    const reason = rejectFix(ref, fix);
    if (reason === 'bad_coordinates' || reason === 'out_of_order') {
      rejected++;
      continue;
    }
    if (!ref) {
      if (fix.horizontalAccuracyM !== null && fix.horizontalAccuracyM > MAX_SEED_ACCURACY_M) {
        rejected++;
        continue;
      }
      ref = fix;
      accepted.push(fix);
      continue;
    }
    if (reason === null) {
      ref = fix;
      rejected += pending.length;
      pending = [];
      accepted.push(fix);
      continue;
    }
    // Implausible against the reference: is it consistent with the previous held fixes?
    const lastPending = pending[pending.length - 1];
    if (lastPending && rejectFix(lastPending, fix) === null) {
      pending.push(fix);
    } else {
      rejected += pending.length; // the held chain was itself noise
      pending = [fix];
    }
    if (pending.length >= RESEED_AFTER) {
      // The reference was the outlier: the held chain is the real trajectory.
      accepted.push(...pending);
      ref = pending[pending.length - 1]!;
      pending = [];
    }
  }
  return { state: { ref, pending }, accepted, rejected };
}
