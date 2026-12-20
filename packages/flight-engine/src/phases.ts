/**
 * Flight phase detection (J2) from the accepted fixes: ground speed, GNSS (or pressure) altitude
 * and a vertical speed estimated over a sliding window. A small state machine with hysteresis,
 * whose state is a plain object so it can be carried across location batches and app restarts.
 */
import type { FlightPhase, TrackPoint } from '@planar/shared';

export const PHASE = {
  /** Below this ground speed the aircraft is stopped. */
  stoppedMps: 3,
  /** Stopped for this long → parked. */
  parkedAfterS: 120,
  /** Ground roll above this speed → takeoff (or landing roll). */
  rollMps: 40,
  /** Considered airborne above this speed with a positive climb or height. */
  airborneMps: 60,
  /** |vertical speed| above this → climb or descent. */
  verticalMps: 2.5,
  /** Height above the departure from which a level flight is cruise. */
  cruiseMinHeightM: 4_000,
  /** Height above the arrival region below which a descent is an approach. */
  approachHeightM: 2_500,
  /** Height above the ground reference that proves the aircraft left the ground. */
  liftoffHeightM: 60,
  /** Window used to estimate the vertical speed. */
  vsWindowS: 30,
} as const;

interface Sample {
  t: number;
  alt: number;
}

export interface PhaseState {
  phase: FlightPhase;
  /** Since when the current phase holds (ms). */
  since: number;
  /** Since when the aircraft has been stopped (ms), or null. */
  stoppedSince: number | null;
  /** Altitude of the ground where the track started (m), when known. */
  groundAltM: number | null;
  airborne: boolean;
  samples: Sample[];
}

export const initialPhaseState = (): PhaseState => ({
  phase: 'unknown',
  since: 0,
  stoppedSince: null,
  groundAltM: null,
  airborne: false,
  samples: [],
});

const altitudeOf = (p: TrackPoint) => p.altGnssM;

/** Least-squares slope of altitude over time (m/s), or null with too little data. */
function verticalSpeed(samples: readonly Sample[]): number | null {
  if (samples.length < 3) return null;
  const span = (samples[samples.length - 1]!.t - samples[0]!.t) / 1000;
  if (span < 5) return null;
  const t0 = samples[0]!.t;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (const s of samples) {
    const x = (s.t - t0) / 1000;
    sx += x;
    sy += s.alt;
    sxx += x * x;
    sxy += x * s.alt;
  }
  const n = samples.length;
  const den = n * sxx - sx * sx;
  return den === 0 ? null : (n * sxy - sx * sy) / den;
}

export interface PhaseStep {
  state: PhaseState;
  phase: FlightPhase;
  verticalSpeedMps: number | null;
}

/** Advance the detector by one accepted fix. */
export function stepPhase(prev: PhaseState, p: TrackPoint): PhaseStep {
  const alt = altitudeOf(p);
  const samples = alt === null ? prev.samples : [...prev.samples, { t: p.t, alt }].filter((s) => p.t - s.t <= PHASE.vsWindowS * 1000);
  const vs = verticalSpeed(samples);
  const v = p.groundSpeedMps ?? 0;
  const stoppedSince = v < PHASE.stoppedMps ? (prev.stoppedSince ?? p.t) : null;
  let groundAltM = prev.groundAltM;
  if (!prev.airborne && alt !== null && v < PHASE.rollMps) groundAltM = alt;
  const height = alt !== null && groundAltM !== null ? alt - groundAltM : null;

  let airborne = prev.airborne;
  if (!airborne && v >= PHASE.airborneMps && ((vs !== null && vs > PHASE.verticalMps) || (height !== null && height > PHASE.liftoffHeightM))) {
    airborne = true;
  } else if (airborne && v < PHASE.rollMps && (height === null || height < PHASE.liftoffHeightM * 2)) {
    airborne = false;
  }

  let phase: FlightPhase;
  if (!airborne) {
    if (stoppedSince !== null && p.t - stoppedSince >= PHASE.parkedAfterS * 1000) phase = 'parked';
    else if (v >= PHASE.rollMps) phase = prev.phase === 'approach' || prev.phase === 'landing' || prev.phase === 'descent' ? 'landing' : 'takeoff';
    else if (prev.phase === 'landing' && v >= PHASE.stoppedMps * 5) phase = 'landing';
    else phase = 'taxi';
  } else if (vs !== null && vs > PHASE.verticalMps) {
    phase = prev.phase === 'takeoff' && height !== null && height < PHASE.liftoffHeightM * 5 ? 'takeoff' : 'climb';
  } else if (vs !== null && vs < -PHASE.verticalMps) {
    phase = height !== null && height < PHASE.approachHeightM ? 'approach' : 'descent';
  } else if (height !== null && height >= PHASE.cruiseMinHeightM) {
    phase = 'cruise';
  } else {
    // Level at low altitude, or no vertical information: keep the airborne phase we had.
    phase = prev.airborne && prev.phase !== 'unknown' ? prev.phase : 'climb';
  }

  const state: PhaseState = {
    phase,
    since: phase === prev.phase ? prev.since : p.t,
    stoppedSince,
    groundAltM,
    airborne,
    samples,
  };
  return { state, phase, verticalSpeedMps: vs };
}

/** Annotate a batch of fixes with their phase and vertical speed. */
export function annotatePhases(state: PhaseState, points: readonly TrackPoint[]): { state: PhaseState; points: TrackPoint[] } {
  let s = state;
  const out = points.map((p) => {
    const step = stepPhase(s, p);
    s = step.state;
    return { ...p, phase: step.phase, verticalSpeedMps: p.verticalSpeedMps ?? step.verticalSpeedMps };
  });
  return { state: s, points: out };
}
