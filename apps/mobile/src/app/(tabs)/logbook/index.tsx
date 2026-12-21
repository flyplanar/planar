import { convertAltitude, formatDuration } from '@planar/shared';
import { computeBadges, earthLaps, EARTH_EQUATOR_CIRCUMFERENCE, EARTH_MOON_MEAN_DISTANCE, moonProgress, totals, yearRecap, yearsWithFlights } from '@planar/stats';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { formatKm } from '@/components/format';
import { Globe, type GlobeAirport, type GlobeRoute } from '@/components/logbook/globe';
import { FunTile, TotalTile, tileGrid } from '@/components/logbook/fun-tile';
import { Glyph } from '@/components/logbook/glyph';
import { BadgesCard, MapCard } from '@/components/logbook/link-cards';
import { TrackRow } from '@/components/logbook/track-row';
import { YearHero } from '@/components/logbook/year-hero';
import { AppText, Card, EmptyState, PrimaryButton } from '@/components/ui';
import { shareTextReport } from '@/logbook/export';
import { importTrack } from '@/logbook/import';
import { loadLogbook, toLoggedFlight, type LogbookEntry } from '@/logbook/summaries';
import { useSettings } from '@/settings/store';
import { brand, routeColor, statusColor } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { useTabBarClearance } from '@/components/tab-clearance';

/** Height of Mount Everest (m), for the altitude tile caption. */
const EVEREST_M = 8849;

export default function LogbookScreen() {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const { altitudeUnit } = useSettings();
  const [entries, setEntries] = useState<LogbookEntry[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadLogbook().then((e) => active && setEntries(e));
      return () => {
        active = false;
      };
    }, []),
  );

  const real = useMemo(() => entries?.filter((e) => !e.simulated) ?? [], [entries]);
  const globe = useMemo(() => {
    const routes: GlobeRoute[] = [];
    const airports = new Map<string, GlobeAirport>();
    for (const entry of real) {
      const { dep_lat, dep_lon, arr_lat, arr_lon } = entry;
      if (
        dep_lat === null || dep_lon === null || arr_lat === null || arr_lon === null ||
        ![dep_lat, dep_lon, arr_lat, arr_lon].every(Number.isFinite) ||
        Math.abs(dep_lat) > 90 || Math.abs(arr_lat) > 90 || Math.abs(dep_lon) > 180 || Math.abs(arr_lon) > 180
      ) continue;

      const departure = { latitude: dep_lat, longitude: dep_lon };
      const arrival = { latitude: arr_lat, longitude: arr_lon };
      routes.push({
        id: entry.id,
        coordinates: [departure, arrival],
        color: routeColor(entry.dep_code ?? '', entry.arr_code ?? ''),
      });
      const addAirport = (code: string | null, point: typeof departure, end: 'dep' | 'arr') => {
        const key = code?.trim().toUpperCase() || `${point.latitude.toFixed(5)}:${point.longitude.toFixed(5)}`;
        if (!airports.has(key)) {
          airports.set(key, {
            id: key || `${entry.id}:${end}`,
            ...point,
            color: brand.lagoon[0],
          });
        }
      };
      addAirport(entry.dep_code, departure, 'dep');
      addAirport(entry.arr_code, arrival, 'arr');
    }
    return { routes, airports: [...airports.values()] };
  }, [real]);
  const sum = totals(real.map((e) => e.stats));
  const logged = useMemo(() => real.map(toLoggedFlight), [real]);
  const years = useMemo(() => yearsWithFlights(logged), [logged]);
  const [pickedYear, setPickedYear] = useState<number | null>(null);
  const year = pickedYear !== null && years.includes(pickedYear) ? pickedYear : (years[0] ?? null);
  const recap = useMemo(() => (year === null ? null : yearRecap(logged, year)), [logged, year]);
  const badges = useMemo(() => computeBadges(logged), [logged]);
  const pct = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 2 });
  const nf = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });

  const runImport = async () => {
    const r = await importTrack();
    if (r.kind === 'ok') router.push({ pathname: '/logbook/track/[id]', params: { id: r.trackId } });
    else if (r.kind === 'error') Alert.alert(t('logbook.importError'), r.message);
  };

  const shareRecap = async () => {
    if (!recap) return;
    const longest = recap.longest
      ? `${recap.longest.from && recap.longest.to ? `${recap.longest.from}–${recap.longest.to}` : t('logbook.unknownRoute')} · ${formatKm(recap.longest.distanceM, i18n.language)}`
      : '—';
    const lines = [
      t('logbook.recap', { year: recap.year }),
      `${t('logbook.recapFlights')}: ${nf.format(recap.flights)}`,
      `${t('logbook.distance')}: ${formatKm(recap.distanceM, i18n.language)}`,
      `${t('logbook.airborne')}: ${formatDuration(recap.airborneS / 60)}`,
      `${t('logbook.recapAirports')}: ${nf.format(recap.airports)}`,
      `${t('logbook.recapTopRoute')}: ${recap.topRoute ? `${recap.topRoute.route} ×${recap.topRoute.count}` : '—'}`,
      `${t('logbook.recapLongest')}: ${longest}`,
      ...(recap.badges.length
        ? [t('logbook.recapBadges', { list: recap.badges.map((id) => t(`badges.items.${id}.title`)).join(', ') })]
        : []),
    ];
    try {
      await shareTextReport(lines.join('\n'), `Planar ${recap.year}`);
    } catch (error) {
      Alert.alert(t('logbook.shareError'), error instanceof Error ? error.message : String(error));
    }
  };

  // Fun facts and their playful one-liners.
  const laps = earthLaps(sum.distanceM);
  const earthCaption =
    laps.laps >= 1
      ? t('logbook.earthLapsDone', { count: laps.laps })
      : t('logbook.earthLapsLeft', { distance: formatKm((1 - laps.progress) * EARTH_EQUATOR_CIRCUMFERENCE.value, i18n.language) });
  const moon = moonProgress(sum.distanceM);
  const moonCaption =
    moon.ratio >= 1
      ? t('logbook.moonReached')
      : t('logbook.moonLeft', { distance: formatKm(EARTH_MOON_MEAN_DISTANCE.value - sum.distanceM, i18n.language) });
  const altitude =
    sum.maxAltitudeM === null ? '—' : `${nf.format(convertAltitude(sum.maxAltitudeM, altitudeUnit))} ${t(`units.${altitudeUnit}`)}`;
  const altitudeCaption =
    sum.maxAltitudeM === null ? t('logbook.altitudeNone') : t('logbook.altitudeEverest', { times: nf1.format(sum.maxAltitudeM / EVEREST_M) });
  const dilation = t('logbook.dilationValue', {
    sign: sum.timeDilationS >= 0 ? '+' : '−',
    nanoseconds: nf.format(Math.abs(sum.timeDilationS) * 1e9),
  });
  const dilationCaption = sum.timeDilationS >= 0 ? t('logbook.dilationOlder') : t('logbook.dilationYounger');

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('logbook.importTrack')}
              onPress={() => void runImport()}
              hitSlop={6}
              style={({ pressed }) => [styles.headerButton, pressed && { opacity: 0.6 }]}
            >
              <Glyph name="square.and.arrow.down" fallback="⤓" size={16} color={colors.accent} />
              <AppText style={{ color: colors.accent }}>{t('logbook.import')}</AppText>
            </Pressable>
          ),
        }}
      />

      {entries === null ? (
        <View accessible accessibilityRole="progressbar" accessibilityLabel={`${t('logbook.title')}…`} style={styles.loading}>
          <ActivityIndicator size="small" color={colors.accent} />
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.loadingHero, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <View style={[styles.skeleton, styles.skeletonEyebrow, { backgroundColor: colors.surfaceMuted }]} />
            <View style={[styles.skeleton, styles.skeletonTitle, { backgroundColor: colors.surfaceMuted }]} />
            <View style={[styles.skeleton, styles.skeletonMetric, { backgroundColor: colors.surfaceMuted }]} />
            <View style={styles.loadingTrio}>
              {[0, 1, 2].map((item) => (
                <View key={item} style={[styles.skeleton, styles.skeletonStat, { backgroundColor: colors.surfaceMuted }]} />
              ))}
            </View>
          </View>
          <View style={tileGrid} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {[0, 1, 2, 3].map((item) => (
              <View key={item} style={[styles.loadingTile, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <View style={[styles.skeleton, styles.skeletonIcon, { backgroundColor: colors.surfaceMuted }]} />
                <View style={[styles.skeleton, styles.skeletonValue, { backgroundColor: colors.surfaceMuted }]} />
                <View style={[styles.skeleton, styles.skeletonLabel, { backgroundColor: colors.surfaceMuted }]} />
              </View>
            ))}
          </View>
        </View>
      ) : !entries.length ? (
        <EmptyState title={`🧳 ${t('logbook.emptyTitle')}`} body={t('logbook.emptyBody')}>
          <PrimaryButton label={t('logbook.importTrack')} onPress={() => void runImport()} />
        </EmptyState>
      ) : null}

      {globe.routes.length ? (
        <Card style={styles.globeCard}>
          <AppText variant="title" accessibilityRole="header" style={styles.sectionTitle}>
            {t('logbook.globeTitle')}
          </AppText>
          <Globe
            routes={globe.routes}
            airports={globe.airports}
            accessibilityLabel={t('logbook.globeA11y', {
              flights: nf.format(globe.routes.length),
              airports: nf.format(globe.airports.length),
            })}
          />
        </Card>
      ) : null}

      {recap ? <YearHero recap={recap} years={years} onPickYear={setPickedYear} onShare={() => void shareRecap()} /> : null}

      {real.length ? (
        <View style={styles.section}>
          <AppText variant="title" accessibilityRole="header" style={styles.sectionTitle}>
            {t('logbook.totals')}
            <AppText variant="title" muted>
              {' · '}
              {t('logbook.flights', { count: sum.flights })}
            </AppText>
          </AppText>
          <View style={tileGrid}>
            <TotalTile emoji="📍" label={t('logbook.distance')} value={formatKm(sum.distanceM, i18n.language)} accent={brand.sunset[1]} />
            <TotalTile emoji="⏱️" label={t('logbook.airborne')} value={formatDuration(sum.airborneS / 60)} accent={statusColor[scheme].air} />
            <FunTile tone="meadow" emoji="🌍" label={t('logbook.earthLaps')} value={pct.format(laps.ratio)} caption={earthCaption} />
            <FunTile tone="dusk" emoji="🌙" label={t('logbook.moon')} value={pct.format(moon.ratio)} caption={moonCaption} />
            <FunTile tone="lagoon" emoji="🏔️" label={t('logbook.maxAltitude')} value={altitude} caption={altitudeCaption} />
            <FunTile tone="sunset" emoji="⏳" label={t('logbook.dilation')} value={dilation} caption={dilationCaption} />
          </View>
        </View>
      ) : null}

      {real.length ? (
        <View style={styles.section}>
          <BadgesCard badges={badges} />
          <MapCard />
        </View>
      ) : null}

      {entries?.length ? (
        <View style={styles.section}>
          <AppText variant="title" accessibilityRole="header" style={styles.sectionTitle}>
            {t('logbook.tracksTitle')}
          </AppText>
          {entries.map((e) => (
            <TrackRow key={e.id} entry={e} />
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.xl },
  loading: { gap: spacing.md },
  globeCard: { gap: spacing.xs, overflow: 'hidden' },
  loadingHero: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 28, borderCurve: 'continuous', padding: spacing.xl, gap: spacing.md },
  loadingTrio: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
  loadingTile: { flexBasis: '46%', flexGrow: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.lg, gap: spacing.sm },
  skeleton: { borderRadius: radius.pill },
  skeletonEyebrow: { width: 82, height: 18 },
  skeletonTitle: { width: '62%', height: 27 },
  skeletonMetric: { width: 112, height: 62, marginTop: spacing.xs },
  skeletonStat: { flex: 1, height: 34 },
  skeletonIcon: { width: 40, height: 40, marginBottom: spacing.xs },
  skeletonValue: { width: '76%', height: 28 },
  skeletonLabel: { width: '52%', height: 16 },
  section: { gap: spacing.md },
  sectionTitle: { fontWeight: '800' },
  headerButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44, paddingHorizontal: spacing.xs },
});
