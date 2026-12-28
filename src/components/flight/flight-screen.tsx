import { flightSign, isFlightOver, PACK_LIMIT_BYTES } from '@planar/shared';
import { router, Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AircraftSection } from '@/components/flight/aircraft-section';
import { CompensationSection } from '@/components/flight/compensation-section';
import { EncountersSection } from '@/components/flight/encounters-section';
import { LeaveSection } from '@/components/flight/leave-section';
import { MemoriesSection } from '@/components/flight/memories-section';
import { FlownSection } from '@/components/flight/flown-section';
import { FlightHero } from '@/components/flight/flight-hero';
import { FlightJourney, FlightSheetBar } from '@/components/flight/flight-journey';
import { useDisplayFlightNumber } from '@/components/flights/use-display-flight-number';
import { daysFromToday, useFlightStatus, type FlightStatusState } from '@/components/flight/use-flight-status';
import { AirportWeather } from '@/components/flight/weather-card';
import { useNow } from '@/components/flight/use-now';
import { flightView, placesOf } from '@/components/flight/view';
import { useFollowAircraft, useLiveAircraft } from '@/providers/live-aircraft';
import { FlightDetailsSection, FlightStatusCard } from '@/components/flight-status-card';
import { formatMegabytes } from '@/components/format';
import { InboundSection } from '@/components/flight/inbound-section';
import { SheetRow, SheetSection } from '@/components/kit/flight-sheet';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText, PrimaryButton } from '@/components/ui';
import { loadCities } from '@/db/cities';
import { getFlight, type FlightRow } from '@/db/flights';
import { useFlightsActivity } from '@/flights/activity';
import { confirmFlightDeletion } from '@/flights/confirm-delete';
import { isFlightPrivate, listFriends } from '@/friends/store';
import { useFriendsActivity } from '@/friends/activity';
import { keepFlightPrivate } from '@/friends/sync';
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

/** What is public about a flight: status, real times, aircraft, route and weather. Shown for a friend's as well. */
export function FlightFacts({ flight, status, over, children }: {
  flight: FlightRow;
  status: FlightStatusState;
  over: boolean;
  /** What only concerns the user, right under the times. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  // Current reports say nothing about a flight that is over: weather is shown from the day before on.
  const now = useNow();
  const live = useLiveAircraft(flight.id);
  const { report } = status;
  const { moment } = flightView(flight, report, live?.position ?? null, now);
  const statusShown = !(over && (flight.dep_actual_at !== null || flight.arr_actual_at !== null)) && !!report;
  const sign = statusShown ? flightSign(placesOf(flight, report), moment, now, report.formerGate) : null;
  const showWeather = daysFromToday(flight.departure_date) >= -1;
  return (
    <>
      {/* Once the real times are saved, they replace the status, which is only kept a few days. */}
      {over && (flight.dep_actual_at !== null || flight.arr_actual_at !== null) ? null : <FlightStatusCard flight={flight} state={status} sign={sign} unconfirmed={moment.kind === 'assumedLanded'} />}
      {over ? <FlownSection flight={flight} /> : null}
      {over || flight.cancelled_at !== null ? null : <InboundSection flight={flight} report={status.report} />}
      {children}
      <FlightDetailsSection flight={flight} report={status.report} sign={sign} />
      <AircraftSection flight={flight} report={status.report} />
      {showWeather ? (
        <SheetSection title={t('weather.title')} footer={t('weather.disclaimer')}>
          <AirportWeather key="dep" ident={flight.dep_ident} label={t('status.departure')} />
          <AirportWeather key="arr" ident={flight.arr_ident} label={t('status.arrival')} />
        </SheetSection>
      ) : null}
    </>
  );
}

/** Asks for the status now. */
export function RefreshRow({ status, over }: { status: FlightStatusState; over: boolean }) {
  const { t } = useTranslation();
  return (
    <SheetRow
      icon={{ ios: 'arrow.clockwise', fallback: '↻' }}
      label={status.busy ? t('status.refreshing') : t(over ? 'flown.fetch' : 'status.refresh')}
      tone="accent"
      busy={status.busy}
      onPress={() => void status.refresh()}
    />
  );
}

/** Leave the flight; opened from a link on its own, there is nothing beneath it to go back to. */
const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Everything about a flight below its heading, shared by the map sheet and the Logbook page. */
function FlightSections({ flight, status }: { flight: FlightRow; status: FlightStatusState }) {
  const { t } = useTranslation();
  const [openedAt] = useState(() => new Date());
  const over = isFlightOver(flight, status.report, openedAt);

  const confirmDelete = () =>
    confirmFlightDeletion(t, { onDelete: () => void deleteFlightAndPacks(flight.id).then(() => (leave(), syncReminders())) });

  return (
    <>
      <FlightFacts flight={flight} status={status} over={over}>
        {over || flight.cancelled_at !== null ? <CompensationSection flight={flight} report={status.report} /> : null}
        {over || flight.cancelled_at !== null ? null : <LeaveSection flight={flight} report={status.report} now={openedAt} />}
        {flight.cancelled_at === null ? <EncountersSection flight={flight} over={over} /> : null}
      </FlightFacts>
      {over && flight.cancelled_at === null ? <MemoriesSection flight={flight} /> : null}
      {over || flight.cancelled_at !== null ? null : <OfflineSection flight={flight} />}
      <SharingSection flight={flight} />
      <SheetSection>
        {status.hasNumber && status.hasKey ? <RefreshRow key="refresh" status={status} over={over} /> : null}
        <SheetRow key="delete" icon={{ ios: 'trash', fallback: '✕' }} label={t('flights.delete')} tone="destructive" onPress={confirmDelete} />
      </SheetSection>
    </>
  );
}

/** Keeps one flight out of what friends see. Only there once something is shared. */
function SharingSection({ flight }: { flight: FlightRow }) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState<boolean | null>(null);
  const waiting = useFriendsActivity((s) => s.unsent || s.offline);
  useEffect(() => {
    let active = true;
    void Promise.all([listFriends(), isFlightPrivate(flight.id)])
      .then(([friends, hidden]) => {
        const sharing = friends.some(({ share }) => share?.state === 'joined' || share?.state === 'invited');
        if (active) setVisible(sharing ? !hidden : null);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [flight.id]);
  if (visible === null) return null;
  const change = (on: boolean) => {
    setVisible(on);
    void keepFlightPrivate(flight.id, !on).catch(() => setVisible(!on));
  };
  return (
    <SheetSection footer={t(visible ? 'friends.flightVisible' : waiting ? 'friends.flightHiding' : 'friends.flightPrivate')}>
      <SheetRow icon={{ ios: 'person.2', fallback: '●' }} label={t('friends.flightShared')} toggle={{ value: visible, onChange: change }} />
    </SheetSection>
  );
}

/** Flight page of the Logbook, with its own still map. */
function FlightPage({ flight }: { flight: FlightRow }) {
  const clearance = useTabBarClearance();
  const { colors } = useTheme();
  const status = useFlightStatus(flight);
  const number = useDisplayFlightNumber(flight);
  return (
    <>
      <Stack.Screen options={{ title: number ?? `${flight.dep_code} → ${flight.arr_code}` }} />
      <ScrollView
        testID="flight-details"
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={[styles.content, clearance]}
      >
        <FlightHero flight={flight} report={status.report} />
        <FlightSections flight={flight} status={status} />
      </ScrollView>
    </>
  );
}

/** Sheet over a map that shows the route: it starts with the journey. */
export function FlightSheetLayout({ flight, status, onClose, children }: { flight: FlightRow; status: FlightStatusState; onClose: () => void; children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  const { colors } = useTheme();
  const [cities, setCities] = useState<Record<string, string>>({});
  const now = useNow();
  useFollowAircraft(flight, status.report);
  const live = useLiveAircraft(flight.id);
  const view = flightView(flight, status.report, live?.position ?? null, now);
  useEffect(() => {
    let active = true;
    void loadCities([flight]).then((c) => active && setCities(c));
    return () => {
      active = false;
    };
  }, [flight]);

  return (
    <ScrollView
      testID="flight-details"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="interactive"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: bottom + spacing.xl }}
      stickyHeaderIndices={[0]}
    >
      <FlightSheetBar flight={flight} onClose={onClose} />
      <View style={styles.content}>
        <FlightJourney flight={flight} report={status.report} view={view} cities={cities} now={now} />
        {children}
      </View>
    </ScrollView>
  );
}

function FlightSheet({ flight }: { flight: FlightRow }) {
  const status = useFlightStatus(flight);
  return (
    <FlightSheetLayout flight={flight} status={status} onClose={leave}>
      <FlightSections flight={flight} status={status} />
    </FlightSheetLayout>
  );
}

/** Close the sheet when another tab takes over (settings, in flight): it would stay on top of it. */
export function useCloseWithTab(enabled: boolean) {
  const navigation = useNavigation();
  useEffect(() => {
    if (!enabled) return;
    return navigation.addListener('blur', () => {
      const state = navigation.getState();
      const parentMoved = !!state && state.routes[state.index ?? 0]?.name === 'flight/[id]';
      if (parentMoved && navigation.canGoBack()) navigation.goBack();
    });
  }, [enabled, navigation]);
}

/**
 * The flight of the `id` route param: a sheet over the map in the Flights stack, a page in the
 * Logbook stack. It only goes back within the stack it was opened in and never links by relative path.
 */
export default function FlightScreen({ sheet = false }: { sheet?: boolean }) {
  useCloseWithTab(sheet);
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [result, setResult] = useState<{ id: string; flight: FlightRow | null; error: boolean } | null>(null);
  const [reloadIndex, setReloadIndex] = useState(0);
  const version = useFlightsActivity((s) => s.version);

  useEffect(() => {
    // Read again when real times or a cancellation are saved: the version must be used, or the React compiler drops it.
    let active = version >= 0;
    void getFlight(id)
      .then((flight) => active && setResult({ id, flight, error: false }))
      .catch(() => active && setResult({ id, flight: null, error: true }));
    return () => {
      active = false;
    };
  }, [id, reloadIndex, version]);

  const current = result?.id === id ? result : null;
  const flight = current?.flight;
  const loadError = current?.error === true;
  if (loadError) {
    return (
      <View style={[styles.center, styles.notFound, { backgroundColor: colors.background }]}>
        <AppText variant="headline" accessibilityRole="alert">{t('flights.loadErrorBody')}</AppText>
        <PrimaryButton label={t('flights.retry')} onPress={() => setReloadIndex((value) => value + 1)} />
        <PrimaryButton label={t('flights.backToFlights')} onPress={leave} />
      </View>
    );
  }
  if (flight === undefined) return <ActivityIndicator style={[styles.loading, { backgroundColor: colors.background }]} />;
  if (flight === null) {
    return (
      <View style={[styles.center, styles.notFound, { backgroundColor: colors.background }]}>
        <AppText variant="headline">{t('flights.notFound')}</AppText>
        <PrimaryButton label={t('flights.backToFlights')} onPress={leave} />
      </View>
    );
  }
  return sheet ? <FlightSheet flight={flight} /> : <FlightPage flight={flight} />;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.xl },
  notFound: { flex: 1, gap: spacing.lg, padding: spacing.lg },
  center: { alignItems: 'center', justifyContent: 'center' },
  loading: { flex: 1 },
  bar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 2 },
});
