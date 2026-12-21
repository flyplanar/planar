/** Places near a planned route, annotated with distance, route order, and side of travel. */
import { distanceM, initialBearingDeg, type LatLon } from '@planar/shared';

const EARTH_RADIUS_M = 6_371_008.8;
const DEG = Math.PI / 180;
const OVERHEAD_DISTANCE_M = 500;
const DUPLICATE_DISTANCE_M = 3_000;

export interface RoutePlace extends LatLon {
  id: string;
  name: string;
  population?: number | null;
  countryCode?: string | null;
  country_code?: string | null;
  asciiName?: string | null;
  ascii_name?: string | null;
  source?: string;
}

export type RoutePlaceSide = 'left' | 'right' | 'overhead';

export type PlaceAlongRoute<T extends RoutePlace> = T & {
  /** Distance in metres from the closest point on the route. */
  distanceM: number;
  /** Distance in metres from the route start to the closest point. */
  alongM: number;
  /** Side when looking in the direction of travel; an overflight is within 500 m. */
  side: RoutePlaceSide;
};

interface SegmentClosestPoint {
  distanceM: number;
  alongM: number;
  crossTrackM: number;
}

/**
 * Filters places to a route corridor, returning the nearest route segment, along-route position,
 * and side of travel. Positive cross-track distance is on the right, matching routeProgress.
 * Route longitudes may be unwrapped across the antimeridian.
 */
export function filterPlacesAlongRoute<T extends RoutePlace>(
  route: readonly LatLon[],
  places: readonly T[],
  maxDistanceM: number,
): PlaceAlongRoute<T>[] {
  if (!Number.isFinite(maxDistanceM) || maxDistanceM < 0) {
    throw new RangeError('maxDistanceM must be a finite non-negative number');
  }
  if (route.some((point) => !Number.isFinite(point.lat) || Math.abs(point.lat) > 90 || !Number.isFinite(point.lon))) {
    throw new RangeError('route points must use finite coordinates with latitude in [-90, 90]');
  }
  if (route.length < 2 || places.length === 0) return [];

  const result: PlaceAlongRoute<T>[] = [];
  for (const place of places) {
    if (!Number.isFinite(place.lat) || Math.abs(place.lat) > 90 || !Number.isFinite(place.lon)) continue;
    let best: SegmentClosestPoint | null = null;
    let segmentStartM = 0;

    for (let i = 0; i < route.length - 1; i++) {
      const start = route[i]!;
      const end = route[i + 1]!;
      const segmentLengthM = distanceM(start, end);
      if (segmentLengthM < 0.01) continue;

      const candidate = closestPointOnSegment(start, end, place, segmentLengthM);
      candidate.alongM += segmentStartM;
      if (
        best === null ||
        candidate.distanceM < best.distanceM - 0.01 ||
        (Math.abs(candidate.distanceM - best.distanceM) <= 0.01 && candidate.alongM < best.alongM)
      ) {
        best = candidate;
      }
      segmentStartM += segmentLengthM;
    }

    if (!best || best.distanceM > maxDistanceM) continue;
    const side: RoutePlaceSide =
      best.distanceM <= OVERHEAD_DISTANCE_M ? 'overhead' : best.crossTrackM < 0 ? 'left' : 'right';
    result.push({ ...place, distanceM: best.distanceM, alongM: best.alongM, side });
  }

  return dedupePlaces(result).sort((a, b) => a.alongM - b.alongM || a.distanceM - b.distanceM);
}

function closestPointOnSegment(start: LatLon, end: LatLon, place: LatLon, segmentLengthM: number): SegmentClosestPoint {
  const delta13 = distanceM(start, place) / EARTH_RADIUS_M;
  const bearing13 = initialBearingDeg(start, place) * DEG;
  const bearing12 = initialBearingDeg(start, end) * DEG;
  const bearingDelta = bearing13 - bearing12;
  const crossTrackAngle = Math.asin(clamp(Math.sin(delta13) * Math.sin(bearingDelta), -1, 1));
  const alongTrackAngle = Math.atan2(Math.sin(delta13) * Math.cos(bearingDelta), Math.cos(delta13));
  const alongTrackM = alongTrackAngle * EARTH_RADIUS_M;

  if (alongTrackM < 0) {
    return { distanceM: distanceM(start, place), alongM: 0, crossTrackM: crossTrackAngle * EARTH_RADIUS_M };
  }
  if (alongTrackM > segmentLengthM) {
    return {
      distanceM: distanceM(end, place),
      alongM: segmentLengthM,
      crossTrackM: crossTrackAngle * EARTH_RADIUS_M,
    };
  }
  return {
    distanceM: Math.abs(crossTrackAngle * EARTH_RADIUS_M),
    alongM: alongTrackM,
    crossTrackM: crossTrackAngle * EARTH_RADIUS_M,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Deduplicate Natural Earth and GeoNames records without merging unrelated namesakes. */
function dedupePlaces<T extends RoutePlace>(places: readonly PlaceAlongRoute<T>[]): PlaceAlongRoute<T>[] {
  const result: PlaceAlongRoute<T>[] = [];
  const byCountryName = new Map<string, number[]>();

  for (const candidate of places) {
    const country = countryCode(candidate);
    if (!country) {
      result.push(candidate);
      continue;
    }

    const aliases = normalizedNames(candidate);
    let duplicateIndex: number | undefined;
    for (const alias of aliases) {
      const key = `${country}/${alias}`;
      for (const index of byCountryName.get(key) ?? []) {
        if (distanceM(result[index]!, candidate) <= DUPLICATE_DISTANCE_M) {
          duplicateIndex = index;
          break;
        }
      }
      if (duplicateIndex !== undefined) break;
    }

    if (duplicateIndex === undefined) {
      const index = result.push(candidate) - 1;
      for (const alias of aliases) {
        const key = `${country}/${alias}`;
        const matches = byCountryName.get(key);
        if (matches) matches.push(index);
        else byCountryName.set(key, [index]);
      }
      continue;
    }

    const previous = result[duplicateIndex]!;
    const routeMetrics = candidate.distanceM < previous.distanceM ? candidate : previous;
    const preferredName = (candidate.population ?? -1) > (previous.population ?? -1) ? candidate : previous;
    result[duplicateIndex] = {
      ...preferredName,
      distanceM: routeMetrics.distanceM,
      alongM: routeMetrics.alongM,
      side: routeMetrics.side,
      population: Math.max(candidate.population ?? 0, previous.population ?? 0) || null,
    };

    for (const alias of aliases) {
      const key = `${country}/${alias}`;
      const matches = byCountryName.get(key);
      if (matches && !matches.includes(duplicateIndex)) matches.push(duplicateIndex);
      else if (!matches) byCountryName.set(key, [duplicateIndex]);
    }
  }

  return result;
}

function countryCode(place: RoutePlace): string | null {
  const value = place.countryCode ?? place.country_code;
  if (!value) return null;
  const normalized = value.trim().toUpperCase();
  return normalized && normalized !== '-99' && normalized !== 'ZZ' ? normalized : null;
}

function normalizedNames(place: RoutePlace): string[] {
  const names = [place.name, place.asciiName, place.ascii_name]
    .map((name) =>
      name
        ?.normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .toLocaleLowerCase('en')
        .replace(/[^\p{L}\p{N}]+/gu, ''),
    )
    .filter((name): name is string => !!name);
  return [...new Set(names)];
}
