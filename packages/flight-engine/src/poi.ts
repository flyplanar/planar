/** Offline points of interest and their position relative to a planned great-circle route. */
import { distanceM, interpolateGreatCircle, type LatLon } from '@planar/shared';

export const POI_CELL_DEGREES = 20;
export const POI_DEFAULT_CORRIDOR_M = 80_000;
const EARTH_RADIUS_M = 6_371_008.8;
const DEG = Math.PI / 180;

export type PoiKind = 'city' | 'lake' | 'mountain';
export type PoiSide = 'left' | 'right' | 'overhead';

export interface PoiFeature extends LatLon {
  id: string;
  name: string;
  kind: PoiKind;
  population?: number;
}

export interface RoutePoi extends PoiFeature {
  side: PoiSide;
  distanceM: number;
  alongM: number;
}

export interface PoiShardRef {
  id: string;
  bytes: number;
}

export interface PoiShardPlan {
  corridorM: number;
  shards: PoiShardRef[];
  sourceBytes: number;
}

function normalizedLon(lon: number): number {
  return ((lon + 180) % 360 + 360) % 360 - 180;
}

/** Stable shard id for a 20° WGS84 grid cell. */
export function poiCellId(lat: number, lon: number): string {
  const latIndex = Math.max(0, Math.min(8, Math.floor((Math.max(-90, Math.min(90, lat)) + 90) / POI_CELL_DEGREES)));
  const lonIndex = Math.floor((normalizedLon(lon) + 180) / POI_CELL_DEGREES);
  return `${String(latIndex).padStart(2, '0')}-${String(Math.min(17, lonIndex)).padStart(2, '0')}`;
}

function cellsForPoint(lat: number, lon: number, radiusM: number): Set<string> {
  const latRadius = (radiusM / EARTH_RADIUS_M) / DEG;
  const latMin = Math.max(-90, lat - latRadius);
  const latMax = Math.min(90, lat + latRadius);
  const minLatIndex = Math.max(0, Math.min(8, Math.floor((latMin + 90) / POI_CELL_DEGREES)));
  const maxLatIndex = Math.max(0, Math.min(8, Math.floor((latMax + 90) / POI_CELL_DEGREES)));
  const cosLat = Math.max(0.01, Math.cos(lat * DEG));
  const lonRadius = Math.min(180, latRadius / cosLat);
  const cells = new Set<string>();
  for (let latIndex = minLatIndex; latIndex <= maxLatIndex; latIndex++) {
    if (lonRadius >= 180) {
      for (let lonIndex = 0; lonIndex < 18; lonIndex++) cells.add(`${String(latIndex).padStart(2, '0')}-${String(lonIndex).padStart(2, '0')}`);
      continue;
    }
    const minLon = normalizedLon(lon - lonRadius);
    const maxLon = normalizedLon(lon + lonRadius);
    const ranges: Array<[number, number]> = minLon <= maxLon
      ? [[minLon, maxLon]]
      : [[minLon, 180], [-180, maxLon]];
    for (const [left, right] of ranges) {
      const minLonIndex = Math.max(0, Math.min(17, Math.floor((left + 180) / POI_CELL_DEGREES)));
      const maxLonIndex = Math.max(0, Math.min(17, Math.floor((Math.min(right, 179.999999) + 180) / POI_CELL_DEGREES)));
      for (let lonIndex = minLonIndex; lonIndex <= maxLonIndex; lonIndex++) {
        cells.add(`${String(latIndex).padStart(2, '0')}-${String(lonIndex).padStart(2, '0')}`);
      }
    }
  }
  return cells;
}

/** Cells intersecting the requested route corridor, sampling long route segments every 25 km. */
export function poiCellsForRoute(route: readonly LatLon[], radiusM = POI_DEFAULT_CORRIDOR_M): Set<string> {
  const cells = new Set<string>();
  if (route.length < 2 || !(radiusM >= 0)) return cells;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!;
    const b = route[i]!;
    const distance = distanceM(a, b);
    const segments = Math.max(1, Math.ceil(distance / 25_000));
    for (let j = 0; j <= segments; j++) {
      const p = interpolateGreatCircle(a, b, j / segments);
      for (const id of cellsForPoint(p.lat, p.lon, radiusM)) cells.add(id);
    }
  }
  return cells;
}

/** Select corridor shards under the budget, reducing the route buffer if needed. */
export function planPoiShards(
  route: readonly LatLon[],
  available: readonly PoiShardRef[],
  budgetBytes: number,
  radiiM: readonly number[] = [POI_DEFAULT_CORRIDOR_M, 50_000, 25_000, 0],
): PoiShardPlan {
  const byId = new Map(available.map((shard) => [shard.id, shard]));
  let smallest: PoiShardPlan = { corridorM: 0, shards: [], sourceBytes: 0 };
  for (const corridorM of radiiM) {
    const shards = [...poiCellsForRoute(route, corridorM)].flatMap((id) => {
      const shard = byId.get(id);
      return shard ? [shard] : [];
    });
    const sourceBytes = shards.reduce((sum, shard) => sum + shard.bytes, 0);
    smallest = { corridorM, shards, sourceBytes };
    if (sourceBytes <= budgetBytes) return smallest;
  }
  return smallest;
}

interface SegmentProjection {
  alongM: number;
  crossTrackM: number;
  totalM: number;
}

/** Signed nearest segment projection. Positive cross-track distance is on the route's right. */
function projectToSegment(a: LatLon, b: LatLon, p: LatLon): SegmentProjection {
  const totalM = distanceM(a, b);
  if (totalM < 1) return { alongM: 0, crossTrackM: distanceM(a, p), totalM };
  const lat0 = ((a.lat + b.lat + p.lat) / 3) * DEG;
  const x = (lon: number) => normalizedLon(lon - a.lon) * DEG * Math.cos(lat0) * EARTH_RADIUS_M;
  const y = (lat: number) => (lat - a.lat) * DEG * EARTH_RADIUS_M;
  const vx = x(b.lon);
  const vy = y(b.lat);
  const px = x(p.lon);
  const py = y(p.lat);
  const length2 = vx * vx + vy * vy;
  const fraction = Math.max(0, Math.min(1, (px * vx + py * vy) / length2));
  // In east/north coordinates, a negative 2D cross product is the aircraft's right side.
  const cross = vy * px - vx * py;
  return {
    alongM: fraction * totalM,
    crossTrackM: Math.sign(cross) * Math.hypot(px - fraction * vx, py - fraction * vy),
    totalM,
  };
}

/** Route-order POIs within the corridor, with left/right relative to forward travel. */
export function poisNearRoute(
  pois: readonly PoiFeature[],
  route: readonly LatLon[],
  corridorM = POI_DEFAULT_CORRIDOR_M,
): RoutePoi[] {
  if (route.length < 2) return [];
  const out: RoutePoi[] = [];
  for (const poi of pois) {
    let best: { alongM: number; crossTrackM: number; distanceM: number } | null = null;
    let cumulativeM = 0;
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1]!;
      const b = route[i]!;
      const segment = projectToSegment(a, b, poi);
      const endpointDistance = segment.alongM <= 0
        ? distanceM(a, poi)
        : segment.alongM >= segment.totalM
          ? distanceM(b, poi)
          : Math.abs(segment.crossTrackM);
      const crossTrackM = segment.crossTrackM;
      if (!best || endpointDistance < best.distanceM) {
        best = { alongM: cumulativeM + segment.alongM, crossTrackM, distanceM: endpointDistance };
      }
      cumulativeM += segment.totalM;
    }
    if (!best || best.distanceM > corridorM) continue;
    out.push({
      ...poi,
      side: Math.abs(best.crossTrackM) < 1 ? 'overhead' : best.crossTrackM > 0 ? 'right' : 'left',
      distanceM: best.distanceM,
      alongM: best.alongM,
    });
  }
  return out.sort((a, b) => a.alongM - b.alongM || a.distanceM - b.distanceM);
}
