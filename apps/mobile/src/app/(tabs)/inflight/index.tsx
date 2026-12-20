import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { circleRing, deadReckon, estimateArrival, M_PER_FT, pressureAltitudeM, routeProgress } from '@planar/flight-engine';
import { compassPoint, convertAltitude, convertSpeed, localDateString, unwrapLongitudes } from '@planar/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatKm } from '@/components/format';
import { Readout } from '@/components/readout';
import { AppText, Card, PrimaryButton } from '@/components/ui';
import { getPavedRunways } from '@/db/airports';
import { getFlight, nextFlight, type FlightRow } from '@/db/flights';
import { AirportPlanLayers, useAirportPlans } from '@/map/airport-plan-layers';
import { endpointsGeoJSON, pathBounds, routeGeoJSON } from '@/map/route';
import { runwaysToGeoJSON } from '@/map/runways';
import { useBasemap } from '@/map/use-basemap';
import { flightPackStatus, packTileUrl, routeOf } from '@/packs/manager';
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
  const { height } = useWindowDimensions();
  const { flight, packs } = useFollowedFlight();
  const { style, error: mapError } = useBasemap(packs);
  const runways = useRunways();
  const plans = useAirportPlans(flight ? [flight.dep_ident, flight.arr_ident] : []);
  const { speedUnit, altitudeUnit } = useSettings();
  const { status, mode, speedup, error, points, last, pressureHpa } = useTracking();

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
  const eta = progress && last ? estimateArrival(estimate ? now : last.t, progress.toGoM, last.groundSpeedMps) : null;
  const cabinAltM = pressureHpa && mode !== 'simulation' ? pressureAltitudeM(pressureHpa) : null;
  const tracking = status === 'tracking';
  const simulating = tracking && mode === 'simulation';
  const routeBounds = useMemo(() => (route ? pathBounds(route) : null), [route]);
  const initialView = route
    ? {
        center: [route[Math.floor(route.length / 2)]!.lon, route[Math.floor(route.length / 2)]!.lat] as [number, number],
        zoom: 3,
      }
    : { center: [2.35, 48.85] as [number, number], zoom: 3 };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {style ? (
        <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} attribution compass={false}>
          <Camera
            initialViewState={initialView}
            {...(tracking && here
              ? {
                  // Follow the aircraft above the panel, at a regional scale.
                  center: [here.lon, here.lat] as [number, number],
                  zoom: 5.5,
                  padding: { top: insets.top, right: 0, bottom: height * 0.6, left: 0 },
                  duration: 800,
                }
              : routeBounds
                ? {
                    bounds: routeBounds,
                    // Keep the route clear of the instrument panel at the bottom.
                    padding: { top: insets.top + 40, right: 40, bottom: height * 0.66, left: 40 },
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
      ) : (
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
      )}

      <View style={[styles.panelWrap, { paddingBottom: insets.bottom + spacing.xxl * 2 }]} pointerEvents="box-none">
        <Card style={styles.panel}>
          <ScrollView contentContainerStyle={styles.panelContent}>
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.chip,
                  { backgroundColor: simulating || estimate ? colors.estimated : last ? colors.success : colors.surfaceMuted },
                ]}
              >
                <AppText variant="caption" style={{ color: last || simulating ? colors.accentText : colors.textMuted }}>
                  {simulating
                    ? t('inflight.simulation')
                    : estimate
                      ? t('inflight.estimatedFor', { min: nf.format(estimate.ageS / 60), km: nf.format(estimate.uncertaintyM / 1000) })
                      : last
                        ? t('inflight.gnss')
                        : t('inflight.noFix')}
                </AppText>
              </View>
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
              <AppText variant="caption" muted>
                {t('inflight.points')} {nf.format(points.length)}
              </AppText>
            </View>
            <AppText variant="callout" muted numberOfLines={1}>
              {flight ? t('inflight.following', { route: `${flight.dep_code} → ${flight.arr_code}` }) : t('inflight.noFlight')}
            </AppText>
            <View style={styles.grid}>
              <Readout
                label={t('inflight.groundSpeed')}
                value={last?.groundSpeedMps != null ? nf.format(convertSpeed(last.groundSpeedMps, speedUnit)) : dash}
                unit={t(`units.${speedUnit}`)}
              />
              <Readout
                label={t('inflight.track')}
                value={last?.trackDeg != null ? `${nf.format(last.trackDeg)}° ${compassPoint(last.trackDeg)}` : dash}
              />
              <Readout label={t('inflight.phase')} value={last ? t(`inflight.phases.${last.phase}`) : dash} />
              <Readout
                label={t('inflight.verticalSpeed')}
                value={last?.verticalSpeedMps != null ? `${last.verticalSpeedMps >= 0 ? '+' : '−'}${nf1.format(Math.abs(last.verticalSpeedMps))}` : dash}
                unit="m/s"
              />
              <Readout
                label={t('inflight.altitude')}
                value={last?.altGnssM != null ? nf.format(convertAltitude(last.altGnssM, altitudeUnit)) : dash}
                unit={t(`units.${altitudeUnit}`)}
              />
              {flight ? (
                <>
                  <Readout label={t('inflight.toGo')} value={progress ? formatKm(progress.toGoM, i18n.language) : dash} />
                  <Readout label={t('inflight.eta')} value={eta ? timeFmt.format(eta) : dash} />
                </>
              ) : null}
              <Readout
                label={t('inflight.cabin')}
                value={cabinAltM !== null ? nf.format(convertAltitude(cabinAltM, altitudeUnit)) : dash}
                unit={t(`units.${altitudeUnit}`)}
              />
              <Readout label={t('inflight.pressure')} value={pressureHpa && !simulating ? nf1.format(pressureHpa) : dash} unit="hPa" />
              <Readout
                label={t('inflight.accuracy')}
                value={last?.horizontalAccuracyM != null ? `±${nf.format(last.horizontalAccuracyM)}` : dash}
                unit="m"
              />
            </View>
            {progress && Math.abs(progress.crossTrackM) > 50_000 ? (
              <AppText variant="caption" style={{ color: colors.warning }}>
                {t('inflight.offRoute', { km: nf.format(Math.abs(progress.crossTrackM) / 1000) })}
              </AppText>
            ) : null}
            {error ? <AppText style={{ color: colors.danger }}>{error}</AppText> : null}
            <PrimaryButton
              label={tracking ? t('inflight.stop') : status === 'starting' ? t('inflight.starting') : t('inflight.start')}
              tone={tracking ? 'danger' : 'accent'}
              disabled={status === 'starting'}
              onPress={() => void (tracking ? stopTracking() : startTracking(flight?.id ?? null))}
            />
            {flight && !tracking ? (
              <Pressable accessibilityRole="button" onPress={() => void startSimulation(flight)} hitSlop={8} style={styles.link}>
                <AppText style={{ color: colors.accent }}>{t('inflight.simulate')}</AppText>
              </Pressable>
            ) : null}
            <AppText variant="caption" muted>
              {t('inflight.cabinNote')} {t('inflight.windowTip')}
            </AppText>
            <AppText variant="caption" muted>
              {t('inflight.disclaimer')}
            </AppText>
            {cabinAltM !== null ? (
              <AppText variant="caption" muted accessibilityElementsHidden importantForAccessibility="no">
                ≈ {nf.format(cabinAltM / M_PER_FT)} ft
              </AppText>
            ) : null}
          </ScrollView>
        </Card>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xl },
  panelWrap: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: spacing.md },
  panel: { maxHeight: '58%', borderRadius: radius.lg, padding: 0 },
  panelContent: { padding: spacing.lg, gap: spacing.md },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  chip: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md, columnGap: spacing.lg },
  link: { alignSelf: 'center', paddingVertical: spacing.sm },
});
