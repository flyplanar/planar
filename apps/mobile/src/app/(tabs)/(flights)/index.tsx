import { distanceM, localDateString, type FlightStatusReport } from '@planar/shared';
import { router, Stack, useFocusEffect } from 'expo-router';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BoardingTag } from '@/components/flights/boarding-tag';
import { EmptyFlights } from '@/components/flights/empty-flights';
import { withAlpha } from '@/components/flights/flight-meta';
import { FlightsMap } from '@/components/flights/flights-map';
import { Glyph } from '@/components/flights/glyph';
import { PastFlights } from '@/components/flights/past-flights';
import { formatKm } from '@/components/format';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText } from '@/components/ui';
import { getAirportByCode } from '@/db/airports';
import { getFlightStatus } from '@/db/flight-status';
import { listFlights, type FlightRow } from '@/db/flights';
import { brand } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const SHEET_RADIUS = 28;

interface ScreenData {
  upcoming: FlightRow[];
  past: FlightRow[];
  reports: Record<string, FlightStatusReport | null>;
  cities: Record<string, string>;
}

/** City names by airport ident, kept for the session (the airports database is read-only). */
const cityCache = new Map<string, string | null>();

async function loadCities(flights: readonly FlightRow[]): Promise<Record<string, string>> {
  const idents = [...new Set(flights.flatMap((f) => [f.dep_ident, f.arr_ident]))];
  await Promise.all(
    idents
      .filter((id) => !cityCache.has(id))
      .map((id) =>
        getAirportByCode(id)
          .then((a) => cityCache.set(id, a?.city ?? null))
          .catch(() => undefined),
      ),
  );
  const out: Record<string, string> = {};
  for (const id of idents) {
    const city = cityCache.get(id);
    if (city) out[id] = city;
  }
  return out;
}

async function loadScreen(): Promise<ScreenData> {
  const { upcoming, past } = await listFlights(localDateString(new Date()));
  const [reports, cities] = await Promise.all([
    Promise.all(upcoming.map(async (f) => [f.id, f.carrier && f.number ? await getFlightStatus(f.id).catch(() => null) : null] as const)).then(
      (entries) => Object.fromEntries(entries),
    ),
    loadCities(upcoming),
  ]);
  return { upcoming, past, reports, cities };
}

function SectionTitle({ title, count, tint }: { title: string; count: number; tint: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionTitle}>
      <AppText variant="title" accessibilityRole="header" style={styles.heavy}>
        {title}
      </AppText>
      <View style={[styles.countChip, { backgroundColor: withAlpha(tint, 0.18) }]} accessibilityElementsHidden importantForAccessibility="no">
        <AppText variant="caption" style={[styles.heavy, styles.tabular, { color: colors.text }]}>
          {count}
        </AppText>
      </View>
    </View>
  );
}

function AddPill({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Pressable
      testID="flight-add"
      accessibilityRole="button"
      accessibilityLabel={t('flights.add')}
      onPress={onPress}
      style={({ pressed }) => [
        styles.addPill,
        {
          backgroundColor: colors.accent,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Glyph ios="plus" fallback="+" size={15} color={colors.accentText} />
      <AppText variant="headline" numberOfLines={1} style={{ color: colors.accentText }}>
        {t('flights.add')}
      </AppText>
    </Pressable>
  );
}

export default function FlightsScreen() {
  const clearance = useTabBarClearance();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [data, setData] = useState<ScreenData | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [sheetCollapsed, setSheetCollapsed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setNow(new Date());
      void loadScreen().then((d) => active && setData(d));
      // Keep the countdowns fresh while the list is on screen.
      const timer = setInterval(() => setNow(new Date()), 60_000);
      return () => {
        active = false;
        clearInterval(timer);
      };
    }, []),
  );

  const add = () => router.push('/add');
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
      sheetTop.set(withSpring(collapsed ? collapsedTop : expandedTop, { damping: 24, stiffness: 220 }));
      runOnJS(setSheetCollapsed)(collapsed);
    },
  });

  useEffect(() => {
    sheetTop.set(withSpring(sheetCollapsed ? collapsedTop : expandedTop, { damping: 24, stiffness: 220 }));
  }, [collapsedTop, expandedTop, sheetCollapsed, sheetTop]);

  const toggleSheet = () => setSheetCollapsed((collapsed) => !collapsed);
  const upcoming = data?.upcoming ?? [];
  const past = data?.past ?? [];
  const empty = data !== null && !upcoming.length && !past.length;
  const totalKm = upcoming.reduce((sum, f) => sum + distanceM({ lat: f.dep_lat, lon: f.dep_lon }, { lat: f.arr_lat, lon: f.arr_lon }), 0);
  const summary = !data
    ? ' '
    : upcoming.length
      ? `${t('flights.upcomingCount', { count: upcoming.length })} · ${t('flights.upcomingDistance', { distance: formatKm(totalKm, i18n.language) })}`
      : past.length
        ? t('flights.pastCount', { count: past.length })
        : t('flights.firstTakeoff');

  return (
    <GestureHandlerRootView style={[styles.fill, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <FlightsMap
        flights={upcoming.length ? upcoming : past}
        muted={!upcoming.length}
        bottomInset={height - expandedTop}
        style={StyleSheet.absoluteFill}
      />
      <Animated.View
        style={[
          styles.sheet,
          sheetStyle,
          {
            backgroundColor: colors.background,
            boxShadow: `0 -8px 24px ${withAlpha(brand.night[0], 0.18)}`,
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
              <AppText variant="display" accessibilityRole="header" style={styles.heavy}>
                {t('flights.myFlights')}
              </AppText>
              <AppText variant="callout" muted style={styles.tabular}>
                {summary}
              </AppText>
            </View>
            {empty ? null : <AddPill onPress={add} />}
          </View>

          {empty ? <EmptyFlights onAdd={add} /> : null}

          {upcoming.length ? (
            <View style={styles.section}>
              <SectionTitle title={t('flights.upcoming')} count={upcoming.length} tint={brand.lagoon[0]} />
              {upcoming.map((f) => (
                <BoardingTag key={f.id} flight={f} report={data?.reports[f.id]} cities={data?.cities ?? {}} now={now} />
              ))}
            </View>
          ) : data && past.length ? (
            <View style={[styles.nothingPlanned, { borderColor: colors.border }]}>
              <Glyph ios="sun.horizon" fallback="☀" size={22} color={brand.sunset[0]} />
              <AppText variant="callout" muted style={styles.flex}>
                {t('flights.noUpcoming')}
              </AppText>
            </View>
          ) : null}

          {past.length ? (
            <View style={styles.section}>
              <SectionTitle title={t('flights.past')} count={past.length} tint={colors.textMuted} />
              <PastFlights flights={past} />
            </View>
          ) : null}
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
  flex: { flex: 1 },
  heavy: { fontWeight: '800' },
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
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerText: { flexGrow: 1, flexShrink: 1, minWidth: 160 },
  addPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
  },
  section: { gap: spacing.md },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  countChip: {
    borderRadius: radius.pill,
    minWidth: 26,
    height: 26,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nothingPlanned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
});
