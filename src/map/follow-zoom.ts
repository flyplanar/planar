import { distanceM, type LatLon } from '@planar/shared';

/** Ground shown around an aircraft that is parked or taxiing: the stands and the runways. */
const GROUND_RADIUS_M = 1300;
/** Room left beyond the airport, so that it stays in sight during the climb and the approach. */
const AIRPORT_MARGIN = 1.25;
/** Below this speed (about 30 kt) an aircraft is taxiing. */
const TAXI_MPS = 15;
/** Ground shown for each m/s above it: at approach speed, more than the airport ever needs. */
const RADIUS_PER_MPS = 1000;
/** Cruise: the region being flown over. */
const CRUISE_ZOOM = 5.5;
const GROUND_ZOOM = 14;

/** Metres in one point at zoom 0 on the equator (MapLibre's 512-point tiles). */
const M_PER_PT = 78_271.517;

/**
 * Zoom of the map that follows the aircraft: close on the airport while taxiing, wider and wider
 * as it flies away, and closer again on the way down. It follows the distance to the nearest end of
 * the route, so it changes smoothly without waiting for a flight phase to be recognised; at taxi
 * speed it is close anywhere, which also covers a diversion and tracking without a flight.
 * `halfSizePt` is the distance in points from the aircraft to the nearest side of the visible map.
 */
export function followZoom(here: LatLon, groundSpeedMps: number | null, ends: readonly LatLon[], halfSizePt: number): number {
  const candidates = ends.map((end) => distanceM(here, end) * AIRPORT_MARGIN);
  if (groundSpeedMps !== null) candidates.push(GROUND_RADIUS_M + Math.max(0, groundSpeedMps - TAXI_MPS) * RADIUS_PER_MPS);
  if (!candidates.length) return CRUISE_ZOOM;
  const radiusM = Math.max(GROUND_RADIUS_M, Math.min(...candidates));
  const zoom = Math.log2((M_PER_PT * Math.cos((here.lat * Math.PI) / 180) * Math.max(1, halfSizePt)) / radiusM);
  return Math.max(CRUISE_ZOOM, Math.min(GROUND_ZOOM, zoom));
}
