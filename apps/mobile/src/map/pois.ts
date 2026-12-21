import { EARTH_RADIUS_M, type LatLon } from '@planar/shared';
import type { PoiBounds } from '@/db/pois';

export type PoiSide = 'left' | 'right' | 'overhead';

const RAD_TO_DEG = 180 / Math.PI;

/** Bounding box for a route plus a lateral corridor radius, including antimeridian crossings. */
export function poiBoundsForRoute(route: readonly LatLon[], corridorM: number): PoiBounds {
  if (!route.length) throw new RangeError('route must contain at least one point');
  if (!Number.isFinite(corridorM) || corridorM < 0) throw new RangeError('corridorM must be non-negative');

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const point of route) {
    if (!Number.isFinite(point.lat) || Math.abs(point.lat) > 90 || !Number.isFinite(point.lon)) {
      throw new RangeError('route points must use finite coordinates with latitude in [-90, 90]');
    }
    minLat = Math.min(minLat, point.lat);
    maxLat = Math.max(maxLat, point.lat);
    minLon = Math.min(minLon, point.lon);
    maxLon = Math.max(maxLon, point.lon);
  }

  const latPadding = (corridorM / EARTH_RADIUS_M) * RAD_TO_DEG;
  const south = Math.max(-90, minLat - latPadding);
  const north = Math.min(90, maxLat + latPadding);
  const maxAbsLat = Math.max(Math.abs(south), Math.abs(north));
  const cosine = Math.cos((maxAbsLat * Math.PI) / 180);
  const lonPadding = cosine < 1e-4 ? 180 : latPadding / cosine;
  const westUnwrapped = minLon - lonPadding;
  const eastUnwrapped = maxLon + lonPadding;

  if (eastUnwrapped - westUnwrapped >= 360) return { west: -180, south, east: 180, north };

  return {
    west: normalizeLongitude(westUnwrapped),
    south,
    east: normalizeLongitude(eastUnwrapped),
    north,
  };
}

function normalizeLongitude(lon: number): number {
  return ((lon + 180) % 360 + 360) % 360 - 180;
}

/** Structural place input shared with the route classifier; no database or app-state dependency. */
export interface ClassifiedPoi {
  id: string;
  name: string;
  lat: number;
  lon: number;
  side: PoiSide;
  distanceM: number;
  alongM?: number;
  source?: string;
}

export interface PoiFeatureProperties {
  /** MapLibre symbol layer label and accessible place name. */
  name: string;
  /** Classification and measurements used by the companion list and screen-reader labels. */
  side: PoiSide;
  distanceM: number;
  alongM?: number;
}

/**
 * Convert classified route places to fresh GeoJSON without changing the source rows.
 * Feature ids include source, database id and rounded coordinates so they stay stable across
 * renders and remain distinct when the two offline gazetteers reuse an id.
 */
export function poisToGeoJSON(places: readonly ClassifiedPoi[]): GeoJSON.FeatureCollection<GeoJSON.Point, PoiFeatureProperties> {
  const features: GeoJSON.Feature<GeoJSON.Point, PoiFeatureProperties>[] = [];

  for (const place of places) {
    if (
      !place.id.trim() ||
      !place.name.trim() ||
      !Number.isFinite(place.lat) ||
      !Number.isFinite(place.lon) ||
      Math.abs(place.lat) > 90 ||
      Math.abs(place.lon) > 180 ||
      !Number.isFinite(place.distanceM) ||
      place.distanceM < 0 ||
      (place.alongM !== undefined && (!Number.isFinite(place.alongM) || place.alongM < 0))
    ) {
      continue;
    }

    const source = place.source ? `${encodeURIComponent(place.source)}:` : '';
    const featureId = `poi:${source}${encodeURIComponent(place.id)}:${place.lat.toFixed(6)}:${place.lon.toFixed(6)}`;
    const properties: PoiFeatureProperties = {
      name: place.name.trim(),
      side: place.side,
      distanceM: place.distanceM,
      ...(place.alongM === undefined ? {} : { alongM: place.alongM }),
    };

    features.push({
      type: 'Feature',
      id: featureId,
      properties,
      geometry: { type: 'Point', coordinates: [place.lon, place.lat] },
    });
  }

  return { type: 'FeatureCollection', features };
}
