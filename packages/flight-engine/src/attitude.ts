/**
 * Attitude for the in-flight PFD, derived from the GNSS trajectory: the phone does not know how
 * the aircraft is oriented (it may lie anywhere in the cabin), but the path tells a lot.
 * - Pitch ≈ flight-path angle, atan(vertical speed / ground speed). The real pitch adds the angle
 *   of attack (a few degrees), which nothing on board the phone can measure.
 * - Bank ≈ the coordinated-turn bank, atan(V·ω / g), from the rate of change of the track.
 */
import type { TrackPoint } from '@planar/shared';

const G = 9.80665;
const DEG = Math.PI / 180;

export const ATTITUDE = {
  /** Track change is measured over at least this span (s) … */
  minSpanS: 2,
  /** … using the fixes of this last window (s). */
  windowS: 12,
  /** Below this ground speed there is no meaningful turn or climb (on the ground). */
  minSpeedMps: 30,
  maxPitchDeg: 25,
  maxBankDeg: 45,
} as const;

export interface Attitude {
  pitchDeg: number;
  /** Positive = right wing down. */
  bankDeg: number;
  /** Turn rate (deg/s), positive = turning right. */
  turnRateDegS: number;
}

const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
/** Signed smallest difference b − a between two headings, in (−180, 180]. */
const headingDelta = (a: number, b: number) => {
  const d = (((b - a) % 360) + 540) % 360 - 180;
  return d === -180 ? 180 : d;
};

/** Attitude at the newest of `points` (time-ordered); level when it cannot be told. */
export function estimateAttitude(points: readonly Pick<TrackPoint, 't' | 'trackDeg' | 'groundSpeedMps' | 'verticalSpeedMps'>[]): Attitude {
  const level: Attitude = { pitchDeg: 0, bankDeg: 0, turnRateDegS: 0 };
  const last = points[points.length - 1];
  if (!last || last.groundSpeedMps === null || last.groundSpeedMps < ATTITUDE.minSpeedMps) return level;
  const gs = last.groundSpeedMps;
  const pitchDeg = last.verticalSpeedMps === null ? 0 : clamp(Math.atan2(last.verticalSpeedMps, gs) / DEG, ATTITUDE.maxPitchDeg);

  // Oldest fix of the window with a track: the turn rate is the mean over that span.
  let first: (typeof points)[number] | undefined;
  for (let i = points.length - 2; i >= 0; i--) {
    const p = points[i]!;
    if (last.t - p.t > ATTITUDE.windowS * 1000) break;
    if (p.trackDeg !== null) first = p;
  }
  if (!first || last.trackDeg === null || (last.t - first.t) / 1000 < ATTITUDE.minSpanS) return { ...level, pitchDeg };
  const turnRateDegS = headingDelta(first.trackDeg!, last.trackDeg) / ((last.t - first.t) / 1000);
  const bankDeg = clamp(Math.atan((gs * turnRateDegS * DEG) / G) / DEG, ATTITUDE.maxBankDeg);
  return { pitchDeg, bankDeg, turnRateDegS };
}
