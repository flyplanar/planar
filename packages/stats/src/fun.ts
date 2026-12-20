import {
  EARTH_EQUATOR_CIRCUMFERENCE,
  EARTH_MOON_MEAN_DISTANCE,
  EARTH_SUN_MEAN_DISTANCE,
  SPEED_OF_LIGHT,
  STANDARD_GRAVITY,
} from './constants.ts';

/** Laps around the Earth: whole laps plus progress (0–1) towards the next one. */
export function earthLaps(totalDistanceM: number): { laps: number; progress: number; ratio: number } {
  const ratio = Math.max(0, totalDistanceM) / EARTH_EQUATOR_CIRCUMFERENCE.value;
  const laps = Math.floor(ratio);
  return { laps, progress: ratio - laps, ratio };
}

/** Progress to the Moon: ratio (1 = one way), and completed round trips. */
export function moonProgress(totalDistanceM: number): { ratio: number; roundTrips: number } {
  const ratio = Math.max(0, totalDistanceM) / EARTH_MOON_MEAN_DISTANCE.value;
  return { ratio, roundTrips: Math.floor(ratio / 2) };
}

/** Progress to the Sun, in per mille (‰). */
export function sunPerMille(totalDistanceM: number): number {
  return (Math.max(0, totalDistanceM) / EARTH_SUN_MEAN_DISTANCE.value) * 1000;
}

/**
 * Proper-time offset of a passenger compared with a clock left at the departure airport,
 * for one segment flown at constant ground speed and altitude.
 *
 *   Δτ ≈ (g·h / c² − v² / 2c²) · t
 *
 * First-order weak-field approximation, ignoring Earth rotation (which makes eastward and
 * westward flights differ, cf. Hafele–Keating 1971). Positive = passenger aged MORE.
 * At airliner speed and altitude the gravitational term wins: you age a few tens of
 * nanoseconds more per long-haul flight, not less.
 */
export function timeDilationSeconds(params: {
  durationS: number;
  groundSpeedMps: number;
  altitudeM: number;
}): { totalS: number; velocityS: number; gravityS: number } {
  const c2 = SPEED_OF_LIGHT.value ** 2;
  const velocityS = -((params.groundSpeedMps ** 2) / (2 * c2)) * params.durationS;
  const gravityS = ((STANDARD_GRAVITY.value * params.altitudeM) / c2) * params.durationS;
  return { totalS: velocityS + gravityS, velocityS, gravityS };
}
