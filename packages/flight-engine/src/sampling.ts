/**
 * Adaptive GNSS sampling (J2): 1 Hz while the flight changes (ground roll, climb, descent,
 * approach), fewer fixes in long stable cruise and none while parked. Faster sampling is chosen
 * at once; slower sampling only once the calm has lasted, so a short level-off does not flip it.
 */
import type { TrackPoint } from '@planar/shared';
import { PHASE } from './phases.ts';

export type SamplingProfile = 'dynamic' | 'cruise' | 'parked';

export interface SamplingSettings {
  /** 'navigation' = best the device can do (iOS BestForNavigation), 'best' = a notch below. */
  accuracy: 'navigation' | 'best';
  /** Minimum move between fixes (m), 0 = every fix. iOS honours this, not the time interval. */
  distanceIntervalM: number;
  /** Minimum time between fixes (ms, Android). */
  timeIntervalMs: number;
}

export const SAMPLING: Record<SamplingProfile, SamplingSettings> = {
  dynamic: { accuracy: 'navigation', distanceIntervalM: 0, timeIntervalMs: 1_000 },
  // About one fix every 4 s at airliner cruise speed: plenty for the map, ETA and route checks,
  // while the Kalman filter and dead reckoning cover the gaps.
  cruise: { accuracy: 'best', distanceIntervalM: 1_000, timeIntervalMs: 4_000 },
  // A parked aircraft does not move: wake up again as soon as it does.
  parked: { accuracy: 'best', distanceIntervalM: 10, timeIntervalMs: 10_000 },
};

/** Calm needed before sampling slows down (ms). */
export const SLOWDOWN_AFTER_MS = 120_000;

export interface SamplingState {
  /** Profile currently asked of the OS. */
  profile: SamplingProfile;
  /** Profile the latest fixes call for, and since when (fix time, ms). */
  candidate: SamplingProfile;
  candidateSince: number | null;
}

export const initialSamplingState = (): SamplingState => ({ profile: 'dynamic', candidate: 'dynamic', candidateSince: null });

/** The profile one fix calls for, on its own. */
export function profileFor(p: Pick<TrackPoint, 'phase' | 'verticalSpeedMps'>): SamplingProfile {
  if (p.phase === 'parked') return 'parked';
  const level = p.verticalSpeedMps === null || Math.abs(p.verticalSpeedMps) < PHASE.verticalMps;
  if (p.phase === 'cruise' && level) return 'cruise';
  return 'dynamic';
}

/** Feed the accepted, phase-annotated fixes of a batch; returns the new state. */
export function stepSampling(state: SamplingState, points: readonly Pick<TrackPoint, 't' | 'phase' | 'verticalSpeedMps'>[]): SamplingState {
  let s = state;
  for (const p of points) {
    const wanted = profileFor(p);
    if (wanted === 'dynamic') {
      // Something is happening: back to full rate at once.
      s = { profile: 'dynamic', candidate: 'dynamic', candidateSince: null };
      continue;
    }
    const since = s.candidate === wanted && s.candidateSince !== null ? s.candidateSince : p.t;
    const profile = s.profile !== wanted && p.t - since >= SLOWDOWN_AFTER_MS ? wanted : s.profile;
    s = { profile, candidate: wanted, candidateSince: since };
  }
  return s;
}
