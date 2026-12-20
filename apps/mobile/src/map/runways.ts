import { runwayPolygon } from '@planar/shared';
import type { RunwayRow } from '@/db/airports';

const FT = 0.3048;
const DEFAULT_WIDTH_M = 45;

/** Paved runways as GeoJSON polygons (thresholds + width from OurAirports). */
export function runwaysToGeoJSON(rows: readonly RunwayRow[]): GeoJSON.FeatureCollection<GeoJSON.Polygon> {
  return {
    type: 'FeatureCollection',
    features: rows.map((r) => ({
      type: 'Feature',
      id: r.id,
      properties: { name: [r.le_ident, r.he_ident].filter(Boolean).join('/') },
      geometry: {
        type: 'Polygon',
        coordinates: [
          runwayPolygon(
            { lat: r.le_lat, lon: r.le_lon },
            { lat: r.he_lat, lon: r.he_lon },
            r.width_ft ? r.width_ft * FT : DEFAULT_WIDTH_M,
          ),
        ],
      },
    })),
  };
}
