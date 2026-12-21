/** GeoJSON for the offline route places drawn on the in-flight map. */
import type { PoiSide } from '@planar/flight-engine';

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
 * Feature ids include the optional source, the place id and rounded coordinates so they stay
 * stable across renders and remain distinct if two gazetteers reuse an id.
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
