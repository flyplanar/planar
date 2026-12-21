import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { distanceM, estimateBlockMinutes, formatDuration, PACK_LIMIT_BYTES } from '@planar/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { formatFlightDate, formatKm, formatMegabytes } from '@/components/format';
import { AppText, Card, PrimaryButton } from '@/components/ui';
import { getFlight, type FlightRow } from '@/db/flights';
import { AirportPlanLayers, useAirportPlans } from '@/map/airport-plan-layers';
import { endpointsGeoJSON, pathBounds, routeGeoJSON } from '@/map/route';
import { useBasemap } from '@/map/use-basemap';
import { deleteFlightAndPacks, estimateFlight, flightPackStatus, routeOf, type PackStatus } from '@/packs/manager';
import { runPrepare } from '@/packs/run';
import { syncReminders } from '@/notifications/reminders';
import { usePrepareState } from '@/packs/store';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { useTabBarClearance } from '@/components/tab-clearance';
import { FlightStatusCard } from '@/components/flight-status-card';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function RouteMap({ flight }: { flight: FlightRow }) {
  const { colors } = useTheme();
  const { style } = useBasemap();
  const path = useMemo(() => routeOf(flight), [flight]);
  const bounds = useMemo(() => pathBounds(path), [path]);
  const prepPhase = usePrepareState(flight.id).phase;
  const plans = useAirportPlans([flight.dep_ident, flight.arr_ident], prepPhase);
  if (!style) {
    return (
      <View style={[styles.map, styles.center, { backgroundColor: colors.surfaceMuted }]}>
        <ActivityIndicator />
      </View>
    );
  }
  return (
    <View style={styles.map} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} attribution compass={false}>
        <Camera initialViewState={{ bounds, padding: { top: 40, right: 40, bottom: 40, left: 40 } }} />
        <AirportPlanLayers plans={plans} />
        <GeoJSONSource id="route" data={routeGeoJSON(path)}>
          <Layer id="route-line" type="line" layout={{ 'line-cap': 'round' }} paint={{ 'line-color': colors.accent, 'line-width': 3, 'line-dasharray': [2, 1.5] }} />
        </GeoJSONSource>
        <GeoJSONSource
          id="ends"
          data={endpointsGeoJSON([
            { lat: flight.dep_lat, lon: flight.dep_lon, code: flight.dep_code },
            { lat: flight.arr_lat, lon: flight.arr_lon, code: flight.arr_code },
          ])}
        >
          <Layer id="ends-dot" type="circle" paint={{ 'circle-radius': 5, 'circle-color': colors.accent, 'circle-stroke-color': colors.surface, 'circle-stroke-width': 2 }} />
          <Layer
            id="ends-label"
            type="symbol"
            layout={{ 'text-field': ['get', 'code'], 'text-font': ['noto-sans-medium'], 'text-size': 13, 'text-offset': [0, 1.2], 'text-anchor': 'top' }}
            paint={{ 'text-color': colors.text, 'text-halo-color': colors.background, 'text-halo-width': 1.5 }}
          />
        </GeoJSONSource>
      </Map>
    </View>
  );
}

function OfflineSection({ flight }: { flight: FlightRow }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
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
  const levelLabel = (level: string | null | undefined) =>
    level ? t(`flights.packLevel.${level}` as 'flights.packLevel.full', { defaultValue: level }) : '';

  return (
    <Card style={styles.section}>
      <AppText variant="headline" accessibilityRole="header">
        {t('flights.offlineTitle')}
      </AppText>
      {status?.ready ? (
        <>
          <AppText variant="headline" style={{ color: colors.success }}>
            {t('flights.ready')}
          </AppText>
          <AppText variant="callout" muted>
            {t('flights.worldPack')} · {mb(status.world!.bytes)}
          </AppText>
          <AppText variant="callout" muted>
            {t('flights.corridorPack')} · {mb(status.corridor!.bytes)} · {levelLabel(status.corridor!.level)}
          </AppText>
          <AppText variant="callout" muted>
            {t('flights.terrainPack')} · {mb(status.terrain!.bytes)}
          </AppText>
          {prep.warnings.length ? (
            <AppText variant="caption" style={{ color: colors.warning }}>
              {t('flights.airportWarning', { list: prep.warnings.join(', ') })}
            </AppText>
          ) : null}
        </>
      ) : (
        <>
          <AppText muted>{t('flights.notReady')}</AppText>
          {prep.phase === 'running' ? (
            <View style={styles.progressRow} accessibilityLiveRegion="polite">
              <ActivityIndicator />
              <AppText>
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
          ) : (
            <>
              {estimate ? (
                <>
                  <AppText variant="callout" muted>
                    {t('flights.corridorPack')} · {levelLabel(estimate.level)}
                  </AppText>
                  <AppText variant="callout" muted>
                    {t('flights.terrainPack')} · {mb(status?.terrain?.bytes ?? estimate.terrainBytes)}
                  </AppText>
                  {!estimate.terrainFitsBudget ? (
                    <AppText variant="callout" style={{ color: colors.warning }}>
                      {t('flights.terrainTooLarge', { size: mb(estimate.terrainBytes), max: mb(PACK_LIMIT_BYTES) })}
                    </AppText>
                  ) : null}
                </>
              ) : !estimateError ? (
                <AppText variant="callout" muted>
                  {t('flights.estimating')}
                </AppText>
              ) : null}
              {estimateError || prep.error ? (
                <AppText variant="callout" style={{ color: colors.warning }}>
                  {t('flights.unavailable', { message: prep.error ?? estimateError })}
                </AppText>
              ) : null}
              <PrimaryButton
                disabled={!!estimate && !estimate.terrainFitsBudget}
                label={
                  prep.phase === 'error'
                    ? t('flights.retry')
                    : estimate
                      ? t('flights.prepare', { size: mb(estimate.bytes) })
                      : t('flights.prepareUnknown')
                }
                onPress={() => void runPrepare(flight).then(setStatus, () => undefined)}
              />
              <AppText variant="caption" muted>
                {t('flights.wifiHint', { max: mb(PACK_LIMIT_BYTES) })}
              </AppText>
            </>
          )}
        </>
      )}
    </Card>
  );
}

export default function FlightScreen() {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [flight, setFlight] = useState<FlightRow | null | undefined>(undefined);

  useEffect(() => {
    void getFlight(id).then(setFlight);
  }, [id]);

  if (flight === undefined) return <ActivityIndicator style={styles.loading} />;
  if (flight === null) {
    return (
      <View style={[styles.center, styles.loading]}>
        <AppText>{t('flights.notFound')}</AppText>
      </View>
    );
  }

  const dist = distanceM({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon });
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
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]}>
        <RouteMap flight={flight} />
        <Card style={styles.section}>
          <AppText variant="title">{title}</AppText>
          <AppText muted>
            {flight.dep_name} → {flight.arr_name}
          </AppText>
          <AppText variant="callout" muted>
            {[flight.carrier && flight.number ? `${flight.carrier} ${flight.number}` : null, formatFlightDate(flight.departure_date, i18n.language), flight.seat]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
          <View style={styles.facts}>
            <View>
              <AppText variant="caption" muted>
                {t('flights.distance')}
              </AppText>
              <AppText variant="readout">{formatKm(dist, i18n.language)}</AppText>
            </View>
            <View>
              <AppText variant="caption" muted>
                {t('flights.duration')}
              </AppText>
              <AppText variant="readout">{formatDuration(estimateBlockMinutes(dist))}</AppText>
            </View>
          </View>
        </Card>
        <FlightStatusCard flight={flight} />
        <OfflineSection flight={flight} />
        <PrimaryButton label={t('flights.delete')} tone="danger" onPress={confirmDelete} style={styles.delete} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  map: { height: 260, borderRadius: radius.md, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  loading: { flex: 1 },
  section: { gap: spacing.sm },
  facts: { flexDirection: 'row', gap: spacing.xxl, marginTop: spacing.sm },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  delete: { marginTop: spacing.lg },
});
