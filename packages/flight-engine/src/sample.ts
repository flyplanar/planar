import { distanceM, type TrackPoint } from '@planar/shared';

/** Structural subset of an expo-location `LocationObject`, so this package stays platform-free. */
export interface RawLocation {
  timestamp: number;
  coords: {
    latitude: number;
    longitude: number;
    altitude: number | null;
    accuracy: number | null;
    speed: number | null;
    heading: number | null;
  };
}

/** Faster than any airliner, even with a jet stream: anything above is a glitch. */
export const MAX_PLAUSIBLE_SPEED_MPS = 400;

/** iOS reports -1 for invalid speed, course and accuracy; treat any negative as missing. */
const valid = (v: number | null | undefined): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;

/** Normalise one OS fix into a TrackPoint (no fusion yet: source = gnss). */
export function toTrackPoint(raw: RawLocation, pressureHpa: number | null = null): TrackPoint {
  const { coords } = raw;
  return {
    t: raw.timestamp,
    lat: coords.latitude,
    lon: coords.longitude,
    altGnssM: typeof coords.altitude === 'number' && Number.isFinite(coords.altitude) ? coords.altitude : null,
    groundSpeedMps: valid(coords.speed),
    trackDeg: valid(coords.heading),
    verticalSpeedMps: null,
    pressureHpa,
    horizontalAccuracyM: valid(coords.accuracy),
    source: 'gnss',
    phase: 'unknown',
  };
}

export type RejectReason = 'out_of_order' | 'bad_coordinates' | 'implausible_speed';

/**
 * Basic outlier gate between consecutive accepted fixes. The full Kalman gating comes in J2;
 * this only drops fixes that are impossible for an airliner.
 */
export function rejectFix(prev: TrackPoint | null, next: TrackPoint): RejectReason | null {
  if (
    !Number.isFinite(next.lat) ||
    !Number.isFinite(next.lon) ||
    Math.abs(next.lat) > 90 ||
    Math.abs(next.lon) > 180
  ) {
    return 'bad_coordinates';
  }
  if (!prev) return null;
  const dt = (next.t - prev.t) / 1000;
  if (dt <= 0) return 'out_of_order';
  const slack = (prev.horizontalAccuracyM ?? 0) + (next.horizontalAccuracyM ?? 0);
  const implied = Math.max(0, distanceM(prev, next) - slack) / dt;
  return implied > MAX_PLAUSIBLE_SPEED_MPS ? 'implausible_speed' : null;
}
