/**
 * Dead reckoning (J2): when GNSS drops out in flight (window blocked, seat in the middle), the
 * position is extrapolated from the last fix's ground speed and track, with an uncertainty
 * radius that grows with time (unknown wind and turns).
 */
import { destinationPoint, type LatLon, type TrackPoint } from '@planar/shared';

export const DR = {
  /** Fix age from which the estimate replaces it. */
  startAfterS: 20,
  /** Beyond this, the estimate is not shown any more (too uncertain to be useful). */
  maxAgeS: 2 * 3600,
  /** Unknown wind / speed change, m/s. */
  speedErrorMps: 15,
  /** Unknown heading change, as a fraction of the distance flown. */
  headingErrorRatio: 0.05,
  minSpeedMps: 50,
} as const;

export interface DeadReckoning extends LatLon {
  /** Radius of the uncertainty circle (m). */
  uncertaintyM: number;
  ageS: number;
}

/** Estimated position at `nowMs`, or null when the last fix is fresh, too old or not flying. */
export function deadReckon(last: TrackPoint | null, nowMs: number): DeadReckoning | null {
  if (!last || last.groundSpeedMps === null || last.trackDeg === null) return null;
  if (last.groundSpeedMps < DR.minSpeedMps) return null;
  const ageS = (nowMs - last.t) / 1000;
  if (ageS < DR.startAfterS || ageS > DR.maxAgeS) return null;
  const distance = last.groundSpeedMps * ageS;
  const p = destinationPoint(last, last.trackDeg, distance);
  const uncertaintyM = (last.horizontalAccuracyM ?? 50) + DR.speedErrorMps * ageS + DR.headingErrorRatio * distance;
  return { lat: p.lat, lon: p.lon, uncertaintyM, ageS };
}

/**
 * Closed ring [lon, lat][] approximating a circle, for drawing the uncertainty. Longitudes are
 * kept next to the centre's (possibly beyond ±180) so a circle on the antimeridian does not
 * wrap around the world.
 */
export function circleRing(center: LatLon, radiusM: number, steps = 48): [number, number][] {
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const p = destinationPoint(center, (360 * i) / steps, radiusM);
    const lon = center.lon + ((((p.lon - center.lon) % 360) + 540) % 360) - 180;
    ring.push([lon, p.lat]);
  }
  return ring;
}
