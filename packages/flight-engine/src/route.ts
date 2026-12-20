/**
 * Position relative to the planned great-circle route: how far along, how far off, how far to
 * go, and a naive ETA at the current ground speed (J1d). Spherical formulas (Movable Type).
 */
import { distanceM, initialBearingDeg, type LatLon } from '@planar/shared';

const R = 6_371_008.8;
const DEG = Math.PI / 180;

export interface RouteProgress {
  /** Distance flown along the route, from the departure (m, clamped to [0, total]). */
  alongM: number;
  /** Signed distance off the route, + to the right of the direction of travel (m). */
  crossTrackM: number;
  /** Direct distance to the arrival (m). */
  toGoM: number;
  totalM: number;
  /** alongM / totalM, in [0, 1]. */
  fraction: number;
}

export function routeProgress(dep: LatLon, arr: LatLon, pos: LatLon): RouteProgress {
  const totalM = distanceM(dep, arr);
  const toGoM = distanceM(pos, arr);
  if (totalM < 1) return { alongM: 0, crossTrackM: 0, toGoM, totalM, fraction: 1 };
  const δ13 = distanceM(dep, pos) / R;
  const θ13 = initialBearingDeg(dep, pos) * DEG;
  const θ12 = initialBearingDeg(dep, arr) * DEG;
  const δxt = Math.asin(Math.max(-1, Math.min(1, Math.sin(δ13) * Math.sin(θ13 - θ12))));
  const cosRatio = Math.cos(δ13) / Math.max(1e-12, Math.cos(δxt));
  let δat = Math.acos(Math.max(-1, Math.min(1, cosRatio)));
  // Behind the departure: along-track distance is negative.
  if (Math.cos(θ13 - θ12) < 0) δat = -δat;
  const alongM = Math.max(0, Math.min(totalM, δat * R));
  return { alongM, crossTrackM: δxt * R, toGoM, totalM, fraction: alongM / totalM };
}

/** Below this ground speed (taxi, holding on the ground) an ETA is meaningless. */
export const MIN_SPEED_FOR_ETA_MPS = 50;
/** Extra time for the approach and landing, added to the direct cruise estimate. */
export const APPROACH_ALLOWANCE_S = 10 * 60;

/** Estimated time of arrival (epoch ms) at the current ground speed, or null when on the ground. */
export function estimateArrival(nowMs: number, toGoM: number, groundSpeedMps: number | null): number | null {
  if (groundSpeedMps === null || groundSpeedMps < MIN_SPEED_FOR_ETA_MPS) return null;
  return nowMs + (toGoM / groundSpeedMps + APPROACH_ALLOWANCE_S) * 1000;
}
