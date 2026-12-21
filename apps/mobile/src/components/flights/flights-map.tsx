import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { FlightRow } from '@/db/flights';
import { pathBounds, routeGeoJSON } from '@/map/route';
import { useBasemap } from '@/map/use-basemap';
import { routeOf } from '@/packs/manager';
import { routeColor } from '@/theme/brand';
import { useTheme } from '@/theme/use-theme';

/** Never more arcs than this on the hero map: it stays a glance, not a logbook. */
const MAX_ROUTES = 12;
const PACKS = { world: null, corridor: null } as const;

function routesData(flights: readonly FlightRow[]) {
  const lines: GeoJSON.Feature<GeoJSON.LineString>[] = [];
  // Airports in list order: the next flight's airports keep their labels when space runs out.
  const ends = new globalThis.Map<string, { lat: number; lon: number; code: string }>();
  let bounds: [number, number, number, number] | null = null;
  for (const f of flights.slice(0, MAX_ROUTES)) {
    const path = routeOf(f);
    const feature = routeGeoJSON(path).features[0]!;
    lines.push({
      ...feature,
      properties: { color: routeColor(f.dep_code, f.arr_code) },
    });
    const [w, s, e, n] = pathBounds(path);
    bounds = bounds ? [Math.min(bounds[0], w), Math.min(bounds[1], s), Math.max(bounds[2], e), Math.max(bounds[3], n)] : [w, s, e, n];
    ends.set(f.dep_ident, { lat: f.dep_lat, lon: f.dep_lon, code: f.dep_code });
    ends.set(f.arr_ident, { lat: f.arr_lat, lon: f.arr_lon, code: f.arr_code });
  }
  return {
    lines: {
      type: 'FeatureCollection',
      features: lines,
    } as GeoJSON.FeatureCollection<GeoJSON.LineString>,
    ends: {
      type: 'FeatureCollection',
      features: [...ends.values()].map((p, rank) => ({
        type: 'Feature',
        properties: { code: p.code, rank },
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
      })),
    } as GeoJSON.FeatureCollection<GeoJSON.Point>,
    bounds,
  };
}

/**
 * Interactive route map beneath the Flights sheet. The camera keeps routes within the part of
 * the map that remains visible above the expanded sheet. A flat backdrop shows while the
 * offline basemap loads, or if it cannot. Airport codes never overlap: when two collide, the
 * label tries another side of its dot, then gives way to the one of an earlier flight.
 */
export function FlightsMap({
  flights,
  bottomInset,
  muted,
  style,
}: {
  flights: readonly FlightRow[];
  /** Height hidden under the sheet's rounded top, kept clear of the arcs. */
  bottomInset: number;
  /** Past routes shown when nothing is planned: softer lines. */
  muted?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const { top } = useSafeAreaInsets();
  const { style: mapStyle } = useBasemap(PACKS);
  const data = useMemo(() => routesData(flights), [flights]);
  // Measured height: before layout (or on a short map) fixed paddings would exceed the map and
  // MapLibre could not fit the bounds; keep them within a share of the real height.
  const [height, setHeight] = useState(0);
  const padding = {
    top: Math.min(top + 40, height * 0.35),
    right: 48,
    bottom: Math.min(bottomInset + 32, height * 0.72),
    left: 48,
  };

  return (
    <View
      style={[styles.hero, { backgroundColor: colors.surfaceMuted }, style]}
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
    >
      {mapStyle && height > 0 ? (
        <Map
          style={StyleSheet.absoluteFill}
          mapStyle={mapStyle}
          logo={false}
          attribution={false}
          compass={false}
        >
          {data.bounds ? (
            <Camera bounds={data.bounds} padding={padding} maxZoom={6} duration={400} />
          ) : (
            <Camera center={[10, 35]} zoom={0.6} padding={padding} />
          )}
          <GeoJSONSource id="flights-routes" data={data.lines}>
            <Layer
              id="flights-routes-glow"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': ['get', 'color'],
                'line-width': 8,
                'line-opacity': muted ? 0.06 : 0.18,
                'line-blur': 4,
              }}
            />
            <Layer
              id="flights-routes-line"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': ['get', 'color'],
                'line-width': muted ? 2 : 3.5,
                'line-opacity': muted ? 0.55 : 1,
              }}
            />
          </GeoJSONSource>
          <GeoJSONSource id="flights-ends" data={data.ends}>
            <Layer
              id="flights-ends-dot"
              type="circle"
              paint={{
                'circle-radius': 4.5,
                'circle-color': colors.surface,
                'circle-stroke-color': colors.text,
                'circle-stroke-width': 1.75,
              }}
            />
            <Layer
              id="flights-ends-label"
              type="symbol"
              layout={{
                'text-field': ['get', 'code'],
                'text-font': ['noto-sans-medium'],
                'text-size': 13,
                'text-letter-spacing': 0.04,
                'text-variable-anchor': ['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'],
                'text-radial-offset': 0.75,
                'text-justify': 'auto',
                'text-padding': 3,
                'text-allow-overlap': false,
                'text-ignore-placement': false,
                'symbol-sort-key': ['get', 'rank'],
              }}
              paint={{
                'text-color': colors.text,
                'text-halo-color': colors.background,
                'text-halo-width': 1.5,
              }}
            />
          </GeoJSONSource>
        </Map>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { overflow: 'hidden' },
});
