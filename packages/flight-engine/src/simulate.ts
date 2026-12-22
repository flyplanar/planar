/**
 * Synthetic flight along the great circle (J1e): a plausible climb, cruise and descent at 1 Hz,
 * as raw OS fixes, to exercise the tracking pipeline and the screens on the ground.
 */
import { destinationPoint, distanceM, initialBearingDeg, interpolateGreatCircle, type LatLon } from '@planar/shared';
import type { RawLocation } from './sample.ts';

export interface SimulationProfile {
  cruiseAltM: number;
  cruiseSpeedMps: number;
  climbRateMps: number;
  descentRateMps: number;
  /** Ground roll and initial climb speed. */
  takeoffSpeedMps: number;
  /** Seconds taxiing at each end. */
  taxiS: number;
  /** Seconds of takeoff and landing roll (between taxi speed and takeoff speed). */
  rollS: number;
  /** Elevation of the departure and arrival airports (m). */
  depElevationM: number;
  arrElevationM: number;
}

export const DEFAULT_PROFILE: SimulationProfile = {
  cruiseAltM: 11_000,
  cruiseSpeedMps: 240,
  climbRateMps: 11,
  descentRateMps: 9,
  takeoffSpeedMps: 80,
  taxiS: 300,
  rollS: 35,
  depElevationM: 0,
  arrElevationM: 0,
};

const TAXI_SPEED_MPS = 8;

export interface SimulatedFlight {
  durationS: number;
  /** Fix at `t` seconds after the start (clamped to the flight). */
  at(t: number, startMs: number): RawLocation;
}

/**
 * Builds the flight. Short hops never reach cruise: altitude is capped so that the climb and
 * descent fit in the distance.
 */
export function simulateFlight(dep: LatLon, arr: LatLon, profile: Partial<SimulationProfile> = {}): SimulatedFlight {
  const totalM = distanceM(dep, arr);
  const p: SimulationProfile = { ...DEFAULT_PROFILE, ...profile };
  // Average ground speed while climbing/descending, between takeoff and cruise speed.
  const vClimb = (p.takeoffSpeedMps + p.cruiseSpeedMps) / 2;
  const climbDistPerM = vClimb / p.climbRateMps;
  const descentDistPerM = vClimb / p.descentRateMps;
  const peakAlt = Math.min(p.cruiseAltM, totalM / (climbDistPerM + descentDistPerM));
  const climbS = peakAlt / p.climbRateMps;
  const descentS = peakAlt / p.descentRateMps;
  const cruiseM = Math.max(0, totalM - peakAlt * (climbDistPerM + descentDistPerM));
  const cruiseS = cruiseM / p.cruiseSpeedMps;
  const airS = climbS + cruiseS + descentS;
  const durationS = (p.taxiS + p.rollS) * 2 + airS;
  const liftoff = p.taxiS + p.rollS;
  const touchdown = liftoff + airS;

  /** Distance flown, altitude and speeds at airborne time `s`. */
  const air = (s: number): { d: number; alt: number; v: number; vz: number } => {
    if (s <= climbS) {
      const f = s / climbS;
      const v = p.takeoffSpeedMps + (p.cruiseSpeedMps - p.takeoffSpeedMps) * f;
      return { d: (p.takeoffSpeedMps * s + ((p.cruiseSpeedMps - p.takeoffSpeedMps) * s * f) / 2), alt: p.climbRateMps * s, v, vz: p.climbRateMps };
    }
    const dClimb = (p.takeoffSpeedMps + p.cruiseSpeedMps) / 2 * climbS;
    if (s <= climbS + cruiseS) {
      return { d: dClimb + (s - climbS) * p.cruiseSpeedMps, alt: peakAlt, v: p.cruiseSpeedMps, vz: 0 };
    }
    const u = Math.min(descentS, s - climbS - cruiseS);
    const f = u / descentS;
    const v = p.cruiseSpeedMps - (p.cruiseSpeedMps - p.takeoffSpeedMps) * f;
    return {
      d: dClimb + cruiseM + p.cruiseSpeedMps * u - ((p.cruiseSpeedMps - p.takeoffSpeedMps) * u * f) / 2,
      alt: Math.max(0, peakAlt - p.descentRateMps * u),
      v,
      vz: -p.descentRateMps,
    };
  };

  const at = (t: number, startMs: number): RawLocation => {
    const time = Math.max(0, Math.min(durationS, t));
    let pos: LatLon;
    let speed = 0;
    let alt = 0;
    let heading = initialBearingDeg(dep, arr);
    if (time < liftoff) {
      // Taxi out, then the takeoff roll accelerating to takeoff speed.
      pos = dep;
      alt = p.depElevationM;
      const roll = Math.max(0, time - p.taxiS) / p.rollS;
      speed = TAXI_SPEED_MPS + (p.takeoffSpeedMps - TAXI_SPEED_MPS) * roll;
    } else if (time > touchdown) {
      // Landing roll decelerating to taxi speed, then taxi in.
      pos = arr;
      alt = p.arrElevationM;
      const roll = Math.min(1, (time - touchdown) / p.rollS);
      speed = p.takeoffSpeedMps - (p.takeoffSpeedMps - TAXI_SPEED_MPS) * roll;
      heading = (initialBearingDeg(arr, dep) + 180) % 360;
    } else {
      const s = air(time - liftoff);
      const f = totalM > 0 ? Math.min(1, s.d / totalM) : 1;
      pos = interpolateGreatCircle(dep, arr, f);
      const ahead = interpolateGreatCircle(dep, arr, Math.min(1, f + 1e-4));
      heading = f < 1 ? initialBearingDeg(pos, ahead) : heading;
      speed = s.v;
      // Profile altitude above a ground that goes from the departure to the arrival elevation.
      alt = s.alt + p.depElevationM + (p.arrElevationM - p.depElevationM) * f;
    }
    // Small deterministic wander so the track is not a perfect line.
    const wobble = destinationPoint(pos, (heading + 90) % 360, Math.sin(time / 97) * 150);
    return {
      timestamp: startMs + Math.round(time * 1000),
      coords: {
        latitude: wobble.lat,
        longitude: wobble.lon,
        altitude: alt,
        // The simulation profile incorporates the departure/arrival field elevations, so its
        // modeled vertical position is an MSL estimate. This lets terrain-backed AGL use the
        // same datum-aware path as a real fix while remaining visibly marked as a simulation.
        mslAltitude: alt,
        altitudeAccuracy: 8,
        accuracy: 6,
        speed,
        heading,
      },
    };
  };

  return { durationS, at };
}
