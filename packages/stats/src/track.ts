/**
 * Classic statistics of one recorded track, and totals over several (J5). Pure functions of the
 * stored TrackPoints; distances follow the recorded positions, not the planned route.
 */
import { distanceM, type TrackPoint } from '@planar/shared';
import { timeDilationSeconds } from './fun.ts';

/** Above this ground speed the aircraft is considered airborne (rotation ≈ 70–90 m/s). */
export const AIRBORNE_SPEED_MPS = 50;
/** Gaps longer than this (signal lost, app killed) are not counted as flown distance. */
export const MAX_GAP_S = 15 * 60;
/** Both fixes slower than this: standing still, the movement between them is GNSS jitter. */
export const STILL_SPEED_MPS = 1;

export interface TrackSummary {
  points: number;
  startedAt: number | null;
  endedAt: number | null;
  durationS: number;
  airborneS: number;
  distanceM: number;
  maxAltitudeM: number | null;
  maxGroundSpeedMps: number | null;
  /** Mean ground speed while airborne. */
  meanAirborneSpeedMps: number | null;
  /** Mean GNSS altitude while airborne. */
  meanAirborneAltitudeM: number | null;
  /** Net proper-time difference vs. staying on the ground (s, positive = aged more). */
  timeDilationS: number;
}

/** `maxGapS`: Infinity for a path known to be one whole flight, whose gaps (over an ocean) were flown too. */
export function summarizeTrack(points: readonly TrackPoint[], { maxGapS = MAX_GAP_S }: { maxGapS?: number } = {}): TrackSummary {
  let distance = 0;
  let airborneS = 0;
  let maxAlt: number | null = null;
  let maxSpeed: number | null = null;
  let speedTime = 0;
  let altTime = 0;
  let altWeight = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (p.altGnssM !== null) maxAlt = maxAlt === null ? p.altGnssM : Math.max(maxAlt, p.altGnssM);
    if (p.groundSpeedMps !== null) maxSpeed = maxSpeed === null ? p.groundSpeedMps : Math.max(maxSpeed, p.groundSpeedMps);
    if (i === 0) continue;
    const prev = points[i - 1]!;
    const dt = (p.t - prev.t) / 1000;
    if (dt <= 0 || dt > maxGapS) continue;
    const d = distanceM(prev, p);
    const still = (p.groundSpeedMps ?? Infinity) < STILL_SPEED_MPS && (prev.groundSpeedMps ?? Infinity) < STILL_SPEED_MPS;
    // A segment shorter than the fixes' own uncertainty is noise too (walking at the gate).
    const noise = d < Math.max(p.horizontalAccuracyM ?? 0, prev.horizontalAccuracyM ?? 0) && (p.groundSpeedMps ?? Infinity) < STILL_SPEED_MPS * 3;
    if (!still && !noise) distance += d;
    const v = p.groundSpeedMps ?? d / dt;
    if (v >= AIRBORNE_SPEED_MPS) {
      airborneS += dt;
      speedTime += v * dt;
      if (p.altGnssM !== null) {
        altTime += p.altGnssM * dt;
        altWeight += dt;
      }
    }
  }
  const first = points[0];
  const last = points[points.length - 1];
  const meanSpeed = airborneS > 0 ? speedTime / airborneS : null;
  const meanAlt = altWeight > 0 ? altTime / altWeight : null;
  return {
    points: points.length,
    startedAt: first?.t ?? null,
    endedAt: last?.t ?? null,
    durationS: first && last ? (last.t - first.t) / 1000 : 0,
    airborneS,
    distanceM: distance,
    maxAltitudeM: maxAlt,
    maxGroundSpeedMps: maxSpeed,
    meanAirborneSpeedMps: meanSpeed,
    meanAirborneAltitudeM: meanAlt,
    timeDilationS:
      meanSpeed !== null && meanAlt !== null
        ? timeDilationSeconds({ durationS: airborneS, groundSpeedMps: meanSpeed, altitudeM: meanAlt }).totalS
        : 0,
  };
}

export interface LogbookTotals {
  flights: number;
  distanceM: number;
  airborneS: number;
  timeDilationS: number;
  maxAltitudeM: number | null;
}

export function totals(summaries: readonly TrackSummary[]): LogbookTotals {
  return summaries.reduce<LogbookTotals>(
    (acc, s) => ({
      flights: acc.flights + 1,
      distanceM: acc.distanceM + s.distanceM,
      airborneS: acc.airborneS + s.airborneS,
      timeDilationS: acc.timeDilationS + s.timeDilationS,
      maxAltitudeM: s.maxAltitudeM === null ? acc.maxAltitudeM : Math.max(acc.maxAltitudeM ?? -Infinity, s.maxAltitudeM),
    }),
    { flights: 0, distanceM: 0, airborneS: 0, timeDilationS: 0, maxAltitudeM: null },
  );
}
