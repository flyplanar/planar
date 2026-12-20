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
  /** Ground roll above this speed → takeoff (or landing roll). No airliner flies this slowly. */
  rollMps: 40,
  /** Considered airborne above this speed with a positive climb or height. */
  airborneMps: 60,
  /** Above this ground speed the aircraft is flying whatever the altitude data says (no ground roll is this fast). */
  flyingMps: 105,
  /** Consecutive slow fixes needed to declare that the aircraft is on the ground again. */
  groundedAfterFixes: 3,
  /** Landing roll ends (→ taxi) below this speed. */
  rollEndMps: 15,
  /** |vertical speed| above this → climb or descent. */
  verticalMps: 2.5,
  /** Height above the departure (or altitude when unknown) from which level flight is cruise. */
  cruiseMinHeightM: 4_000,
  /** Height above the departure (or altitude when unknown) below which a descent is an approach. */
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
  /** Altitude of the ground where the aircraft last was (m), when known. */
  groundAltM: number | null;
  airborne: boolean;
  /** Consecutive airborne fixes slower than rollMps (touchdown detection). */
  slowFixes: number;
  /** Consecutive ground fixes faster than flyingMps (speed-only liftoff, against Doppler spikes). */
  fastFixes: number;
  samples: Sample[];
}

export const initialPhaseState = (): PhaseState => ({
  phase: 'unknown',
  since: 0,
  stoppedSince: null,
  groundAltM: null,
  airborne: false,
  slowFixes: 0,
  fastFixes: 0,
  samples: [],
});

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

const ARRIVING = new Set<FlightPhase>(['descent', 'approach', 'landing']);

/** Advance the detector by one accepted fix. */
export function stepPhase(prev: PhaseState, p: TrackPoint): PhaseStep {
  const alt = p.altGnssM;
  // Prune by time on every fix, so a gap in altitude data does not keep an old vertical speed.
  const kept = prev.samples.filter((s) => p.t - s.t <= PHASE.vsWindowS * 1000);
  const samples = alt === null ? kept : [...kept, { t: p.t, alt }];
  const vs = verticalSpeed(samples);
  const v = p.groundSpeedMps;

  // Without a valid speed nothing can be decided: keep the previous phase.
  if (v === null) {
    return { state: { ...prev, samples }, phase: prev.phase, verticalSpeedMps: vs };
  }

  const stoppedSince = v < PHASE.stoppedMps ? (prev.stoppedSince ?? p.t) : null;
  let groundAltM = prev.groundAltM;
  if (!prev.airborne && alt !== null && v < PHASE.rollMps) groundAltM = alt;
  const height = alt !== null && groundAltM !== null ? alt - groundAltM : null;
  // Altitude above sea level is a fair stand-in when the ground reference is unknown (track
  // started in the air): most airports are below a few hundred metres.
  const heightish = height ?? alt;

  let airborne = prev.airborne;
  let slowFixes = 0;
  let fastFixes = 0;
  if (!airborne) {
    fastFixes = v >= PHASE.flyingMps ? prev.fastFixes + 1 : 0;
    if (
      fastFixes >= PHASE.groundedAfterFixes ||
      (v >= PHASE.airborneMps && ((vs !== null && vs > PHASE.verticalMps) || (heightish !== null && heightish > PHASE.liftoffHeightM)))
    ) {
      airborne = true;
      fastFixes = 0;
    }
  } else if (v < PHASE.rollMps) {
    // Ground speed alone: an airliner cannot fly this slowly, whatever the height above the
    // departure (the arrival may be much higher or lower).
    slowFixes = prev.slowFixes + 1;
    if (slowFixes >= PHASE.groundedAfterFixes) {
      airborne = false;
      slowFixes = 0;
    }
  }

  let phase: FlightPhase;
  if (!airborne) {
    const wasArriving = ARRIVING.has(prev.phase) && (prev.airborne || prev.phase === 'landing');
    if (stoppedSince !== null && p.t - stoppedSince >= PHASE.parkedAfterS * 1000) phase = 'parked';
    else if (wasArriving && v >= PHASE.rollEndMps) phase = 'landing';
    else if (v >= PHASE.rollMps) phase = 'takeoff';
    else phase = 'taxi';
  } else if (ARRIVING.has(prev.phase) && v < PHASE.airborneMps && (vs === null || vs > -PHASE.verticalMps)) {
    // Touchdown and rollout: slower than any approach speed, no longer descending.
    phase = 'landing';
  } else if (vs !== null && vs > PHASE.verticalMps) {
    phase = prev.phase === 'takeoff' && height !== null && height < PHASE.liftoffHeightM * 5 ? 'takeoff' : 'climb';
  } else if (vs !== null && vs < -PHASE.verticalMps) {
    phase = heightish !== null && heightish < PHASE.approachHeightM ? 'approach' : 'descent';
  } else if (heightish !== null && heightish >= PHASE.cruiseMinHeightM) {
    phase = 'cruise';
  } else if (prev.airborne && prev.phase !== 'unknown') {
    // Level at low altitude, or no vertical information: keep the airborne phase we had.
    phase = prev.phase;
  } else {
    phase = vs !== null && vs < 0 ? 'descent' : 'climb';
  }

  const state: PhaseState = {
    phase,
    since: phase === prev.phase ? prev.since : p.t,
    stoppedSince,
    groundAltM,
    airborne,
    slowFixes,
    fastFixes,
    samples,
  };
  return { state, phase, verticalSpeedMps: vs };
}

/** Detector state after the given (already stored) fixes, e.g. when reattaching to an open track. */
export function phaseStateAfter(points: readonly TrackPoint[]): PhaseState {
  let s = initialPhaseState();
  for (const p of points) s = stepPhase(s, p).state;
  return s;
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
