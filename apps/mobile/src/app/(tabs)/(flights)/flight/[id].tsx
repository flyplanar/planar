import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { PACK_LIMIT_BYTES, type WeatherLanguage } from '@planar/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { DangerButton, GradientButton } from '@/components/flight/buttons';
import { FlightHero } from '@/components/flight/flight-hero';
import { Glyph } from '@/components/flight/glyph';
import { useFlightStatus } from '@/components/flight/use-flight-status';
import { FlightStatusCard } from '@/components/flight-status-card';
import { WeatherCard } from '@/components/flight/weather-card';
import { useAirportWeather } from '@/components/flight/use-airport-weather';
import { formatMegabytes } from '@/components/format';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText, Card, PrimaryButton } from '@/components/ui';
import { getFlight, type FlightRow } from '@/db/flights';
import { AirportPlanLayers, useAirportPlans } from '@/map/airport-plan-layers';
import { endpointsGeoJSON, pathBounds, routeGeoJSON } from '@/map/route';
import { useBasemap } from '@/map/use-basemap';
import { syncReminders } from '@/notifications/reminders';
import { deleteFlightAndPacks, estimateFlight, flightPackStatus, routeOf, type PackStatus } from '@/packs/manager';
import { runPrepare } from '@/packs/run';
import { usePrepareState } from '@/packs/store';
import { gradient, routeColor, statusColor } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function RouteMap({ flight }: { flight: FlightRow }) {
  const { colors } = useTheme();
  const { style } = useBasemap();
  const path = useMemo(() => routeOf(flight), [flight]);
  const bounds = useMemo(() => pathBounds(path), [path]);
  const prepPhase = usePrepareState(flight.id).phase;
  const plans = useAirportPlans([flight.dep_ident, flight.arr_ident], prepPhase);
  const accent = routeColor(flight.dep_code, flight.arr_code);
  if (!style) {
    return (
      <View style={[styles.map, styles.center, { backgroundColor: colors.surfaceMuted }]}>
        <ActivityIndicator />
      </View>
    );
  }
  return (
    <View style={[styles.map, { borderColor: colors.border }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} attribution compass={false}>
        <Camera initialViewState={{ bounds, padding: { top: 48, right: 48, bottom: 48, left: 48 } }} />
        <AirportPlanLayers plans={plans} />
        <GeoJSONSource id="route" data={routeGeoJSON(path)}>
          <Layer
            id="route-casing"
            type="line"
            layout={{ 'line-cap': 'round' }}
            paint={{ 'line-color': colors.surface, 'line-width': 7, 'line-opacity': 0.9 }}
          />
          <Layer id="route-line" type="line" layout={{ 'line-cap': 'round' }} paint={{ 'line-color': accent, 'line-width': 4, 'line-dasharray': [1.5, 1.2] }} />
        </GeoJSONSource>
        <GeoJSONSource
          id="ends"
          data={endpointsGeoJSON([
            { lat: flight.dep_lat, lon: flight.dep_lon, code: flight.dep_code },
            { lat: flight.arr_lat, lon: flight.arr_lon, code: flight.arr_code },
          ])}
        >
          <Layer
            id="ends-dot"
            type="circle"
            paint={{ 'circle-radius': 7, 'circle-color': accent, 'circle-stroke-color': colors.surface, 'circle-stroke-width': 3 }}
          />
          <Layer
            id="ends-label"
            type="symbol"
            layout={{ 'text-field': ['get', 'code'], 'text-font': ['noto-sans-medium'], 'text-size': 14, 'text-offset': [0, 1.3], 'text-anchor': 'top' }}
            paint={{ 'text-color': colors.text, 'text-halo-color': colors.background, 'text-halo-width': 2 }}
          />
        </GeoJSONSource>
      </Map>
    </View>
  );
}

function PackLine({ ios, fallback, text }: { ios: 'globe.europe.africa.fill' | 'map.fill' | 'mountain.2.fill'; fallback: string; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.packLine}>
      <Glyph ios={ios} fallback={fallback} size={16} color={colors.textMuted} />
      <AppText variant="callout" muted style={styles.flex}>
        {text}
      </AppText>
    </View>
  );
}

function OfflineSection({ flight }: { flight: FlightRow }) {
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const prep = usePrepareState(flight.id);
  const [status, setStatus] = useState<PackStatus | null>(null);
  const [estimate, setEstimate] = useState<{ bytes: number; terrainBytes: number; terrainFitsBudget: boolean; level: string } | null>(null);
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const mb = (b: number) => formatMegabytes(b, i18n.language);

  const refresh = useCallback(() => {
    void flightPackStatus(flight.id).then(setStatus);
  }, [flight.id]);

  // Also re-read when a preparation started elsewhere (after adding, in the background) ends.
  useEffect(() => {
    if (prep.phase !== 'running') refresh();
  }, [prep.phase, refresh]);
  useEffect(() => {
    if (!status || status.ready) return;
    let cancelled = false;
    estimateFlight(flight)
      .then(({ plan, worldBytes, terrainBytes }) => {
        if (cancelled) return;
        setEstimate({
          bytes: plan.estimatedBytes + worldBytes + terrainBytes,
          terrainBytes,
          terrainFitsBudget: terrainBytes <= PACK_LIMIT_BYTES,
          level: plan.level.label,
        });
        setEstimateError(null);
      })
      .catch((e: unknown) => !cancelled && setEstimateError(message(e)));
    return () => {
      cancelled = true;
    };
  }, [flight, status]);

  const percent = prep.total ? Math.round((prep.done / prep.total) * 100) : 0;
  const levelLabel = (level: string | null | undefined) => (level ? t(`flights.packLevel.${level}` as 'flights.packLevel.full', { defaultValue: level }) : '');
  const ready = !!status?.ready;
  const running = !ready && prep.phase === 'running';
  const measured = prep.step === 'world' || prep.step === 'corridor' || prep.step === 'terrain';
  const tones = statusColor[scheme];

  return (
    <Card style={styles.section}>
      <View style={styles.sectionHead}>
        <View style={[styles.badge, { backgroundImage: gradient(ready ? 'meadow' : 'lagoon', 135) }]}>
          <Glyph ios={ready ? 'checkmark.seal.fill' : 'map.fill'} fallback={ready ? '✓' : '▦'} size={22} color="#FFFFFF" />
        </View>
        <View style={styles.flex}>
          <AppText variant="headline" accessibilityRole="header">
            {t('flights.offlineTitle')}
          </AppText>
          {ready ? (
            <AppText variant="callout" style={{ color: tones.onTime, fontWeight: '700' }}>
              {t('flights.ready')}
            </AppText>
          ) : (
            <AppText variant="callout" muted>
              {t('flights.notReady')}
            </AppText>
          )}
        </View>
      </View>

      {ready && status ? (
        <>
          <PackLine ios="globe.europe.africa.fill" fallback="◍" text={`${t('flights.worldPack')} · ${mb(status.world!.bytes)}`} />
          <PackLine ios="map.fill" fallback="▦" text={`${t('flights.corridorPack')} · ${mb(status.corridor!.bytes)} · ${levelLabel(status.corridor!.level)}`} />
          {status.terrain ? <PackLine ios="mountain.2.fill" fallback="▲" text={`${t('flights.terrainPack')} · ${mb(status.terrain.bytes)}`} /> : null}
          {prep.warnings.length ? (
            <AppText variant="caption" style={{ color: colors.warning }}>
              {t('flights.airportWarning', { list: prep.warnings.join(', ') })}
            </AppText>
          ) : null}
        </>
      ) : running ? (
        <View style={styles.progress} accessibilityLiveRegion="polite">
          <View style={styles.packLine}>
            {measured ? null : <ActivityIndicator />}
            <AppText style={styles.flex}>
              {prep.step === 'world'
                ? t('flights.preparingWorld', { percent })
                : prep.step === 'corridor'
                  ? t('flights.preparingCorridor', { percent })
                  : prep.step === 'terrain'
                    ? t('flights.preparingTerrain', { percent })
                    : prep.step === 'airports'
                      ? t('flights.preparingAirports')
                      : t('flights.estimating')}
            </AppText>
          </View>
          {measured ? (
            <View
              style={[styles.bar, { backgroundColor: colors.surfaceMuted }]}
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: percent }}
            >
              <View style={[styles.barFill, { width: `${Math.max(4, percent)}%`, backgroundImage: gradient('lagoon', 90) }]} />
            </View>
          ) : null}
        </View>
      ) : (
        <>
          {estimate ? (
            <>
              <PackLine ios="map.fill" fallback="▦" text={`${t('flights.corridorPack')} · ${levelLabel(estimate.level)}`} />
              <PackLine ios="mountain.2.fill" fallback="▲" text={`${t('flights.terrainPack')} · ${mb(status?.terrain?.bytes ?? estimate.terrainBytes)}`} />
              {!estimate.terrainFitsBudget ? (
                <AppText variant="callout" style={{ color: colors.warning }}>
                  {t('flights.terrainTooLarge', { size: mb(estimate.terrainBytes), max: mb(PACK_LIMIT_BYTES) })}
                </AppText>
              ) : null}
            </>
          ) : !estimateError && status ? (
            <AppText variant="callout" muted>
              {t('flights.estimating')}
            </AppText>
          ) : null}
          {estimateError || prep.error ? (
            <AppText variant="callout" style={{ color: colors.warning }}>
              {t('flights.unavailable', { message: prep.error ?? estimateError })}
            </AppText>
          ) : null}
          {status ? (
            <>
              <GradientButton
                disabled={!!estimate && !estimate.terrainFitsBudget}
                icon={{ ios: prep.phase === 'error' ? 'arrow.clockwise' : 'arrow.down.circle.fill', fallback: prep.phase === 'error' ? '↻' : '↓' }}
                label={
                  prep.phase === 'error' ? t('flights.retry') : estimate ? t('flights.prepare', { size: mb(estimate.bytes) }) : t('flights.prepareUnknown')
                }
                onPress={() => void runPrepare(flight).then(setStatus, () => undefined)}
              />
              <View style={styles.packLine}>
                <Glyph ios="wifi" fallback="⌔" size={13} color={colors.textMuted} />
                <AppText variant="caption" muted style={styles.flex}>
                  {t('flights.wifiHint', { max: mb(PACK_LIMIT_BYTES) })}
                </AppText>
              </View>
            </>
          ) : null}
        </>
      )}
    </Card>
  );
}

function FlightSheet({ flight }: { flight: FlightRow }) {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const status = useFlightStatus(flight);
  const weatherLanguage: WeatherLanguage = i18n.language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  const departureWeather = useAirportWeather(flight.dep_ident, weatherLanguage);
  const arrivalWeather = useAirportWeather(flight.arr_ident, weatherLanguage);

  const title = `${flight.dep_code} → ${flight.arr_code}`;
  const confirmDelete = () =>
    Alert.alert(t('flights.deleteConfirm'), undefined, [
      { text: t('flights.cancel'), style: 'cancel' },
      {
        text: t('flights.delete'),
        style: 'destructive',
        onPress: () => void deleteFlightAndPacks(flight.id).then(() => (router.back(), syncReminders())),
      },
    ]);

  return (
    <>
      <Stack.Screen options={{ title }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" style={{ backgroundColor: colors.background }} contentContainerStyle={[styles.content, clearance]}>
        <FlightHero flight={flight} report={status.report} />
        <FlightStatusCard flight={flight} state={status} />
        <WeatherCard
          station={departureWeather.state.status === 'ready' ? departureWeather.state.report.icaoId : flight.dep_ident}
          title={t('flights.weatherDeparture')}
          language={weatherLanguage}
          loading={departureWeather.state.status === 'loading'}
          error={departureWeather.state.status === 'error'}
          onRetry={departureWeather.retry}
          metar={departureWeather.state.status === 'ready' ? departureWeather.state.report.metar?.decoded ?? null : null}
          taf={departureWeather.state.status === 'ready' ? departureWeather.state.report.taf?.decoded ?? null : null}
        />
        <WeatherCard
          station={arrivalWeather.state.status === 'ready' ? arrivalWeather.state.report.icaoId : flight.arr_ident}
          title={t('flights.weatherArrival')}
          language={weatherLanguage}
          loading={arrivalWeather.state.status === 'loading'}
          error={arrivalWeather.state.status === 'error'}
          onRetry={arrivalWeather.retry}
          metar={arrivalWeather.state.status === 'ready' ? arrivalWeather.state.report.metar?.decoded ?? null : null}
          taf={arrivalWeather.state.status === 'ready' ? arrivalWeather.state.report.taf?.decoded ?? null : null}
        />
        <RouteMap flight={flight} />
        <OfflineSection flight={flight} />
        <DangerButton label={t('flights.delete')} icon={{ ios: 'trash', fallback: '✕' }} onPress={confirmDelete} style={styles.delete} />
      </ScrollView>
    </>
  );
}

export default function FlightScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [flight, setFlight] = useState<FlightRow | null | undefined>(undefined);

  useEffect(() => {
    void getFlight(id).then(setFlight);
  }, [id]);

  if (flight === undefined) return <ActivityIndicator style={styles.loading} />;
  if (flight === null) {
    return (
      <View style={[styles.center, styles.notFound, { backgroundColor: colors.background }]}>
        <AppText>{t('flights.notFound')}</AppText>
        <PrimaryButton label={t('flights.backToFlights')} onPress={() => router.replace('/')} />
      </View>
    );
  }
  return <FlightSheet flight={flight} />;
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
  notFound: { flex: 1, gap: spacing.lg, padding: spacing.lg },
  map: { height: 240, borderRadius: radius.lg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderCurve: 'continuous' },
  center: { alignItems: 'center', justifyContent: 'center' },
  loading: { flex: 1 },
  flex: { flex: 1 },
  section: { gap: spacing.md, borderRadius: radius.lg },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  badge: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  packLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  progress: { gap: spacing.sm },
  bar: { height: 10, borderRadius: 5, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 5 },
  delete: { marginTop: spacing.sm },
});
