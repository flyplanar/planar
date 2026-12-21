import { unwrapLongitudes, type LatLon } from '@planar/shared';
import { distanceBucket, pathsBounds, placeAirports, simplifyForMap, type MapAirport } from '@planar/stats';
import { listTrackRoutes, loadPointsDecimated } from '@/db/tracks';
import { loadLogbook } from './summaries';

/** Rows read per track before simplification: enough to keep holdings and turns recognisable. */
const SQL_POINTS = 2000;
/** Points per track actually drawn. */
const DRAWN_POINTS = 300;

export interface MapTrack {
  id: string;
  bucket: number;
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

async function simplifiedPath(trackId: string): Promise<LatLon[]> {
  const cached = pathCache.get(trackId);
  if (cached) return cached;
  // Unwrap before simplifying: Douglas-Peucker on raw longitudes would see an antimeridian
  // crossing as a 360° jump.
  const path = simplifyForMap(unwrapLongitudes(await loadPointsDecimated(trackId, SQL_POINTS)), DRAWN_POINTS);
  pathCache.set(trackId, path);
  return path;
}

/** Every ended, non-simulated track as a light line, plus the airports they join. */
export async function loadLogbookMap(): Promise<LogbookMap> {
  const [entries, routes] = await Promise.all([loadLogbook(), listTrackRoutes()]);
  const real = entries.filter((e) => !e.simulated);
  // A track deleted since the last load must not keep its path in memory (or ever be redrawn).
  const live = new Set(entries.map((e) => e.id));
  for (const id of pathCache.keys()) if (!live.has(id)) pathCache.delete(id);
  const tracks: MapTrack[] = [];
  for (const e of real) {
    const path = await simplifiedPath(e.id);
    if (path.length > 1) tracks.push({ id: e.id, bucket: distanceBucket(e.stats.distanceM), path });
  }
  const drawn = new Map(tracks.map((t) => [t.id, t.path]));
  // Each dot goes to the world copy of the path ends it joins: unwrapped transpacific paths
  // leave [-180, 180], and raw airport longitudes would both miss the line end and stretch the
  // bounds over the whole world.
  const airports = placeAirports(
    routes.flatMap((r) => {
      const path = drawn.get(r.id);
      if (!path) return [];
      return [
        { airport: { code: r.dep_code, lat: r.dep_lat, lon: r.dep_lon }, nearLon: path[0]!.lon },
        { airport: { code: r.arr_code, lat: r.arr_lat, lon: r.arr_lon }, nearLon: path[path.length - 1]!.lon },
      ];
    }),
  );
  return {
    tracks,
    airports,
    lines: {
      type: 'FeatureCollection',
      // Longest first, so short hops are drawn on top and stay tappable.
      features: [...tracks]
        .sort((a, b) => b.bucket - a.bucket)
        .map((t) => ({
          type: 'Feature',
          id: t.id,
          properties: { id: t.id, bucket: t.bucket },
          geometry: { type: 'LineString', coordinates: t.path.map((p) => [p.lon, p.lat]) },
        })),
    },
    dots: {
      type: 'FeatureCollection',
      features: airports.map((a) => ({ type: 'Feature', properties: { code: a.code }, geometry: { type: 'Point', coordinates: [a.lon, a.lat] } })),
    },
    bounds: pathsBounds([...tracks.map((t) => t.path), airports]),
  };
}
