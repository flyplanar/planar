import { Camera, GeoJSONSource, Layer, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { shortCity } from '@/db/cities';
import type { FlightRow } from '@/db/flights';
import { boundsTogether, frameBounds, type Bounds, type MapFrame } from '@/map/frame';
import { pathBounds, routeGeoJSON } from '@/map/route';
import { useBasemap } from '@/map/use-basemap';
import { routeOf } from '@/packs/manager';
import { routeColor } from '@/theme/brand';
import { useTheme } from '@/theme/use-theme';
import { withAlpha } from './flight-meta';
import { setSharedCamera, useMapSheetState } from './map-sheet-state';

/** Never more arcs than this on the hero map: it stays a glance, not a logbook. */
const MAX_ROUTES = 12;
/**
 * Share of the screen the map covers, a little more than the lowest sheet leaves visible. MapLibre
 * keeps the world over the whole view, so anything hidden under a sheet is latitude out of reach.
 */
const MAP_SHARE = 0.78;
const FADE = 72;
const PACKS = { world: null, corridor: null } as const;
/** Closest zoom chosen for a route; the bundled world map has no more detail beyond it. */
const MAX_FIT_ZOOM = 6;
/** Room for the airport labels beside the routes; city names need more than codes. */
const SIDE_MARGIN = { overview: 36, focused: 56 };

function routesData(flights: readonly FlightRow[], label: (ident: string, code: string) => string) {
  const lines: GeoJSON.Feature<GeoJSON.LineString>[] = [];
  // Airports in list order: the next flight's airports keep their labels when space runs out.
  const ends = new globalThis.Map<string, { lat: number; lon: number; label: string }>();
  const bounds: Bounds[] = [];
  for (const f of flights.slice(0, MAX_ROUTES)) {
    const path = routeOf(f);
    const feature = routeGeoJSON(path).features[0]!;
    lines.push({
      ...feature,
      properties: { id: f.id, color: routeColor(f.dep_code, f.arr_code) },
    });
    bounds.push(pathBounds(path));
    ends.set(f.dep_ident, { lat: f.dep_lat, lon: f.dep_lon, label: label(f.dep_ident, f.dep_code) });
    ends.set(f.arr_ident, { lat: f.arr_lat, lon: f.arr_lon, label: label(f.arr_ident, f.arr_code) });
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
        properties: { label: p.label, rank },
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
      })),
    } as GeoJSON.FeatureCollection<GeoJSON.Point>,
    bounds,
  };
}

/**
 * Interactive route map beneath the Flights sheets. It frames every route, or only the route of
 * the open flight, in the part left visible above the sheet; moving it by hand is never undone
 * until another flight is opened or closed, or the other tab was shown. A flat backdrop shows while the offline basemap loads,
 * or if it cannot. Labels never overlap: when two collide, one tries another side of its dot, then
 * gives way to the one of an earlier flight.
 */
export function FlightsMap({
  flights,
  focused,
  waiting,
  cities,
  visibleBottom,
  onOpen,
}: {
  flights: readonly FlightRow[];
  /** Open flight: the only route shown, with the names of its cities. */
  focused: FlightRow | null;
  /** The other tab with this map is the one on screen: stay where its camera is, to glide from there. Left out where the map belongs to one screen. */
  waiting?: boolean;
  cities: Record<string, string>;
  /** Top edge of the sheet, in points from the top of the map. */
  visibleBottom: number;
  /** A route was tapped. */
  onOpen: (flightId: string) => void;
}) {
  const { colors, scheme } = useTheme();
  const { top } = useSafeAreaInsets();
  const { width, height: screenHeight } = useWindowDimensions();
  const height = Math.round(screenHeight * MAP_SHARE);
  const reduceMotion = useReducedMotion();
  const { style: mapStyle } = useBasemap(PACKS);
  const cameraRef = useRef<CameraRef>(null);

  const data = useMemo(
    () =>
      focused
        ? routesData([focused], (ident, code) => (cities[ident] ? `${shortCity(cities[ident])}\n${code}` : code))
        : routesData(flights, (_, code) => code),
    [cities, flights, focused],
  );
  const frame = useMemo<MapFrame>(() => {
    const size = { width, height };
    const margin = focused ? SIDE_MARGIN.focused : SIDE_MARGIN.overview;
    const area = { top: top + 44, right: width - margin, bottom: visibleBottom - 44, left: margin };
    const bounds = boundsTogether(data.bounds, size, area);
    return bounds ? frameBounds(bounds, size, area, MAX_FIT_ZOOM) : { center: [10, 30], zoom: 0.8 };
  }, [data.bounds, focused, height, top, visibleBottom, width]);

  // A list reloaded with the same routes gives the same key: the camera then stays where it is.
  const key = `${frame.center.map((v) => v.toFixed(3)).join()},${frame.zoom.toFixed(3)}`;
  const shownKey = useRef<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const ready = mapStyle !== null;
  const empty = flights.length === 0;
  const sharedCamera = useMapSheetState((s) => s.camera);
  // Before the effect below, which then glides from here.
  useEffect(() => {
    if (!loaded || !sharedCamera || waiting === undefined || (!waiting && shownKey.current !== null)) return;
    shownKey.current = '';
    cameraRef.current?.jumpTo(sharedCamera);
  }, [loaded, sharedCamera, waiting]);
  useEffect(() => {
    if (!ready || waiting || shownKey.current === key) return;
    const first = shownKey.current === null;
    // The other tab was shown before this map was loaded: its camera comes first.
    if (first && sharedCamera && waiting === false) return;
    // Nothing to show: no reason to leave the place the other tab was showing.
    if (!first && empty) return;
    shownKey.current = key;
    if (waiting !== undefined) setSharedCamera(frame);
    if (first) return; // `initialViewState` already shows it.
    if (reduceMotion) cameraRef.current?.jumpTo(frame);
    else cameraRef.current?.easeTo({ ...frame, duration: 650, easing: 'ease' });
  }, [empty, frame, key, ready, reduceMotion, sharedCamera, waiting]);

  // The narrow edges left around a floating sheet below the map look like open sea.
  const sea = useMemo(() => {
    const paint = mapStyle?.layers.find((l) => l.id.endsWith('water') && l.type === 'fill')?.paint as { 'fill-color'?: unknown } | undefined;
    const color = paint?.['fill-color'];
    return typeof color === 'string' && /^#[\da-f]{6}$/i.test(color) ? color : colors.surfaceMuted;
  }, [colors.surfaceMuted, mapStyle]);
  // Light route hues (lime, amber) need a darker edge on the light basemap to stay readable.
  const casing = scheme === 'light' ? { color: colors.text, opacity: 0.28 } : { color: colors.background, opacity: 0.85 };

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: sea }]}>
      {mapStyle ? (
        <Map
          style={[styles.map, { height }]}
          mapStyle={mapStyle}
          logo={false}
          attribution={false}
          compass={false}
          onDidFinishLoadingMap={() => setLoaded(true)}
          onRegionDidChange={({ nativeEvent: { center, zoom, userInteraction } }) => {
            if (userInteraction && waiting === false) setSharedCamera({ center: [center[0], center[1]], zoom });
          }}
        >
          <Camera ref={cameraRef} initialViewState={frame} maxZoom={8} />
          <GeoJSONSource
            id="flights-routes"
            data={data.lines}
            onPress={(event) => {
              const id = event.nativeEvent.features[0]?.properties?.id;
              if (!focused && typeof id === 'string') onOpen(id);
            }}
          >
            <Layer
              id="flights-routes-casing"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': casing.color,
                'line-width': focused ? 8 : 5.5,
                'line-opacity': casing.opacity,
              }}
            />
            <Layer
              id="flights-routes-line"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{ 'line-color': ['get', 'color'], 'line-width': focused ? 5 : 3.5 }}
            />
          </GeoJSONSource>
          <GeoJSONSource id="flights-ends" data={data.ends}>
            <Layer
              id="flights-ends-dot"
              type="circle"
              paint={{
                'circle-radius': focused ? 6 : 4.5,
                'circle-color': colors.surface,
                'circle-stroke-color': colors.text,
                'circle-stroke-width': focused ? 2.5 : 1.75,
              }}
            />
            <Layer
              id="flights-ends-label"
              type="symbol"
              layout={{
                'text-field': ['get', 'label'],
                'text-font': ['noto-sans-medium'],
                'text-size': focused ? 15 : 13,
                'text-letter-spacing': 0.02,
                'text-line-height': 1.15,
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
                'text-halo-width': 1.75,
              }}
            />
          </GeoJSONSource>
        </Map>
      ) : null}
      <View
        pointerEvents="none"
        style={[styles.fade, { top: height - FADE, backgroundImage: `linear-gradient(180deg, ${withAlpha(sea, 0)}, ${sea})` }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  map: { position: 'absolute', top: 0, left: 0, right: 0 },
  fade: { position: 'absolute', left: 0, right: 0, height: FADE },
});
