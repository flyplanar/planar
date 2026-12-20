import type { LatLon } from '@planar/shared';

export function routeGeoJSON(path: readonly LatLon[]): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path.map((p) => [p.lon, p.lat]) } }],
  };
}

export function endpointsGeoJSON(points: readonly (LatLon & { code: string })[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: points.map((p) => ({ type: 'Feature', properties: { code: p.code }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })),
  };
}

/** [west, south, east, north] of a (possibly antimeridian-unwrapped) path. */
export function pathBounds(path: readonly LatLon[]): [number, number, number, number] {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const p of path) {
    w = Math.min(w, p.lon);
    e = Math.max(e, p.lon);
    s = Math.min(s, p.lat);
    n = Math.max(n, p.lat);
  }
  return [w, s, e, n];
}
