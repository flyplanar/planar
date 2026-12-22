import { connectionBetween, departureInstantOf, distanceM, flightPhase, localDateString, type FlightStatusReport } from '@planar/shared';
import { router, Stack, useFocusEffect, usePathname } from 'expo-router';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useCallback, useEffect, useState } from 'react';
import type { SFSymbol } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyFlights } from '@/components/flights/empty-flights';
import { FlightCard } from '@/components/flights/flight-card';
import { ConnectionLink } from '@/components/flights/connection-link';
import { CurrentFlightBanner } from '@/components/flights/current-flight-banner';
import { withAlpha } from '@/components/flights/flight-meta';
import { FlightsMap } from '@/components/flights/flights-map';
import { FriendsSection } from '@/components/friends/friends-section';
import { FLIGHT_SHEET_REST } from '@/components/flight/sheet-detents';
import { Glyph } from '@/components/flights/glyph';
import { GroupRow, InsetGroup, SectionHeader } from '@/components/flights/inset-group';
import { formatKm } from '@/components/format';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText, PrimaryButton } from '@/components/ui';
import { loadCities } from '@/db/cities';
import { getFlightStatus } from '@/db/flight-status';
import { getFlight, listFlights, type FlightRow } from '@/db/flights';
import { refreshFriendStatuses } from '@/friends/status';
import { useUpcomingFriendFlights } from '@/friends/use-friends';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { useTracking } from '@/tracking/store';

const SHEET_RADIUS = 28;
/** Settles without going past its target, like a system sheet: an overshoot would show the map under it. */
const SHEET_SPRING = { duration: 380, dampingRatio: 1 };

interface ScreenData {
  /** Flights that may still be ahead or under way: from yesterday on (overnight flights). */
  flights: FlightRow[];
  /** Flights of earlier days, already in the logbook. */
  earlier: number;
  reports: Record<string, FlightStatusReport | null>;
  cities: Record<string, string>;
}

async function loadScreen(): Promise<ScreenData> {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const { upcoming, past } = await listFlights(localDateString(yesterday));
  const [reports, cities] = await Promise.all([
    Promise.all(upcoming.map(async (f) => [f.id, f.carrier && f.number ? await getFlightStatus(f.id).catch(() => null) : null] as const)).then(
      (entries) => Object.fromEntries(entries),
    ),
    loadCities(upcoming),
  ]);
  return { flights: upcoming, earlier: past.length, reports, cities };
}

type Reports = Record<string, FlightStatusReport | null>;

/** Ahead of time order: by day, then by the best known departure time (unknown times last). */
function byDeparture(reports: Reports) {
  return (a: FlightRow, b: FlightRow) =>
    a.departure_date.localeCompare(b.departure_date) ||
    (departureInstantOf(a, reports[a.id]) ?? Number.MAX_SAFE_INTEGER) - (departureInstantOf(b, reports[b.id]) ?? Number.MAX_SAFE_INTEGER);
}

/**
 * Flights still worth showing, split into the journey under way (flights in the air or landed less
 * than an hour ago, plus the connections that follow them) and the ones ahead.
 */
function splitFlights(flights: readonly FlightRow[], reports: Reports, now: Date): { current: FlightRow[]; upcoming: FlightRow[] } {
  const current: FlightRow[] = [];
  const upcoming: FlightRow[] = [];
  const active = flights
    .map((flight) => ({ flight, phase: flightPhase(flight, reports[flight.id], now) }))
    .filter(({ phase }) => phase !== 'over')
    .sort((a, b) => byDeparture(reports)(a.flight, b.flight));
  for (const { flight, phase } of active) {
    const previous = current.at(-1);
    const continues = !upcoming.length && previous && connectionBetween(previous, reports[previous.id], flight, reports[flight.id]);
    (phase === 'current' || continues ? current : upcoming).push(flight);
  }
  return { current, upcoming };
}

/** Flight cards in order, with a link between consecutive flights of one journey. */
function FlightList({ flights, reports, cities, now }: { flights: FlightRow[]; reports: Reports; cities: Record<string, string>; now: Date }) {
  return flights.map((flight, index) => {
    const previous = index ? flights[index - 1]! : null;
    const connection = previous ? connectionBetween(previous, reports[previous.id], flight, reports[flight.id]) : null;
    return (
      <View key={flight.id} style={styles.section}>
        {connection ? <ConnectionLink connection={connection} code={previous!.arr_code} /> : null}
        <FlightCard flight={flight} report={reports[flight.id]} cities={cities} now={now} />
      </View>
    );
  });
}

/** Flight whose sheet is open over this screen (route `/flight/[id]`), read again if it is not listed. */
function useOpenFlight(listed: readonly FlightRow[]): { id: string | null; flight: FlightRow | null } {
  const id = /^\/flight\/([^/]+)$/.exec(usePathname())?.[1] ?? null;
  const known = id ? listed.find((f) => f.id === id) : undefined;
  const [fetched, setFetched] = useState<FlightRow | null>(null);
  const missing = id && !known ? id : null;
  useEffect(() => {
    if (!missing) return;
    let active = true;
    void getFlight(missing)
      .then((flight) => active && setFetched(flight))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [missing]);
  return { id, flight: known ?? (fetched && fetched.id === id ? fetched : null) };
}

/** Round button beside the large title, tinted with the accent like a system bordered button. */
function HeaderButton({ testID, icon, fallback, label, onPress }: { testID: string; icon: SFSymbol; fallback: string; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.headerButton, { backgroundColor: withAlpha(colors.accent, 0.14), opacity: pressed ? 0.6 : 1 }]}
    >
      <Glyph ios={icon} fallback={fallback} size={18} color={colors.accent} />
    </Pressable>
  );
}

export default function FlightsScreen() {
  const clearance = useTabBarClearance();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const trackingStatus = useTracking((s) => s.status);
  const trackingMode = useTracking((s) => s.mode);
  const trackingFlightId = useTracking((s) => s.flightId);
  const [data, setData] = useState<ScreenData | null>(null);
  const [failedLoad, setFailedLoad] = useState<number | null>(null);
  const loadError = failedLoad !== null;
  const [reloadIndex, setReloadIndex] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [sheetCollapsed, setSheetCollapsed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setNow(new Date());
      setFailedLoad(null);
      loadScreen()
        .then((d) => active && setData(d))
        // "Retry" changes the number, which runs this effect again: it must be used, or the React compiler drops it.
        .catch(() => active && setFailedLoad(reloadIndex));
      // Keep the countdowns fresh while the list is on screen.
      const timer = setInterval(() => setNow(new Date()), 60_000);
      return () => {
        active = false;
        clearInterval(timer);
      };
    }, [reloadIndex]),
  );

  const friends = useUpcomingFriendFlights();
  useFocusEffect(
    useCallback(() => {
      void refreshFriendStatuses();
    }, []),
  );

  const add = () => router.push('/add');
  const openFlight = (id: string) => router.push({ pathname: '/flight/[id]', params: { id } });
  const heroHeight = insets.top + Math.round(Math.min(320, Math.max(210, height * 0.3)));
  const expandedTop = heroHeight;
  const collapsedTop = Math.min(height - 180, Math.max(expandedTop + 120, height * 0.68));
  const sheetTop = useSharedValue(expandedTop);
  const dragStartTop = useSharedValue(expandedTop);
  const sheetStyle = useAnimatedStyle(() => ({ top: sheetTop.get() }));
  const sheetPan = usePanGesture({
    minDistance: 4,
    onBegin: () => {
      dragStartTop.set(sheetTop.get());
    },
    onUpdate: (event) => {
      sheetTop.set(Math.max(expandedTop, Math.min(collapsedTop, dragStartTop.get() + event.translationY)));
    },
    onDeactivate: () => {
      const collapsed = sheetTop.get() > (expandedTop + collapsedTop) / 2;
      sheetTop.set(withSpring(collapsed ? collapsedTop : expandedTop, SHEET_SPRING));
      runOnJS(setSheetCollapsed)(collapsed);
    },
  });

  const open = useOpenFlight(data?.flights ?? []);
  // The list steps aside while a flight is open: only its route and its sheet remain on the map.
  const restTop = open.id ? height + SHEET_RADIUS : sheetCollapsed ? collapsedTop : expandedTop;
  useEffect(() => {
    sheetTop.set(withSpring(restTop, SHEET_SPRING));
  }, [restTop, sheetTop]);

  const toggleSheet = () => setSheetCollapsed((collapsed) => !collapsed);
  // Flights leave this tab for the logbook an hour after landing, also while the screen stays open.
  const reports = data?.reports ?? {};
  const { current, upcoming } = splitFlights(data?.flights ?? [], reports, now);
  const active = [...current, ...upcoming];
  const logged = data ? data.earlier + data.flights.length - active.length : 0;
  const currentFlight = trackingStatus === 'tracking' && trackingFlightId
    ? (data?.flights ?? []).find((flight) => flight.id === trackingFlightId) ?? null
    : null;
  const mapFlights = currentFlight
    ? [currentFlight, ...active.filter((flight) => flight.id !== currentFlight.id)]
    : active;
  const empty = data !== null && !active.length && !logged;
  const totalKm = active.reduce((sum, f) => sum + distanceM({ lat: f.dep_lat, lon: f.dep_lon }, { lat: f.arr_lat, lon: f.arr_lon }), 0);
  const summary = !data
    ? loadError
      ? t('flights.loadError')
      : ' '
    : active.length
      ? `${upcoming.length ? t('flights.upcomingCount', { count: upcoming.length }) : t('flights.currentCount', { count: current.length })} · ${t('flights.upcomingDistance', { distance: formatKm(totalKm, i18n.language) })}`
      : logged
        ? t('flights.pastCount', { count: logged })
        : t('flights.firstTakeoff');

  return (
    <GestureHandlerRootView style={[styles.fill, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <FlightsMap
        flights={mapFlights}
        focused={open.flight}
        cities={data?.cities ?? {}}
        visibleBottom={open.id ? Math.round(insets.top + (height - insets.top) * (1 - FLIGHT_SHEET_REST)) : sheetCollapsed ? collapsedTop : expandedTop}
        onOpen={openFlight}
      />
      <Animated.View
        style={[
          styles.sheet,
          sheetStyle,
          {
            backgroundColor: colors.background,
            boxShadow: `0 -4px 20px ${withAlpha('#000000', scheme === 'dark' ? 0.5 : 0.12)}`,
          },
        ]}
      >
        <GestureDetector gesture={sheetPan}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('flights.myFlights')}
            accessibilityState={{ expanded: !sheetCollapsed }}
            onPress={toggleSheet}
            style={styles.sheetHandleWrap}
          >
            <View style={[styles.sheetHandle, { backgroundColor: colors.textMuted }]} />
          </Pressable>
        </GestureDetector>

        <ScrollView
          style={styles.sheetScroll}
          contentInsetAdjustmentBehavior="never"
          scrollIndicatorInsets={{ bottom: clearance.paddingBottom }}
          contentContainerStyle={[styles.sheetContent, { paddingBottom: clearance.paddingBottom + spacing.lg }]}
        >
          <View style={styles.header}>
            <View style={styles.headerText}>
              <AppText variant="display" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
                {t('flights.myFlights')}
              </AppText>
              <AppText variant="callout" muted style={styles.tabular}>
                {summary}
              </AppText>
            </View>
            <HeaderButton testID="friends-header" icon="person.2.fill" fallback="●" label={t('friends.title')} onPress={() => router.push('/friends')} />
            <HeaderButton testID="flight-add-header" icon="plus" fallback="+" label={t('flights.add')} onPress={add} />
          </View>

          {currentFlight ? <CurrentFlightBanner flight={currentFlight} mode={trackingMode ?? 'gnss'} /> : null}

          {!data && loadError ? (
            <View style={styles.loadFailure} accessibilityLiveRegion="polite">
              <AppText accessibilityRole="alert">{t('flights.loadErrorBody')}</AppText>
              <PrimaryButton label={t('flights.retry')} onPress={() => setReloadIndex((n) => n + 1)} />
            </View>
          ) : null}

          {empty ? <EmptyFlights onAdd={add} /> : null}

          {current.length ? (
            <View style={styles.section}>
              <SectionHeader title={t('flights.current')} count={current.length} />
              <FlightList flights={current} reports={reports} cities={data?.cities ?? {}} now={now} />
            </View>
          ) : null}

          {upcoming.length ? (
            <View style={styles.section}>
              <SectionHeader title={t('flights.upcoming')} count={upcoming.length} />
              <FlightList flights={upcoming} reports={reports} cities={data?.cities ?? {}} now={now} />
            </View>
          ) : data && logged && !current.length ? (
            <View style={styles.section}>
              <SectionHeader title={t('flights.upcoming')} />
              <InsetGroup>
                <GroupRow icon="calendar" fallback="▢" label={t('flights.noUpcoming')} />
                <GroupRow testID="flight-add" icon="plus.circle.fill" fallback="+" label={t('flights.add')} onPress={add} />
                <GroupRow icon="book" fallback="▤" label={t('flights.openLogbook')} onPress={() => router.navigate('/logbook')} last />
              </InsetGroup>
            </View>
          ) : null}

          <FriendsSection data={friends} now={now} />
        </ScrollView>
      </Animated.View>
      <View
        pointerEvents="none"
        style={[
          styles.statusFade,
          {
            height: insets.top + spacing.xl,
            backgroundImage: `linear-gradient(180deg, ${colors.background} 55%, ${withAlpha(colors.background, 0)})`,
          },
        ]}
      />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  statusFade: { position: 'absolute', top: 0, left: 0, right: 0 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    overflow: 'hidden',
  },
  sheetScroll: { flex: 1 },
  sheetContent: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs, gap: spacing.xl },
  sheetHandleWrap: { height: spacing.lg + spacing.sm, alignItems: 'center', justifyContent: 'center' },
  sheetHandle: { width: 34, height: 4, borderRadius: radius.pill, opacity: 0.55 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  headerText: { flex: 1, minWidth: 0 },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadFailure: { gap: spacing.md },
  section: { gap: spacing.sm + 2 },
});
