import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { circleRing, deadReckon, estimateArrival, pressureAltitudeM, routeProgress } from '@planar/flight-engine';
import type { RoutePoi } from '@planar/flight-engine';
import { convertAltitude, convertSpeed, localDateString, unwrapLongitudes } from '@planar/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatKm } from '@/components/format';
import { PFD } from '@/components/pfd/instruments';
import { PfdView, type PfdData } from '@/components/pfd/pfd-view';
import { AppText, Card, PrimaryButton } from '@/components/ui';
import { getPavedRunways } from '@/db/airports';
import { getFlight, nextFlight, type FlightRow } from '@/db/flights';
import { AirportPlanLayers, useAirportPlans } from '@/map/airport-plan-layers';
import { endpointsGeoJSON, pathBounds, routeGeoJSON } from '@/map/route';
import { runwaysToGeoJSON } from '@/map/runways';
import { useBasemap } from '@/map/use-basemap';
import { loadFlightPois } from '@/packs/pois';
import { flightPackStatus, packTileUrl, routeOf } from '@/packs/manager';
import { usePrepareState } from '@/packs/store';
import { trackPointAgl } from '@/packs/terrain';
import { useSettings } from '@/settings/store';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { acquireBarometer } from '@/tracking/barometer';
import { startTracking, stopTracking } from '@/tracking/controller';
import { cycleSpeedup, startSimulation } from '@/tracking/simulator';
import { useTracking } from '@/tracking/store';

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

function useRunways(): GeoJSON.FeatureCollection {
  const [data, setData] = useState<GeoJSON.FeatureCollection>(EMPTY);
  useEffect(() => {
    getPavedRunways()
      .then((rows) => setData(runwaysToGeoJSON(rows)))
      .catch(() => undefined);
  }, []);
  return data;
}

/** The flight shown here: the one being tracked, else the next upcoming flight. */
function useFollowedFlight(): { flight: FlightRow | null; packs: { world: string | null; corridor: string | null } } {
  const trackedId = useTracking((s) => s.flightId);
  const [flight, setFlight] = useState<FlightRow | null>(null);
  const [packs, setPacks] = useState<{ world: string | null; corridor: string | null }>({ world: null, corridor: null });

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        const f = trackedId ? await getFlight(trackedId) : await nextFlight(localDateString(new Date()));
        if (!active) return;
        setFlight(f);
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
  return { flight, packs };
}

export default function InFlightScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { flight, packs } = useFollowedFlight();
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
  const dash = '—';

  // Clock for dead reckoning: re-evaluated every 5 s while tracking.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (status !== 'tracking') return;
    const id = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(id);
  }, [status]);
  const estimate = status === 'tracking' && mode === 'gnss' ? deadReckon(last, now) : null;
  const here = estimate ?? last;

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
  const position = useMemo<GeoJSON.FeatureCollection>(
    () =>
      here
        ? {
            type: 'FeatureCollection',
            features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [here.lon, here.lat] } }],
          }
        : EMPTY,
    [here],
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
  const poiSides = useMemo(() => {
    const alongM = progress?.alongM ?? 0;
    const upcoming = flightPois.filter((poi) => poi.alongM >= alongM - 20_000);
    const next = (side: 'left' | 'right') => upcoming.find((poi) => poi.side === side) ?? null;
    return { left: next('left'), right: next('right') };
  }, [flightPois, progress?.alongM]);
  const poiLabels = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: 'FeatureCollection',
      features: flightPois.slice(0, 120).map((poi) => ({
        type: 'Feature',
        properties: { name: poi.name, kind: poi.kind },
        geometry: { type: 'Point', coordinates: [poi.lon, poi.lat] },
      })),
    }),
    [flightPois],
  );
  const eta = progress && last ? estimateArrival(estimate ? now : last.t, progress.toGoM, last.groundSpeedMps) : null;
  const cabinAltM = pressureHpa && mode !== 'simulation' ? pressureAltitudeM(pressureHpa) : null;
  const aglM = flight && last ? trackPointAgl(last, flight.id) : null;
  const tracking = status === 'tracking';
  const simulating = tracking && mode === 'simulation';
  const routeBounds = useMemo(() => (route ? pathBounds(route) : null), [route]);
  const initialView = route
    ? {
        center: [route[Math.floor(route.length / 2)]!.lon, route[Math.floor(route.length / 2)]!.lat] as [number, number],
        zoom: 3,
      }
    : { center: [2.35, 48.85] as [number, number], zoom: 3 };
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

  const pfdWidth = width - 2 * spacing.md;
  // What is left between the view switch and the panel for the attitude and tapes.
  const pfdHeight = height - insets.top - insets.bottom - 44 - 40 - 52 - 24 - PANEL_H - 24;
  const statusChip = (
    <View style={[styles.chip, { backgroundColor: simulating || estimate ? colors.estimated : last ? colors.success : colors.surfaceMuted }]}>
      <AppText testID={simulating ? 'simulation-indicator' : undefined} variant="caption" style={{ color: last || simulating ? colors.accentText : colors.textMuted }} numberOfLines={1}>
        {simulating
          ? t('inflight.simulation')
          : estimate
            ? t('inflight.estimatedFor', { min: nf.format(estimate.ageS / 60), km: nf.format(estimate.uncertaintyM / 1000) })
            : last
              ? t('inflight.gnss')
              : t('inflight.noFix')}
      </AppText>
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: view === 'pfd' ? PFD.bg : colors.background }]}>
      {view === 'map' && style ? (
        <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} attribution compass={false}>
          <Camera
            initialViewState={initialView}
            {...(tracking && here
              ? {
                  // Follow the aircraft above the panel, at a regional scale.
                  center: [here.lon, here.lat] as [number, number],
                  zoom: 5.5,
                  padding: { top: insets.top + 60, right: 0, bottom: PANEL_H + insets.bottom + 16, left: 0 },
                  duration: 800,
                }
              : routeBounds
                ? {
                    bounds: routeBounds,
                    // Keep the route clear of the view switch and the panel at the bottom.
                    padding: { top: insets.top + 80, right: 40, bottom: PANEL_H + insets.bottom + 30, left: 40 },
                    duration: 600,
                  }
                : {})}
          />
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
          <GeoJSONSource id="flight-pois" data={poiLabels}>
            <Layer
              id="flight-poi-labels"
              type="symbol"
              minzoom={5}
              layout={{ 'text-field': ['get', 'name'], 'text-font': ['noto-sans-medium'], 'text-size': 11, 'text-max-width': 10 }}
              paint={{ 'text-color': colors.text, 'text-halo-color': colors.background, 'text-halo-width': 1.5 }}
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
          <GeoJSONSource id="position" data={position}>
            <Layer
              id="position-dot"
              type="circle"
              paint={{
                'circle-radius': 7,
                'circle-color': simulating || estimate ? colors.estimated : colors.accent,
                'circle-stroke-color': colors.surface,
                'circle-stroke-width': 2,
              }}
            />
          </GeoJSONSource>
        </Map>
      ) : view === 'map' ? (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          {mapError ? (
            <AppText style={{ color: colors.danger }}>{t('inflight.mapError', { message: mapError })}</AppText>
          ) : (
            <>
              <ActivityIndicator />
              <AppText muted>{t('inflight.mapLoading')}</AppText>
            </>
          )}
        </View>
      ) : null}

      <View style={[styles.top, { paddingTop: insets.top + spacing.xs }]} pointerEvents="box-none">
        <View style={[styles.switch, { backgroundColor: view === 'pfd' ? PFD.grey : colors.surface }]} accessibilityRole="tablist">
          {(['pfd', 'map'] as const).map((v) => {
            const on = v === view;
            return (
              <Pressable
                key={v}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => setInflightView(v)}
                style={[styles.switchItem, on ? { backgroundColor: colors.accent } : null]}
                hitSlop={4}
              >
                <AppText variant="caption" style={{ color: on ? colors.accentText : view === 'pfd' ? '#FFFFFF' : colors.text }}>
                  {t(`inflight.views.${v}`)}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        {view === 'pfd' ? <PfdView width={pfdWidth} height={pfdHeight} data={pfdData} /> : null}
      </View>

      {/* The bottom safe-area inset already includes the floating tab bar: sit just above it. */}
      <View style={[styles.panelWrap, { paddingBottom: insets.bottom + spacing.sm }]} pointerEvents="box-none">
        <Card style={[styles.panel, view === 'pfd' ? { backgroundColor: '#0E131C', borderColor: PFD.grey } : null]}>
          <View style={styles.statusRow}>
            {statusChip}
            {simulating ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('inflight.speedup', { n: speedup })}
                onPress={cycleSpeedup}
                hitSlop={8}
                style={[styles.chip, { backgroundColor: colors.surfaceMuted }]}
              >
                <AppText variant="caption">{t('inflight.speedup', { n: speedup })}</AppText>
              </Pressable>
            ) : null}
            <AppText variant="caption" muted numberOfLines={1} style={styles.flex}>
              {flight ? `${flight.dep_code} → ${flight.arr_code}` : t('inflight.noFlightShort')}
            </AppText>
          </View>
          {view === 'map' ? (
            <View style={styles.mapValues}>
              <View style={styles.mapCompact}><Compact label={t('inflight.groundSpeed')} value={last?.groundSpeedMps != null ? nf.format(convertSpeed(last.groundSpeedMps, speedUnit)) : dash} unit={t(`units.${speedUnit}`)} /></View>
              <View style={styles.mapCompact}><Compact label={t('inflight.altitudeShort')} value={last?.altGnssM != null ? nf.format(convertAltitude(last.altGnssM, altitudeUnit)) : dash} unit={t(`units.${altitudeUnit}`)} /></View>
              <View style={styles.mapCompact}><Compact label={t('inflight.agl')} value={aglM !== null ? nf.format(convertAltitude(Math.max(0, aglM), altitudeUnit)) : dash} unit={aglM !== null ? t(`units.${altitudeUnit}`) : undefined} /></View>
              <View style={styles.mapCompact}><Compact label={t('inflight.toGo')} value={progress ? formatKm(progress.toGoM, i18n.language) : dash} /></View>
              <View style={styles.mapCompact}><Compact label={t('inflight.eta')} value={eta ? timeFmt.format(eta) : dash} /></View>
            </View>
          ) : (
            <View style={styles.values}>
              <Compact dark label={t('inflight.cabin')} value={cabinAltM !== null ? nf.format(convertAltitude(cabinAltM, altitudeUnit)) : dash} unit={t(`units.${altitudeUnit}`)} />
              <Compact dark label={t('inflight.pressure')} value={pressureHpa && !simulating ? nf1.format(pressureHpa) : dash} unit="hPa" />
              <Compact dark label={t('inflight.accuracy')} value={last?.horizontalAccuracyM != null ? `±${nf.format(last.horizontalAccuracyM)}` : dash} unit="m" />
            </View>
          )}
          {view === 'map' && (poiSides.left || poiSides.right) ? (
            <View style={[styles.poiPanel, { backgroundColor: colors.surfaceMuted }]} accessibilityRole="summary">
              <AppText variant="caption" style={{ color: colors.accent, fontWeight: '700' }}>
                {t('inflight.poiTitle')}
              </AppText>
              <View style={styles.poiRows}>
                {(['left', 'right'] as const).map((side) => {
                  const poi = poiSides[side];
                  if (!poi) return null;
                  return (
                    <AppText key={side} variant="caption" numberOfLines={1} style={styles.poiText}>
                      {t(`inflight.poiSide.${side}`)} · {poi.name} · {formatKm(poi.distanceM, i18n.language)}
                    </AppText>
                  );
                })}
              </View>
            </View>
          ) : null}
          {progress && Math.abs(progress.crossTrackM) > 50_000 ? (
            <AppText variant="caption" style={{ color: colors.warning }}>
              {t('inflight.offRoute', { km: nf.format(Math.abs(progress.crossTrackM) / 1000) })}
            </AppText>
          ) : null}
          {tracking && !last && !simulating ? (
            <AppText variant="caption" muted>
              {t('inflight.windowTip')}
            </AppText>
          ) : null}
          {error ? <AppText style={{ color: colors.danger }}>{error}</AppText> : null}
          <View style={styles.actions}>
            <PrimaryButton
              testID="toggle-flight-tracking"
              style={styles.flex}
              label={tracking ? t('inflight.stop') : status === 'starting' ? t('inflight.starting') : t('inflight.start')}
              tone={tracking ? 'danger' : 'accent'}
              disabled={status === 'starting'}
              onPress={() => void (tracking ? stopTracking() : startTracking(flight?.id ?? null))}
            />
            {flight && !tracking ? (
              <Pressable testID="start-flight-simulation" accessibilityRole="button" accessibilityHint={t('inflight.simulationHint')} onPress={() => void startSimulation(flight)} hitSlop={8} style={styles.link}>
                <AppText style={{ color: colors.accent }}>{t('inflight.simulate')}</AppText>
              </Pressable>
            ) : null}
          </View>
        </Card>
      </View>
    </View>
  );
}

/** Small value for the panel. */
function Compact({ label, value, unit, dark }: { label: string; value: string; unit?: string; dark?: boolean }) {
  return (
    <View style={styles.compact} accessible accessibilityLabel={`${label}, ${value}${unit ? ` ${unit}` : ''}`}>
      <AppText variant="caption" muted numberOfLines={1} adjustsFontSizeToFit style={dark ? { color: '#8A93A3' } : null}>
        {label}
      </AppText>
      <AppText variant="headline" numberOfLines={1} adjustsFontSizeToFit style={[styles.mono, dark ? { color: PFD.green } : null]}>
        {value}
        {unit ? <AppText variant="caption" muted style={dark ? { color: '#8A93A3' } : null}>{` ${unit}`}</AppText> : null}
      </AppText>
    </View>
  );
}

/** Height of the bottom panel, kept out of the map's camera padding and the PFD. */
const PANEL_H = 170;

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xl },
  top: { paddingHorizontal: spacing.md, gap: spacing.sm },
  switch: { flexDirection: 'row', alignSelf: 'center', borderRadius: radius.pill, padding: 3, gap: 2 },
  switchItem: { borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: 6, minWidth: 72, alignItems: 'center' },
  panelWrap: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: spacing.md },
  panel: { borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chip: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 4, flexShrink: 1 },
  values: { flexDirection: 'row', gap: spacing.md },
  mapValues: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.sm },
  poiPanel: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.md, gap: spacing.xs },
  poiRows: { gap: spacing.xs },
  poiText: { flexShrink: 1 },
  mapCompact: { width: '29%', flexGrow: 1 },
  compact: { flex: 1, gap: 1 },
  mono: { fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  link: { paddingVertical: spacing.sm },
});
