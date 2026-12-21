import type { LatLon } from '@planar/shared';

/**
 * Geometry helpers for the map of all logged flights. Paths are expected to be already
 * unwrapped (continuous longitudes), so planar maths on lon/lat stays meaningful across the
 * antimeridian.
 */

/** Perpendicular distance (degrees, planar) from `p` to the segment a–b. */
function segmentDistance(p: LatLon, a: LatLon, b: LatLon): number {
  const dx = b.lon - a.lon;
  const dy = b.lat - a.lat;
  const len2 = dx * dx + dy * dy;
  let x = a.lon;
  let y = a.lat;
  if (len2 > 0) {
    const u = Math.max(0, Math.min(1, ((p.lon - a.lon) * dx + (p.lat - a.lat) * dy) / len2));
    x += u * dx;
    y += u * dy;
  }
  return Math.hypot(p.lon - x, p.lat - y);
}

/**
 * Douglas-Peucker simplification with a tolerance in degrees. Iterative (explicit stack), so a
 * long track cannot overflow the JS call stack. Endpoints are always kept.
 */
export function simplifyPath<T extends LatLon>(path: readonly T[], toleranceDeg: number): T[] {
  if (path.length <= 2) return path.slice();
  const keep = new Uint8Array(path.length);
  keep[0] = 1;
  keep[path.length - 1] = 1;
  const stack: [number, number][] = [[0, path.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    let maxD = -1;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = segmentDistance(path[i]!, path[first]!, path[last]!);
      if (d > maxD) {
        maxD = d;
        index = i;
      }
    }
    if (index !== -1 && maxD > toleranceDeg) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return path.filter((_, i) => keep[i] === 1);
}

/** Every Nth point so at most `maxPoints` remain, last point included. */
export function decimatePath<T>(path: readonly T[], maxPoints: number): T[] {
  const max = Math.max(2, Math.floor(maxPoints));
  if (path.length <= max) return path.slice();
  const step = Math.ceil((path.length - 1) / (max - 1));
  const out: T[] = [];
  for (let i = 0; i < path.length - 1; i += step) out.push(path[i]!);
  out.push(path[path.length - 1]!);
  return out;
}

/**
 * A path light enough to draw dozens of flights at once: Douglas-Peucker first (keeps turns,
 * drops straight cruise legs), then step decimation if a very wiggly track is still too long.
 */
export function simplifyForMap<T extends LatLon>(path: readonly T[], maxPoints = 300, toleranceDeg = 0.02): T[] {
  return decimatePath(simplifyPath(path, toleranceDeg), maxPoints);
}

/** Upper bounds (metres) of the distance classes used to colour flights; the last is open. */
export const DISTANCE_BUCKETS_M = [1_500_000, 4_000_000, 8_000_000] as const;

/** Distance class of a flight: 0 short, 1 medium, 2 long, 3 ultra long. */
export function distanceBucket(distanceM: number): number {
  const i = DISTANCE_BUCKETS_M.findIndex((max) => distanceM < max);
  return i === -1 ? DISTANCE_BUCKETS_M.length : i;
}

/**
 * [west, south, east, north] around several paths, or null when there is none. A union wider
 * than the world (unwrapped transpacific paths) is clamped to the whole world.
 */
export function pathsBounds(paths: readonly (readonly LatLon[])[]): [number, number, number, number] | null {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const path of paths) {
    for (const p of path) {
      w = Math.min(w, p.lon);
      e = Math.max(e, p.lon);
      s = Math.min(s, p.lat);
      n = Math.max(n, p.lat);
    }
  }
  if (w === Infinity) return null;
  if (e - w >= 360) return [-180, s, 180, n];
  return [w, s, e, n];
}

export interface MapAirport extends LatLon {
  code: string;
}

/** `lon` shifted by whole turns to the world copy nearest `refLon` (within 180°). */
export function nearestLonCopy(lon: number, refLon: number): number {
  return lon + 360 * Math.round((refLon - lon) / 360);
}

/** An airport seen at one end of a drawn path, with the (unwrapped) longitude of that end. */
export interface AirportUse {
  airport: MapAirport;
  nearLon: number;
}

/**
 * Airports deduplicated by code (the first occurrence wins), each moved to the world copy
 * closest to the path ends that use it. Unwrapped transpacific paths can end at, say, 241°
 * while the airport is stored at -118°: left raw, the dot would sit off the line end and the
 * bounds would span the whole world. When paths disagree (one ends at -118°, another at 242°),
 * the copy nearest most of them wins.
 */
export function placeAirports(uses: readonly AirportUse[]): MapAirport[] {
  const byCode = new Map<string, { airport: MapAirport; refs: number[] }>();
  for (const { airport, nearLon } of uses) {
    const entry = byCode.get(airport.code);
    if (entry) entry.refs.push(nearLon);
    else byCode.set(airport.code, { airport, refs: [nearLon] });
  }
  return [...byCode.values()].map(({ airport, refs }) => {
    let best = airport.lon;
    let bestCost = Infinity;
    for (const ref of refs) {
      const candidate = nearestLonCopy(airport.lon, ref);
      const cost = refs.reduce((sum, r) => sum + Math.abs(candidate - r), 0);
      if (cost < bestCost) {
        best = candidate;
        bestCost = cost;
      }
    }
    return best === airport.lon ? airport : { ...airport, lon: best };
  });
}

/** Airports deduplicated by code (the first occurrence wins). */
export function uniqueAirports(airports: readonly MapAirport[]): MapAirport[] {
  const seen = new Map<string, MapAirport>();
  for (const a of airports) if (!seen.has(a.code)) seen.set(a.code, a);
  return [...seen.values()];
}
