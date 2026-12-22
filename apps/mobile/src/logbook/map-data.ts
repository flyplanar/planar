import { distanceM, greatCirclePath, unwrapLongitudes, type LatLon } from '@planar/shared';
import { pathsBounds, placeAirports, simplifyForMap, type MapAirport } from '@planar/stats';
import { loadPointsDecimated } from '@/db/tracks';
import { routeColor } from '@/theme/brand';
import type { JournalItem } from './journal';

/** Rows read per track before simplification: enough to keep holdings and turns recognisable. */
const SQL_POINTS = 2000;
/** Points per track actually drawn. */
const DRAWN_POINTS = 300;

export interface MapTrack {
  /** Journal key, unique across flights and tracks. */
  key: string;
  kind: JournalItem['kind'];
  /** Flight id for flights, track id for tracks: what a tap opens. */
  id: string;
  year: number;
  from: string | null;
  to: string | null;
  color: string;
  path: LatLon[];
}

export interface LogbookMap {
  tracks: MapTrack[];
  airports: MapAirport[];
  lines: GeoJSON.FeatureCollection<GeoJSON.LineString>;
  dots: GeoJSON.FeatureCollection<GeoJSON.Point>;
  bounds: [number, number, number, number] | null;
}

/**
 * Simplified paths by track id. Ended tracks never change, so a path computed once stays valid
 * for the whole session. Entries of tracks no longer in the logbook are dropped on each load.
 */
const pathCache = new Map<string, LatLon[]>();

/** Drop simplified route geometry after the logbook is cleared. */
export function clearLogbookMapMemoryCache(): void {
  pathCache.clear();
  mapCache = null;
}

/** Forget simplified paths of tracks that no longer exist (deleted since the last load). */
export function prunePathCache(liveTrackIds: ReadonlySet<string>): void {
  for (const id of pathCache.keys()) if (!liveTrackIds.has(id)) pathCache.delete(id);
}
let mapCache: { signature: string; value: LogbookMap } | null = null;

export async function simplifiedPath(trackId: string): Promise<LatLon[]> {
  const cached = pathCache.get(trackId);
  if (cached) return cached;
  // Unwrap before simplifying: Douglas-Peucker on raw longitudes would see an antimeridian
  // crossing as a 360° jump.
  const path = simplifyForMap(unwrapLongitudes(await loadPointsDecimated(trackId, SQL_POINTS)), DRAWN_POINTS);
  pathCache.set(trackId, path);
  return path;
}

/**
 * Every real flight of the journal as a line: the recorded path when there is one, else the
 * great circle between both airports. Lines use the route colour, as on the globe and in the list.
 * `fallbackColor` colours tracks whose route is unknown.
 */
export async function logbookMapOf(items: readonly JournalItem[], fallbackColor: string): Promise<LogbookMap> {
  const real = items.filter((item) => item.logged !== null);
  const signature = JSON.stringify([fallbackColor, real.map((item) => [item.key, item.trackId, item.from, item.to, item.airports])]);
  if (mapCache?.signature === signature) return mapCache.value;
  const tracks: MapTrack[] = [];
  const uses: { airport: MapAirport; nearLon: number }[] = [];
  for (const item of real) {
    let path: LatLon[] = item.trackId ? await simplifiedPath(item.trackId) : [];
    if (path.length < 2 && item.path.length > 1) {
      // No recorded path: great circle through the journal's points (both airports).
      path = unwrapLongitudes(item.path.slice(1).flatMap((point, i) => greatCirclePath(item.path[i]!, point, 48).slice(i ? 1 : 0)));
    }
    if (path.length < 2) continue;
    tracks.push({
      key: item.key,
      kind: item.kind,
      id: item.id,
      year: item.year,
      from: item.from,
      to: item.to,
      color: item.from && item.to ? routeColor(item.from, item.to) : fallbackColor,
      path,
    });
    // Each dot goes to the world copy of the path end it joins: unwrapped transpacific paths
    // leave [-180, 180], and raw airport longitudes would both miss the line end and stretch the
    // bounds over the whole world.
    const departure = item.airports.find((airport) => airport.code === item.from);
    const arrival = item.airports.find((airport) => airport.code === item.to);
    if (departure) uses.push({ airport: departure, nearLon: path[0]!.lon });
    if (arrival) uses.push({ airport: arrival, nearLon: path[path.length - 1]!.lon });
  }
  const airports = placeAirports(uses);
  const value: LogbookMap = {
    tracks,
    airports,
    lines: {
      type: 'FeatureCollection',
      // Longest first, so short hops are drawn on top and stay tappable.
      features: [...tracks]
        .sort((a, b) => pathLength(b.path) - pathLength(a.path))
        .map((t) => ({
          type: 'Feature',
          id: t.key,
          properties: { id: t.id, kind: t.kind, color: t.color },
          geometry: { type: 'LineString', coordinates: t.path.map((p) => [p.lon, p.lat]) },
        })),
    },
    dots: {
      type: 'FeatureCollection',
      features: airports.map((a) => ({ type: 'Feature', properties: { code: a.code }, geometry: { type: 'Point', coordinates: [a.lon, a.lat] } })),
    },
    bounds: pathsBounds([...tracks.map((t) => t.path), airports]),
  };
  mapCache = { signature, value };
  return value;
}

function pathLength(path: readonly LatLon[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += distanceM(path[i - 1]!, path[i]!);
  return total;
}
