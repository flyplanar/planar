import { Camera, GeoJSONSource, Images, Layer, Map, type CameraRef } from '@maplibre/maplibre-react-native';
import { circleRing, deadReckon, estimateArrival, pressureAltitudeM, routeProgress } from '@planar/flight-engine';
import type { RoutePoi } from '@planar/flight-engine';
import {
  ADSB_CORRELATION_MAX_AGE_SECONDS,
  correlateGpsAdsbPosition,
  convertAltitude,
  convertSpeed,
  departureInstantOf,
  flightPhase,
  initialBearingDeg,
  localDateString,
  unwrapLongitudes,
  type FlightStatusReport,
} from '@planar/shared';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { countdownLabel } from '@/components/flights/flight-meta';
import { formatKm } from '@/components/format';
import { InflightGlyph } from '@/components/inflight/glyph';
import { MapButton } from '@/components/inflight/map-chrome';
import { OverflightList } from '@/components/inflight/overflight-list';
import { InflightStandby } from '@/components/inflight/standby';
import { StatusPanel, type PanelNotice, type PanelStatusTone, type PanelValue } from '@/components/inflight/status-panel';
import { ViewSwitch } from '@/components/inflight/view-switch';
import { PFD } from '@/components/pfd/instruments';
import { PfdView, type PfdData } from '@/components/pfd/pfd-view';
import { TabBarAnchor } from '@/components/tab-bar-anchor';
import { AppText } from '@/components/ui';
import { getPavedRunways } from '@/db/airports';
import { getFlightStatus } from '@/db/flight-status';
import { getFlight, listFlights, type FlightRow } from '@/db/flights';
import { DEBUG_TOOLS } from '@/debug';
import { AirportPlanLayers, useAirportPlans } from '@/map/airport-plan-layers';
import { followZoom } from '@/map/follow-zoom';
import { poisToGeoJSON } from '@/map/pois';
import { endpointsGeoJSON, pathBounds, routeGeoJSON } from '@/map/route';
import { runwaysToGeoJSON } from '@/map/runways';
import { useBasemap } from '@/map/use-basemap';
import { useCurrentAircraft } from '@/providers/current-aircraft';
import { loadFlightPois } from '@/packs/pois';
import { flightPackStatus, packTileUrl, routeOf } from '@/packs/manager';
import { usePrepareState } from '@/packs/store';
import { trackPointAgl } from '@/packs/terrain';
import { useSettings } from '@/settings/store';
import { useDisplayFlightNumber } from '@/components/flights/use-display-flight-number';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { acquireBarometer } from '@/tracking/barometer';
import { startTracking, stopTracking } from '@/tracking/controller';
import { cycleSpeedup, startSimulation } from '@/tracking/simulator';
import { useTracking } from '@/tracking/store';

/** Aircraft seen from above, nose to the north; a distance field, so the map can colour it. */
const MAP_IMAGES = { aircraft: { source: require('@/assets/map/aircraft.png'), sdf: true } };
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
/** Places shown on the map and in the list: those within this distance along the route of the aircraft. */
const POI_NEARBY_WINDOW_M = 200_000;
const POI_MAP_LIMIT = 20;
const POI_LIST_LIMIT = 3;

function useRunways(): GeoJSON.FeatureCollection {
  const [data, setData] = useState<GeoJSON.FeatureCollection>(EMPTY);
  useEffect(() => {
    getPavedRunways()
      .then((rows) => setData(runwaysToGeoJSON(rows)))
      .catch(() => undefined);
  }, []);
  return data;
}

/** Next flight that is not over yet (same rule as the Flights tab), with its stored status. */
async function nextOpenFlight(): Promise<{ flight: FlightRow; report: FlightStatusReport | null } | null> {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const { upcoming } = await listFlights(localDateString(yesterday));
  const withReports = await Promise.all(
    upcoming.map(async (flight) => ({ flight, report: await getFlightStatus(flight.id).catch(() => null) })),
  );
  const open = withReports
    .filter(({ flight, report }) => flightPhase(flight, report, now) !== 'over')
    .sort(
      (a, b) =>
        a.flight.departure_date.localeCompare(b.flight.departure_date) ||
        (departureInstantOf(a.flight, a.report) ?? Number.MAX_SAFE_INTEGER) - (departureInstantOf(b.flight, b.report) ?? Number.MAX_SAFE_INTEGER),
    );
  return open[0] ?? null;
}

/** The flight shown here: the one being tracked, else the next flight that is not over. */
function useFollowedFlight(): {
  flight: FlightRow | null;
  report: FlightStatusReport | null;
  packs: { world: string | null; corridor: string | null };
} {
  const trackedId = useTracking((s) => s.flightId);
  const [flight, setFlight] = useState<FlightRow | null>(null);
  const [report, setReport] = useState<FlightStatusReport | null>(null);
  const [packs, setPacks] = useState<{ world: string | null; corridor: string | null }>({ world: null, corridor: null });

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        const next = trackedId ? null : await nextOpenFlight();
        const f = trackedId ? await getFlight(trackedId) : next?.flight ?? null;
        if (!active) return;
        setFlight(f);
        setReport(next?.report ?? null);
        const status = f ? await flightPackStatus(f.id) : null;
        if (!active) return;
        setPacks({
          world: status?.world ? packTileUrl(status.world) : null,
          corridor: status?.corridor ? packTileUrl(status.corridor) : null,
        });
      })();
      return () => {
        active = false;
      };
    }, [trackedId]),
  );
  return { flight, report, packs };
}

export default function InFlightScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { flight, report, packs } = useFollowedFlight();
  const prepare = usePrepareState(flight?.id ?? '');
  const [loadedPois, setLoadedPois] = useState<{ flightId: string; features: RoutePoi[] } | null>(null);
  useEffect(() => {
    let active = true;
    const flightId = flight?.id;
    if (!flightId) return;
    void loadFlightPois(flightId).then((features) => active && setLoadedPois({ flightId, features }));
    return () => {
      active = false;
    };
  }, [flight?.id, prepare.phase]);
  const flightPois = useMemo(
    () => (loadedPois && loadedPois.flightId === flight?.id ? loadedPois.features : []),
    [loadedPois, flight?.id],
  );
  const { style, error: mapError } = useBasemap(packs);
  const runways = useRunways();
  const plans = useAirportPlans(flight ? [flight.dep_ident, flight.arr_ident] : []);
  const { speedUnit, altitudeUnit, verticalSpeedUnit, inflightView: view, setInflightView } = useSettings();
  const { status, mode, speedup, error, points, last, pressureHpa, satellitesInView, satellitesUsedInFix, meanCn0DbHz } = useTracking();
  const aircraftState = useCurrentAircraft(flight, status === 'tracking' && mode === 'gnss');
  const adsbAircraft = status === 'tracking' && mode === 'gnss' ? aircraftState.aircraft : null;

  // Live cabin pressure while this screen is visible, even before tracking starts.
  useFocusEffect(
    useCallback(() => {
      let release: (() => void) | undefined;
      let active = true;
      void acquireBarometer().then((r) => (active ? (release = r) : r()));
      return () => {
        active = false;
        release?.();
      };
    }, []),
  );

  const nf = useMemo(() => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 }), [i18n.language]);
  const nf1 = useMemo(() => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }), [i18n.language]);
  const timeFmt = useMemo(() => new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' }), [i18n.language]);

  // Clock for dead reckoning: re-evaluated every 5 s while tracking.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (status !== 'tracking') return;
    const id = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(id);
  }, [status]);
  const estimate = status === 'tracking' && mode === 'gnss' ? deadReckon(last, now) : null;
  const here = estimate ?? last;
  const adsbAgeSeconds = adsbAircraft
    ? Math.max(0, (adsbAircraft.positionAgeSeconds ?? 0) + (now - adsbAircraft.fetchedAt) / 1000)
    : null;
  const adsbPositionFresh = adsbAgeSeconds !== null && adsbAgeSeconds <= ADSB_CORRELATION_MAX_AGE_SECONDS;
  const adsbCorrelation = last && adsbAircraft ? correlateGpsAdsbPosition(last, adsbAircraft, now) : null;

  const route = useMemo(() => (flight ? routeOf(flight) : null), [flight]);
  const trackLine = useMemo<GeoJSON.FeatureCollection>(
    () =>
      points.length < 2
        ? EMPTY
        : {
            type: 'FeatureCollection',
            features: [
              { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: unwrapLongitudes(points).map((p) => [p.lon, p.lat]) } },
            ],
          },
    [points],
  );
  // Parked or too slow to have a course: keep the last one known, else point along the route.
  const heading = useMemo(
    () =>
      points.findLast((p) => p.trackDeg !== null)?.trackDeg ??
      (flight ? initialBearingDeg({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon }) : 0),
    [points, flight],
  );
  const position = useMemo<GeoJSON.FeatureCollection>(
    () =>
      here
        ? {
            type: 'FeatureCollection',
            features: [{ type: 'Feature', properties: { heading }, geometry: { type: 'Point', coordinates: [here.lon, here.lat] } }],
          }
        : EMPTY,
    [here, heading],
  );
  const adsbPosition = useMemo<GeoJSON.FeatureCollection>(
    () =>
      adsbAircraft && adsbPositionFresh
        ? {
            type: 'FeatureCollection',
            features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [adsbAircraft.longitude, adsbAircraft.latitude] } }],
          }
        : EMPTY,
    [adsbAircraft, adsbPositionFresh],
  );
  const uncertainty = useMemo<GeoJSON.FeatureCollection>(
    () =>
      estimate
        ? {
            type: 'FeatureCollection',
            features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circleRing(estimate, estimate.uncertaintyM)] } }],
          }
        : EMPTY,
    [estimate],
  );

  const progress =
    flight && here
      ? routeProgress({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon }, here)
      : null;
  const currentAlongM = progress?.alongM ?? 0;
  // Nearest places to the aircraft along the route, from the flight's offline POI pack.
  const visiblePois = flightPois
    .filter((poi) => Math.abs(poi.alongM - currentAlongM) <= POI_NEARBY_WINDOW_M)
    .sort((a, b) => Math.abs(a.alongM - currentAlongM) - Math.abs(b.alongM - currentAlongM) || a.distanceM - b.distanceM)
    .slice(0, POI_MAP_LIMIT);
  const poiGeoJSON = poisToGeoJSON(visiblePois);
  const overflightItems = visiblePois.slice(0, POI_LIST_LIMIT).map((poi) => ({
    id: poi.id,
    name: poi.name,
    side: poi.side,
    sideLabel: t(`inflight.poiSide.${poi.side}`),
    distanceLabel: t('inflight.poiDistance', { distance: formatKm(poi.distanceM, i18n.language) }),
  }));
  const eta = progress && last ? estimateArrival(estimate ? now : last.t, progress.toGoM, last.groundSpeedMps) : null;
  const cabinAltM = pressureHpa && mode !== 'simulation' ? pressureAltitudeM(pressureHpa) : null;
  const aglM = flight && last ? trackPointAgl(last, flight.id) : null;
  const tracking = status === 'tracking';
  const simulating = tracking && mode === 'simulation';
  const routeBounds = useMemo(() => (route ? pathBounds(route) : null), [route]);
  const recent = useMemo(() => points.slice(-30), [points]);
  const pfdData: PfdData = {
    last,
    recent,
    estimate,
    simulating,
    speedUnit,
    altitudeUnit,
    verticalSpeedUnit,
    eta: eta ? timeFmt.format(eta) : null,
    toGo: progress ? formatKm(progress.toGoM, i18n.language) : null,
    aglM,
    satellitesInView,
    satellitesUsedInFix,
    meanCn0DbHz,
  };

  // Measured chrome, so the map camera and the instruments keep clear of the floating controls.
  const [switchRowH, setSwitchRowH] = useState(44);
  const [panelBlockH, setPanelBlockH] = useState(() => insets.bottom + 200);
  const onSwitchRowLayout = (e: LayoutChangeEvent) => setSwitchRowH(Math.round(e.nativeEvent.layout.height));
  const onPanelBlockLayout = (e: LayoutChangeEvent) => setPanelBlockH(Math.round(e.nativeEvent.layout.height));

  const pfdWidth = width - 2 * spacing.md;
  // What is left between the view switch and the panel for the attitude and tapes.
  const pfdHeight = height - insets.top - spacing.xs - switchRowH - spacing.sm - panelBlockH - spacing.sm - PFD_CHROME_H;

  // Map framing: each tracked flight starts by following the aircraft. Moving the map by hand
  // leaves it there until the button is used again.
  const cameraRef = useRef<CameraRef>(null);
  const trackId = useTracking((s) => s.trackId);
  const [chosen, setChosen] = useState<{ trackId: string | null; framing: 'route' | 'follow' | 'free' } | null>(null);
  const framing = chosen && chosen.trackId === trackId ? chosen.framing : 'follow';
  const setFraming = (value: 'route' | 'follow' | 'free') => setChosen({ trackId, framing: value });
  const canFollow = tracking && !!here;
  const following = framing === 'follow' && canFollow;
  const cameraPadding = {
    top: insets.top + spacing.xs + switchRowH + spacing.lg,
    // Wide sides leave room for the airport labels drawn beside the end points.
    right: spacing.xxl * 2,
    bottom: panelBlockH + spacing.lg,
    left: spacing.xxl * 2,
  };
  const initialView = routeBounds
    ? { bounds: routeBounds, padding: cameraPadding }
    : { center: [2.35, 48.85] as [number, number], zoom: 3 };
  const cameraStop =
    following && here
      ? {
          center: [here.lon, here.lat] as [number, number],
          zoom: followZoom(
            here,
            last?.groundSpeedMps ?? null,
            flight ? [{ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon }] : [],
            Math.min(width / 2 - spacing.lg, (height - cameraPadding.top - cameraPadding.bottom) / 2),
          ),
          padding: cameraPadding,
          // One fix a second: each move lasts until the next one, at a constant pace.
          duration: 1000,
          easing: 'linear' as const,
        }
      : routeBounds && framing !== 'free'
        ? { bounds: routeBounds, padding: cameraPadding, duration: 600 }
        : {};
  const onFramingPress = () => {
    if (following) setFraming('route');
    else if (canFollow) setFraming('follow');
    else if (routeBounds) {
      setFraming('route');
      cameraRef.current?.fitBounds(routeBounds, { padding: cameraPadding, duration: 600 });
    }
  };

  const altUnit = t(`units.${altitudeUnit}`);
  const aglLabel = aglM !== null ? `${t('inflight.agl')} ${nf.format(convertAltitude(Math.max(0, aglM), altitudeUnit))} ${altUnit}` : undefined;
  const values: PanelValue[] = [];
  if (view === 'map') {
    if (last?.groundSpeedMps != null)
      values.push({ key: 'gs', label: t('inflight.groundSpeed'), value: nf.format(convertSpeed(last.groundSpeedMps, speedUnit)), unit: t(`units.${speedUnit}`) });
    // "+ 0" turns the -0 of an aircraft on the ground into 0.
    if (last?.altGnssM != null)
      values.push({ key: 'alt', label: t('inflight.altitudeShort'), value: nf.format(Math.round(convertAltitude(last.altGnssM, altitudeUnit)) + 0), unit: altUnit, detail: aglLabel });
    else if (aglM !== null)
      values.push({ key: 'agl', label: t('inflight.agl'), value: nf.format(convertAltitude(Math.max(0, aglM), altitudeUnit)), unit: altUnit });
    if (progress) values.push({ key: 'togo', label: t('inflight.toGo'), value: formatKm(progress.toGoM, i18n.language) });
    if (eta) values.push({ key: 'eta', label: t('inflight.eta'), value: timeFmt.format(eta) });
    if (mode === 'gnss' && adsbCorrelation?.fresh)
      values.push({ key: 'adsb', label: t('inflight.gpsAdsb'), value: formatKm(adsbCorrelation.separationM, i18n.language) });
  } else {
    if (cabinAltM !== null)
      values.push({ key: 'cabin', label: t('inflight.cabin'), value: nf.format(convertAltitude(cabinAltM, altitudeUnit)), unit: altUnit });
    if (pressureHpa && !simulating) values.push({ key: 'pressure', label: t('inflight.pressure'), value: nf1.format(pressureHpa), unit: 'hPa' });
    if (last?.horizontalAccuracyM != null)
      values.push({ key: 'accuracy', label: t('inflight.accuracy'), value: `±${nf.format(last.horizontalAccuracyM)}`, unit: 'm' });
  }

  const notices: PanelNotice[] = [];
  if (progress && Math.abs(progress.crossTrackM) > 50_000)
    notices.push({ key: 'offRoute', tone: 'warning', text: t('inflight.offRoute', { km: nf.format(Math.abs(progress.crossTrackM) / 1000) }) });
  if (tracking && !last && !simulating) notices.push({ key: 'window', tone: 'muted', text: t('inflight.windowTip') });
  if (mode === 'gnss' && adsbPositionFresh) notices.push({ key: 'adsbAttribution', tone: 'muted', text: t('inflight.adsbAttribution') });
  if (!flight && !tracking) notices.push({ key: 'noFlight', tone: 'muted', text: t('inflight.noFlight') });
  if (error) notices.push({ key: 'error', tone: 'danger', text: error });

  const statusTone: PanelStatusTone = simulating ? 'simulation' : estimate ? 'estimated' : last ? 'live' : 'waiting';
  const displayNumber = useDisplayFlightNumber(flight);
  const statusLabel = simulating
    ? t('inflight.simulation')
    : estimate
      ? t('inflight.estimatedFor', { min: nf.format(estimate.ageS / 60), km: nf.format(estimate.uncertaintyM / 1000) })
      : last
        ? t('inflight.gnss')
        : t('inflight.noFix');

  if (status === 'idle' && !error) {
    const simulate = DEBUG_TOOLS && flight
      ? [{ label: t('inflight.simulateShort'), systemImage: 'play.circle', fallback: '▶', testID: 'start-flight-simulation', onPress: () => void startSimulation(flight) }]
      : [];
    return flight ? (
      <InflightStandby
        title={t('inflight.standby.nextTitle', { flight: displayNumber ?? `${flight.dep_code} → ${flight.arr_code}` })}
        description={[
          `${flight.dep_code} → ${flight.arr_code} · ${countdownLabel(flight, report, new Date(now), t)}`,
          packs.corridor ? t('inflight.standby.mapsReady') : t('inflight.standby.mapsMissing'),
          t('inflight.standby.startHint'),
        ].join('\n\n')}
        systemImage="airplane.departure"
        primary={{ label: t('inflight.start'), systemImage: 'location.fill', fallback: '◎', testID: 'toggle-flight-tracking', onPress: () => void startTracking(flight.id) }}
        secondary={[
          { label: t('inflight.standby.openFlight'), systemImage: 'info.circle', fallback: 'i', onPress: () => router.push({ pathname: '/flight/[id]', params: { id: flight.id } }) },
          ...simulate,
        ]}
      />
    ) : (
      <InflightStandby
        title={t('inflight.standby.emptyTitle')}
        description={t('inflight.standby.emptyBody')}
        systemImage="airplane"
        primary={{ label: t('flights.add'), systemImage: 'plus', fallback: '+', testID: 'flight-add', onPress: () => router.push('/add') }}
        secondary={[{ label: t('inflight.standby.trackWithout'), systemImage: 'location', fallback: '◎', testID: 'toggle-flight-tracking', onPress: () => void startTracking(null) }]}
      />
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: view === 'pfd' ? PFD.bg : colors.background }]}>
      <TabBarAnchor />
      {view === 'map' && style ? (
        <Map
          style={StyleSheet.absoluteFill}
          mapStyle={style}
          logo={false}
          attribution
          // Offsets count from the bottom safe area, which the panel height already includes.
          attributionPosition={{ bottom: panelBlockH - insets.bottom + spacing.sm, right: spacing.lg }}
          compass={false}
          onRegionWillChange={(e) => {
            if (e.nativeEvent.userInteraction && framing !== 'free') setFraming('free');
          }}
        >
          <Camera ref={cameraRef} initialViewState={initialView} {...cameraStop} />
          <Images images={MAP_IMAGES} />
          <GeoJSONSource id="runways" data={runways}>
            <Layer id="runways-fill" type="fill" minzoom={8} paint={{ 'fill-color': colors.textMuted, 'fill-opacity': 0.85 }} />
          </GeoJSONSource>
          <AirportPlanLayers plans={plans} />
          <GeoJSONSource id="route" data={route ? routeGeoJSON(route) : EMPTY}>
            <Layer
              id="route-line"
              type="line"
              layout={{ 'line-cap': 'round' }}
              paint={{ 'line-color': colors.textMuted, 'line-width': 2, 'line-dasharray': [2, 1.5] }}
            />
          </GeoJSONSource>
          <GeoJSONSource
            id="ends"
            data={
              flight
                ? endpointsGeoJSON([
                    { lat: flight.dep_lat, lon: flight.dep_lon, code: flight.dep_code },
                    { lat: flight.arr_lat, lon: flight.arr_lon, code: flight.arr_code },
                  ])
                : EMPTY
            }
          >
            <Layer
              id="ends-label"
              type="symbol"
              layout={{ 'text-field': ['get', 'code'], 'text-font': ['noto-sans-medium'], 'text-size': 13 }}
              paint={{ 'text-color': colors.text, 'text-halo-color': colors.background, 'text-halo-width': 1.5 }}
            />
          </GeoJSONSource>
          <GeoJSONSource id="overflight-places" data={poiGeoJSON}>
            <Layer
              id="overflight-place-circles"
              type="circle"
              minzoom={4}
              paint={{ 'circle-radius': 3.5, 'circle-color': colors.accent, 'circle-stroke-color': colors.background, 'circle-stroke-width': 1.5 }}
            />
            <Layer
              id="overflight-place-labels"
              type="symbol"
              minzoom={4}
              layout={{ 'text-field': ['get', 'name'], 'text-font': ['noto-sans-medium'], 'text-size': 11, 'text-offset': [0, 1.1], 'text-max-width': 10 }}
              paint={{ 'text-color': colors.text, 'text-halo-color': colors.background, 'text-halo-width': 1.25 }}
            />
          </GeoJSONSource>
          <GeoJSONSource id="track" data={trackLine}>
            <Layer
              id="track-line"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{ 'line-color': simulating ? colors.estimated : colors.accent, 'line-width': 3 }}
            />
          </GeoJSONSource>
          <GeoJSONSource id="uncertainty" data={uncertainty}>
            <Layer id="uncertainty-fill" type="fill" paint={{ 'fill-color': colors.estimated, 'fill-opacity': 0.15 }} />
            <Layer id="uncertainty-line" type="line" paint={{ 'line-color': colors.estimated, 'line-width': 1 }} />
          </GeoJSONSource>
          <GeoJSONSource id="adsb-position" data={adsbPosition}>
            <Layer
              id="adsb-position-dot"
              type="circle"
              paint={{
                'circle-radius': 5,
                'circle-color': colors.warning,
                'circle-stroke-color': colors.surface,
                'circle-stroke-width': 2,
              }}
            />
          </GeoJSONSource>
          <GeoJSONSource id="position" data={position}>
            <Layer
              id="position-aircraft"
              type="symbol"
              layout={{
                'icon-image': 'aircraft',
                'icon-rotate': ['get', 'heading'],
                'icon-rotation-alignment': 'map',
                'icon-allow-overlap': true,
                'icon-ignore-placement': true,
              }}
              paint={{
                'icon-color': simulating || estimate ? colors.estimated : colors.accent,
                'icon-halo-color': colors.surface,
                'icon-halo-width': 2,
              }}
            />
          </GeoJSONSource>
        </Map>
      ) : view === 'map' ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.center,
            { paddingTop: insets.top + switchRowH, paddingBottom: panelBlockH },
          ]}
        >
          {mapError ? (
            <>
              <InflightGlyph name="map" fallback="!" size={36} color={colors.textMuted} />
              <AppText muted style={styles.centerText}>
                {t('inflight.mapError', { message: mapError })}
              </AppText>
            </>
          ) : (
            <>
              <ActivityIndicator color={colors.textMuted} />
              <AppText muted style={styles.centerText}>
                {t('inflight.mapLoading')}
              </AppText>
            </>
          )}
        </View>
      ) : null}

      <View style={[styles.top, { paddingTop: insets.top + spacing.xs }]} pointerEvents="box-none">
        <View style={styles.switchRow} onLayout={onSwitchRowLayout} pointerEvents="box-none">
          <View style={styles.side} />
          <ViewSwitch
            value={view}
            labels={{ pfd: t('inflight.views.pfd'), map: t('inflight.views.map') }}
            accessibilityLabel={t('inflight.viewSwitch')}
            onChange={setInflightView}
          />
          <View style={styles.side}>
            {view === 'map' && routeBounds ? (
              <MapButton
                symbol={following || !canFollow ? 'map' : 'location'}
                fallback={following || !canFollow ? '⤢' : '◎'}
                label={following || !canFollow ? t('inflight.showRoute') : t('inflight.followAircraft')}
                onPress={onFramingPress}
              />
            ) : null}
          </View>
        </View>
        {view === 'pfd' ? <PfdView width={pfdWidth} height={pfdHeight} data={pfdData} /> : null}
      </View>

      {/* The bottom safe-area inset already includes the floating tab bar: sit just above it. */}
      <View
        style={[styles.panelBlock, { paddingBottom: insets.bottom + spacing.sm }]}
        onLayout={onPanelBlockLayout}
        pointerEvents="box-none"
      >
        {view === 'map' ? <OverflightList title={t('inflight.overflightTitle')} items={overflightItems} /> : null}
        <StatusPanel
          dark={view === 'pfd'}
          status={{ tone: statusTone, label: statusLabel, testID: simulating ? 'simulation-indicator' : undefined }}
          route={flight ? `${flight.dep_code} → ${flight.arr_code}` : t('inflight.noFlightShort')}
          speedup={simulating ? { label: `×${speedup}`, a11yLabel: t('inflight.speedup', { n: speedup }), onPress: cycleSpeedup } : null}
          values={values}
          notices={notices}
          tracking={tracking}
          primary={{
            testID: 'toggle-flight-tracking',
            label: tracking ? t('inflight.stop') : status === 'starting' ? t('inflight.starting') : t('inflight.start'),
            disabled: status === 'starting',
            onPress: () => void (tracking ? stopTracking() : startTracking(flight?.id ?? null)),
          }}
          secondary={
            // Simulated flights are a development tool: release builds only track real flights.
            DEBUG_TOOLS && flight && !tracking
              ? {
                  testID: 'start-flight-simulation',
                  label: t('inflight.simulateShort'),
                  hint: t('inflight.simulationHint'),
                  disabled: status === 'starting',
                  onPress: () => void startSimulation(flight),
                }
              : null
          }
        />
      </View>
    </View>
  );
}

/** Mode strip, heading tape, note and gaps of the PFD, outside the attitude height it is given. */
const PFD_CHROME_H = 130;

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xl },
  centerText: { textAlign: 'center' },
  top: { paddingHorizontal: spacing.md, gap: spacing.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  side: { width: 44, height: 44 },
  panelBlock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.md, gap: spacing.sm },
});
