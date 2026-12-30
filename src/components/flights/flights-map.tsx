import { Camera, GeoJSONSource, Images, Layer, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import type { FlightStatusReport, LatLon } from '@planar/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNow } from '@/components/flight/use-now';
import { endsOf, estimatedPosition, flightView, headingOf } from '@/components/flight/view';
import { MapButton } from '@/components/inflight/map-chrome';
import { shortCity } from '@/db/cities';
import type { FlightRow } from '@/db/flights';
import { splitRoute } from '@/map/aircraft-route';
import { AirportPlanLayers } from '@/map/airport-plan-layers';
import { boundsTogether, frameBounds, type Bounds, type MapFrame } from '@/map/frame';
import { pathBounds, routeGeoJSON } from '@/map/route';
import { useBasemap } from '@/map/use-basemap';
import { useDetailedMap } from '@/map/use-detailed-map';
import { routeOf } from '@/packs/manager';
import { useLiveFleet } from '@/providers/live-aircraft';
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
const MAP_IMAGES = { aircraft: { source: require('@/assets/map/aircraft.png'), sdf: true } };
/** Around the aircraft of the open flight. */
const AIRCRAFT_ZOOM = 5.5;
/** Puts the initial of a friend on the shoulder of the aircraft. */
const BADGE_OFFSET: [number, number] = [13, -13];
/** Closest zoom chosen for a route; the bundled world map has no more detail beyond it. */
const MAX_FIT_ZOOM = 6;
/** Room for the airport labels beside the routes; city names need more than codes. */
const SIDE_MARGIN = { overview: 36, focused: 56 };

interface Plane {
  at: LatLon & { heading: number };
  /** Placed by the timetable, not by a position. */
  estimated: boolean;
}

/** Whose flight it is, beside its aircraft. */
export interface MapBadge {
  initial: string;
  color: string;
}

function routesData(
  flights: readonly FlightRow[],
  label: (ident: string, code: string) => string,
  planes: Record<string, Plane>,
  badges: Record<string, MapBadge> | undefined,
) {
  const lines: GeoJSON.Feature<GeoJSON.LineString>[] = [];
  const aircraft: GeoJSON.Feature<GeoJSON.Point>[] = [];
  // Airports in list order: the next flight's airports keep their labels when space runs out.
  const ends = new globalThis.Map<string, { lat: number; lon: number; label: string }>();
  const bounds: Bounds[] = [];
  for (const f of flights.slice(0, MAX_ROUTES)) {
    const path = routeOf(f);
    const color = routeColor(f.dep_code, f.arr_code);
    const add = (part: readonly LatLon[], opacity: number) => lines.push({ ...routeGeoJSON(part).features[0]!, properties: { id: f.id, color, opacity } });
    const plane = planes[f.id];
    if (plane) {
      const { flown, left, at } = splitRoute({ lat: f.dep_lat, lon: f.dep_lon }, { lat: f.arr_lat, lon: f.arr_lon }, plane.at);
      add(left, 0.35);
      add(flown, 1);
      aircraft.push({
        type: 'Feature',
        properties: { id: f.id, heading: plane.at.heading, opacity: plane.estimated ? 0.5 : 1, ...badges?.[f.id] },
        geometry: { type: 'Point', coordinates: [at.lon, at.lat] },
      });
    } else add(path, 1);
    // Always the whole route: the camera does not follow every aircraft of a list.
    bounds.push(pathBounds(path));
    ends.set(f.dep_ident, { lat: f.dep_lat, lon: f.dep_lon, label: label(f.dep_ident, f.dep_code) });
    ends.set(f.arr_ident, { lat: f.arr_lat, lon: f.arr_lon, label: label(f.arr_ident, f.arr_code) });
  }
  return {
    lines: { type: 'FeatureCollection', features: lines } as GeoJSON.FeatureCollection<GeoJSON.LineString>,
    aircraft: { type: 'FeatureCollection', features: aircraft } as GeoJSON.FeatureCollection<GeoJSON.Point>,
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
 * until another flight is opened or closed, or the other tab was shown. An open flight whose aircraft
 * has a recent position is shown around it, and followed until the map is moved. A flat backdrop shows while the offline basemap loads,
 * or if it cannot. Labels never overlap: when two collide, one tries another side of its dot, then
 * gives way to the one of an earlier flight. Online it can be zoomed down to the gates of an airport.
 */
export function FlightsMap({
  flights,
  focused,
  reports,
  badges,
  waiting,
  cities,
  visibleBottom,
  onOpen,
}: {
  flights: readonly FlightRow[];
  /** Open flight: the only route shown, with the names of its cities. */
  focused: FlightRow | null;
  /** Statuses, by flight: with them the aircraft in the air are shown. */
  reports?: Record<string, FlightStatusReport | null>;
  /** Whose flights they are, by flight. */
  badges?: Record<string, MapBadge>;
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
  const { online, maxZoom, plans, onRegion } = useDetailedMap();
  const { style: mapStyle } = useBasemap({ detail: online });
  const cameraRef = useRef<CameraRef>(null);

  const { t } = useTranslation();
  const now = useNow();
  const fleet = useLiveFleet();
  const planes = useMemo(() => {
    const found: Record<string, Plane> = {};
    for (const flight of focused ? [focused] : flights.slice(0, MAX_ROUTES)) {
      const view = flightView(flight, reports?.[flight.id], fleet[flight.id]?.position ?? null, now);
      if (view.position && view.toGoM !== null) {
        found[flight.id] = { at: { ...view.position, heading: headingOf(view.position, endsOf(flight).to) }, estimated: false };
        continue;
      }
      // The open flight only shows an aircraft where it really is.
      const at = focused ? null : estimatedPosition(flight, view);
      if (at) found[flight.id] = { at, estimated: true };
    }
    return found;
  }, [fleet, flights, focused, now, reports]);

  const data = useMemo(
    () =>
      focused
        ? routesData([focused], (ident, code) => (cities[ident] ? `${shortCity(cities[ident])}\n${code}` : code), planes, badges)
        : routesData(flights, (_, code) => code, planes, badges),
    [badges, cities, flights, focused, planes],
  );
  const followed = focused ? (planes[focused.id]?.at ?? null) : null;
  // Moved by hand while a flight is open: it stays there until the user asks, or opens another one.
  const focusedId = focused?.id ?? null;
  const [moved, setMoved] = useState(false);
  const [seenId, setSeenId] = useState(focusedId);
  if (seenId !== focusedId) {
    setSeenId(focusedId);
    setMoved(false);
  }
  const frame = useMemo<MapFrame>(() => {
    const size = { width, height };
    const margin = focused ? SIDE_MARGIN.focused : SIDE_MARGIN.overview;
    const area = { top: top + 44, right: width - margin, bottom: visibleBottom - 44, left: margin };
    if (followed) return frameBounds([followed.lon, followed.lat, followed.lon, followed.lat], size, area, AIRCRAFT_ZOOM);
    const bounds = boundsTogether(data.bounds, size, area);
    return bounds ? frameBounds(bounds, size, area, MAX_FIT_ZOOM) : { center: [10, 30], zoom: 0.8 };
  }, [data.bounds, focused, followed, height, top, visibleBottom, width]);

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
    if (!ready || waiting || moved || shownKey.current === key) return;
    const first = shownKey.current === null;
    // The other tab was shown before this map was loaded: its camera comes first.
    if (first && sharedCamera && waiting === false) return;
    // Nothing to show: no reason to leave the place the other tab was showing.
    if (!first && empty) return;
    // Too early for the camera to move: what came after the first frame waits.
    if (!first && !loaded) return;
    shownKey.current = key;
    if (waiting !== undefined) setSharedCamera(frame);
    if (first) return; // `initialViewState` already shows it.
    if (reduceMotion) cameraRef.current?.jumpTo(frame);
    else cameraRef.current?.easeTo({ ...frame, duration: 650, easing: 'ease' });
  }, [empty, frame, key, loaded, moved, ready, reduceMotion, sharedCamera, waiting]);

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
          attribution
          attributionPosition={{ top: 4, left: 12 }}
          tintColor={colors.textMuted}
          compass={false}
          onDidFinishLoadingMap={() => setLoaded(true)}
          onRegionDidChange={({ nativeEvent: { center, zoom, userInteraction } }) => {
            onRegion({ center, zoom });
            if (userInteraction && focused) setMoved(true);
            if (userInteraction && waiting === false) setSharedCamera({ center: [center[0], center[1]], zoom });
          }}
        >
          <Camera ref={cameraRef} initialViewState={frame} maxZoom={maxZoom} />
          <Images images={MAP_IMAGES} />
          <AirportPlanLayers plans={plans} />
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
                'line-opacity': ['*', ['get', 'opacity'], casing.opacity],
              }}
            />
            <Layer
              id="flights-routes-line"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{ 'line-color': ['get', 'color'], 'line-width': focused ? 5 : 3.5, 'line-opacity': ['get', 'opacity'] }}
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
          <GeoJSONSource
            id="flights-aircraft"
            data={data.aircraft}
            onPress={(event) => {
              const id = event.nativeEvent.features[0]?.properties?.id;
              if (!focused && typeof id === 'string') onOpen(id);
            }}
          >
            <Layer
              id="flights-aircraft-icon"
              type="symbol"
              layout={{
                'icon-image': 'aircraft',
                'icon-size': focused ? 0.75 : 0.55,
                'icon-rotate': ['get', 'heading'],
                'icon-rotation-alignment': 'map',
                'icon-allow-overlap': true,
                'icon-ignore-placement': true,
              }}
              paint={{ 'icon-color': colors.text, 'icon-halo-color': colors.background, 'icon-halo-width': 2, 'icon-opacity': ['get', 'opacity'] }}
            />
            <Layer
              id="flights-aircraft-badge"
              type="circle"
              filter={['has', 'initial']}
              paint={{
                'circle-radius': 8.5,
                'circle-color': ['get', 'color'],
                'circle-stroke-color': '#FFFFFF',
                'circle-stroke-width': 1.5,
                'circle-translate': BADGE_OFFSET,
                'circle-opacity': ['get', 'opacity'],
                'circle-stroke-opacity': ['get', 'opacity'],
              }}
            />
            <Layer
              id="flights-aircraft-initial"
              type="symbol"
              filter={['has', 'initial']}
              layout={{ 'text-field': ['get', 'initial'], 'text-font': ['noto-sans-medium'], 'text-size': 11, 'text-allow-overlap': true, 'text-ignore-placement': true }}
              paint={{ 'text-color': '#FFFFFF', 'text-translate': BADGE_OFFSET }}
            />
          </GeoJSONSource>
        </Map>
      ) : null}
      <View
        pointerEvents="none"
        style={[styles.fade, { top: height - FADE, backgroundImage: `linear-gradient(180deg, ${withAlpha(sea, 0)}, ${sea})` }]}
      />
      {focused && moved ? (
        <MapButton
          symbol="location"
          fallback="◎"
          label={t('phase.recentre')}
          onPress={() => {
            // The camera is no longer where the last frame put it.
            shownKey.current = '';
            setMoved(false);
          }}
          style={[styles.recentre, { top: visibleBottom - 60 }]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  recentre: { position: 'absolute', right: 16 },
  map: { position: 'absolute', top: 0, left: 0, right: 0 },
  fade: { position: 'absolute', left: 0, right: 0, height: FADE },
});
