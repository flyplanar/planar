import { PACK_LIMIT_BYTES } from '@planar/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { FlightHero } from '@/components/flight/flight-hero';
import { useDisplayFlightNumber } from '@/components/flights/use-display-flight-number';
import { daysFromToday, useFlightStatus } from '@/components/flight/use-flight-status';
import { AirportWeather } from '@/components/flight/weather-card';
import { FlightDetailsSection, FlightStatusCard } from '@/components/flight-status-card';
import { formatMegabytes } from '@/components/format';
import { IncomingAircraftCard } from '@/components/incoming-aircraft-card';
import { SheetRow, SheetSection } from '@/components/kit/flight-sheet';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText, PrimaryButton } from '@/components/ui';
import { getFlight, type FlightRow } from '@/db/flights';
import { syncReminders } from '@/notifications/reminders';
import { deleteFlightAndPacks, estimateFlight, flightPackStatus, missingAirportPlans, type PackStatus } from '@/packs/manager';
import { runAirportPlans, runPrepare } from '@/packs/run';
import { usePrepareState } from '@/packs/store';
import { statusColor } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Estimate = { bytes: number; terrainBytes: number; poiBytes: number; terrainFitsBudget: boolean; level: string };

function OfflineSection({ flight }: { flight: FlightRow }) {
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const prep = usePrepareState(flight.id);
  const [status, setStatus] = useState<PackStatus | null>(null);
  const [missingPlans, setMissingPlans] = useState<string[]>([]);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const mb = (b: number) => formatMegabytes(b, i18n.language);

  const refresh = useCallback(() => {
    void flightPackStatus(flight.id).then(setStatus);
    void missingAirportPlans(flight).then(setMissingPlans);
  }, [flight]);

  // Also re-read when a preparation started elsewhere (after adding, in the background) ends.
  useEffect(() => {
    if (prep.phase !== 'running') refresh();
  }, [prep.phase, prep.airports, refresh]);
  useEffect(() => {
    if (!status || status.ready) return;
    let cancelled = false;
    estimateFlight(flight)
      .then(({ plan, worldBytes, terrainBytes, poiBytes }) => {
        if (cancelled) return;
        setEstimate({
          bytes: plan.estimatedBytes + worldBytes + terrainBytes + poiBytes,
          terrainBytes,
          poiBytes,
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
  const levelLabel = (level: string | null | undefined) => (level ? t(`flights.packLevel.${level}` as 'flights.packLevel.full', { defaultValue: level }) : null);
  const ready = !!status?.ready;
  const running = !ready && prep.phase === 'running';
  const measured = prep.step === 'world' || prep.step === 'corridor' || prep.step === 'terrain' || prep.step === 'pois';
  const warning = { ios: 'exclamationmark.triangle.fill', fallback: '⚠', color: colors.warning } as const;
  const failure = estimateError || prep.error;

  if (ready && status) {
    return (
      <SheetSection title={t('flights.offlineTitle')}>
        <SheetRow
          key="ready"
          icon={{ ios: 'checkmark.circle.fill', fallback: '✓', color: statusColor[scheme].onTime }}
          label={t('flightSheet.offlineReady')}
        />
        <SheetRow key="world" icon={{ ios: 'globe.europe.africa', fallback: '◍' }} label={t('flights.worldPack')} value={mb(status.world!.bytes)} />
        <SheetRow
          key="corridor"
          icon={{ ios: 'map', fallback: '▦' }}
          label={t('flights.corridorPack')}
          subtitle={levelLabel(status.corridor!.level)}
          value={mb(status.corridor!.bytes)}
        />
        {status.terrain ? (
          <SheetRow key="terrain" icon={{ ios: 'mountain.2', fallback: '▲' }} label={t('flights.terrainPack')} value={mb(status.terrain.bytes)} />
        ) : null}
        {status.pois ? <SheetRow key="pois" icon={{ ios: 'mappin.and.ellipse', fallback: '⌖' }} label={t('flights.poiPack')} value={mb(status.pois.bytes)} /> : (
          <SheetRow
            key="pois-missing"
            icon={{ ios: 'mappin.and.ellipse', fallback: '⌖' }}
            tone="accent"
            label={t('flights.poiMissing')}
            subtitle={t('flights.poiMissingHint')}
            busy={prep.phase === 'running'}
            disabled={prep.phase === 'running'}
            onPress={() => void runPrepare(flight).then(setStatus, () => undefined)}
          />
        )}
        {prep.airports ? (
          <SheetRow key="plans" icon={{ ios: 'airplane.circle', fallback: '✈' }} label={t('flights.preparingAirports')} busy />
        ) : missingPlans.length ? (
          <SheetRow
            key="plans-missing"
            icon={{ ios: 'airplane.circle', fallback: '✈' }}
            tone="accent"
            label={t('flights.airportPlansMissing', { list: missingPlans.join(', ') })}
            subtitle={t('flights.airportPlansMissingHint')}
            onPress={() => void runAirportPlans(flight)}
          />
        ) : null}
      </SheetSection>
    );
  }

  if (running) {
    const progress =
      prep.step === 'world'
        ? t('flights.preparingWorld', { percent })
        : prep.step === 'corridor'
          ? t('flights.preparingCorridor', { percent })
          : prep.step === 'terrain'
            ? t('flights.preparingTerrain', { percent })
            : prep.step === 'pois'
              ? t('flights.preparingPois', { percent })
              : t('flights.estimating');
    return (
      <SheetSection title={t('flights.offlineTitle')}>
        <SheetRow key="progress" icon={{ ios: 'arrow.down.circle', fallback: '↓', color: colors.accent }} label={progress} busy={!measured}>
          {measured ? (
            <View
              style={[styles.bar, { backgroundColor: colors.surfaceMuted }]}
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel={progress}
              accessibilityValue={{ min: 0, max: 100, now: percent }}
              accessibilityLiveRegion="polite"
            >
              <View style={[styles.barFill, { width: `${Math.max(2, percent)}%`, backgroundColor: colors.accent }]} />
            </View>
          ) : null}
        </SheetRow>
      </SheetSection>
    );
  }

  const tooLarge = !!estimate && !estimate.terrainFitsBudget;
  return (
    <SheetSection title={t('flights.offlineTitle')} footer={status ? t('flights.wifiHint', { max: mb(PACK_LIMIT_BYTES) }) : undefined}>
      <SheetRow key="state" icon={{ ios: 'icloud.and.arrow.down', fallback: '↓' }} label={t('flights.notReady')} />
      {estimate ? <SheetRow key="corridor" icon={{ ios: 'map', fallback: '▦' }} label={t('flights.corridorPack')} value={levelLabel(estimate.level)} /> : null}
      {estimate ? (
        <SheetRow key="terrain" icon={{ ios: 'mountain.2', fallback: '▲' }} label={t('flights.terrainPack')} value={mb(status?.terrain?.bytes ?? estimate.terrainBytes)} />
      ) : null}
      {estimate ? (
        <SheetRow key="pois" icon={{ ios: 'mappin.and.ellipse', fallback: '⌖' }} label={t('flights.poiPack')} value={mb(status?.pois?.bytes ?? estimate.poiBytes)} />
      ) : null}
      {tooLarge ? (
        <SheetRow key="too-large" icon={warning} label={t('flights.terrainTooLarge', { size: mb(estimate.terrainBytes), max: mb(PACK_LIMIT_BYTES) })} />
      ) : null}
      {!estimate && !estimateError && status ? <SheetRow key="estimating" label={t('flights.estimating')} busy /> : null}
      {failure ? <SheetRow key="error" icon={warning} label={t('flights.unavailable')} /> : null}
      {status ? (
        <SheetRow
          key="prepare"
          icon={{ ios: prep.phase === 'error' ? 'arrow.clockwise' : 'arrow.down.circle', fallback: prep.phase === 'error' ? '↻' : '↓' }}
          tone="accent"
          disabled={tooLarge}
          label={prep.phase === 'error' ? t('flights.retry') : estimate ? t('flights.prepare', { size: mb(estimate.bytes) }) : t('flights.prepareUnknown')}
          onPress={() => void runPrepare(flight).then(setStatus, () => undefined)}
        />
      ) : null}
    </SheetSection>
  );
}

function FlightSheet({ flight }: { flight: FlightRow }) {
  const clearance = useTabBarClearance();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const status = useFlightStatus(flight);
  // Current reports say nothing about a flight that is over: weather is shown from the day before on.
  const showWeather = daysFromToday(flight.departure_date) >= -1;
  const number = useDisplayFlightNumber(flight);
  const title = number ?? `${flight.dep_code} → ${flight.arr_code}`;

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
      <ScrollView
        testID="flight-details"
        contentInsetAdjustmentBehavior="automatic"
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={[styles.content, clearance]}
      >
        <FlightHero flight={flight} report={status.report} />
        <FlightStatusCard flight={flight} state={status} />
        <FlightDetailsSection flight={flight} report={status.report} />
        {showWeather ? (
          <SheetSection title={t('weather.title')} footer={t('weather.disclaimer')}>
            <AirportWeather key="dep" ident={flight.dep_ident} label={t('status.departure')} />
            <AirportWeather key="arr" ident={flight.arr_ident} label={t('status.arrival')} />
          </SheetSection>
        ) : null}
        <OfflineSection flight={flight} />
        <IncomingAircraftCard flight={flight} report={status.report} />
        <SheetSection>
          {status.hasNumber && status.hasKey ? (
            <SheetRow
              key="refresh"
              icon={{ ios: 'arrow.clockwise', fallback: '↻' }}
              label={status.busy ? t('status.refreshing') : t('status.refresh')}
              tone="accent"
              busy={status.busy}
              onPress={() => void status.refresh()}
            />
          ) : null}
          <SheetRow key="delete" icon={{ ios: 'trash', fallback: '✕' }} label={t('flights.delete')} tone="destructive" onPress={confirmDelete} />
        </SheetSection>
      </ScrollView>
    </>
  );
}

/**
 * Flight sheet for the `id` route param. Mounted by the Flights stack and by the Logbook stack, so
 * it only goes back within the stack it was opened in and never links by relative path.
 */
export default function FlightScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [result, setResult] = useState<{ id: string; flight: FlightRow | null; error: boolean } | null>(null);
  const [reloadIndex, setReloadIndex] = useState(0);

  useEffect(() => {
    let active = true;
    void getFlight(id)
      .then((flight) => active && setResult({ id, flight, error: false }))
      .catch(() => active && setResult({ id, flight: null, error: true }));
    return () => {
      active = false;
    };
  }, [id, reloadIndex]);

  const current = result?.id === id ? result : null;
  const flight = current?.flight;
  const loadError = current?.error === true;
  if (loadError) {
    return (
      <View style={[styles.center, styles.notFound, { backgroundColor: colors.background }]}>
        <AppText variant="headline" accessibilityRole="alert">{t('flights.loadErrorBody')}</AppText>
        <PrimaryButton label={t('flights.retry')} onPress={() => setReloadIndex((value) => value + 1)} />
        <PrimaryButton label={t('flights.backToFlights')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </View>
    );
  }
  if (flight === undefined) return <ActivityIndicator style={[styles.loading, { backgroundColor: colors.background }]} />;
  if (flight === null) {
    return (
      <View style={[styles.center, styles.notFound, { backgroundColor: colors.background }]}>
        <AppText variant="headline">{t('flights.notFound')}</AppText>
        <PrimaryButton label={t('flights.backToFlights')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </View>
    );
  }
  return <FlightSheet flight={flight} />;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.xl },
  notFound: { flex: 1, gap: spacing.lg, padding: spacing.lg },
  center: { alignItems: 'center', justifyContent: 'center' },
  loading: { flex: 1 },
  bar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 2 },
});
