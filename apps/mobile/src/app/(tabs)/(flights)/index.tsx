import { distanceM, localDateString, type FlightStatusReport } from '@planar/shared';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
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
import { brand, gradient } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const SHEET_RADIUS = 30;
const ADD_INK = '#2A0B12';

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
  return (
    <Pressable
      testID="flight-add"
      accessibilityRole="button"
      accessibilityLabel={t('flights.add')}
      onPress={onPress}
      style={({ pressed }) => [
        styles.addPill,
        {
          backgroundImage: gradient('sunset', 120),
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Glyph ios="plus" fallback="+" size={15} color={ADD_INK} />
      <AppText variant="headline" numberOfLines={1} style={{ color: ADD_INK }}>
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
  const heroHeight = insets.top + Math.round(Math.min(360, Math.max(240, height * 0.36)));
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
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <FlightsMap
        flights={upcoming.length ? upcoming : past}
        muted={!upcoming.length}
        bottomInset={SHEET_RADIUS + spacing.lg}
        style={[styles.map, { height: heroHeight + SHEET_RADIUS + spacing.lg }]}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        scrollIndicatorInsets={{
          top: heroHeight,
          bottom: clearance.paddingBottom,
        }}
      >
        <View style={{ height: heroHeight }} pointerEvents="none" />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.background,
              minHeight: height - insets.top,
              paddingBottom: clearance.paddingBottom + spacing.lg,
              boxShadow: `0 -8px 24px ${withAlpha(brand.night[0], 0.18)}`,
            },
          ]}
        >
          <View style={styles.accentBar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {[brand.sunset[0], brand.sunset[1], brand.lagoon[0], brand.meadow[1]].map((c) => (
              <View key={c} style={[styles.accentSegment, { backgroundColor: c }]} />
            ))}
          </View>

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
        </View>
      </ScrollView>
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
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  heavy: { fontWeight: '800' },
  tabular: { fontVariant: ['tabular-nums'] },
  map: { position: 'absolute', top: 0, left: 0, right: 0 },
  statusFade: { position: 'absolute', top: 0, left: 0, right: 0 },
  sheet: {
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.xl,
  },
  accentBar: { flexDirection: 'row', alignSelf: 'center', gap: 4 },
  accentSegment: { width: 14, height: 5, borderRadius: 3 },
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
    borderRadius: radius.pill,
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
