import { convertAltitude, formatDuration } from '@planar/shared';
import { computeBadges, earthLaps, EARTH_EQUATOR_CIRCUMFERENCE, EARTH_MOON_MEAN_DISTANCE, moonProgress, totals, yearRecap, yearsWithFlights } from '@planar/stats';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, SectionList, StyleSheet, View } from 'react-native';
import { formatKm } from '@/components/format';
import { PastFlightRow } from '@/components/flights/past-flights';
import { FunTile, TotalTile, tileGrid } from '@/components/logbook/fun-tile';
import { Glyph } from '@/components/logbook/glyph';
import { Globe, type GlobeAirport, type GlobeRoute } from '@/components/logbook/globe';
import { BadgesCard, MapCard } from '@/components/logbook/link-cards';
import { TrackRow } from '@/components/logbook/track-row';
import { YearHero } from '@/components/logbook/year-hero';
import { AppText, Card, EmptyState, PrimaryButton } from '@/components/ui';
import { listImportedFlights, type FlightRow } from '@/db/flights';
import { sharePngReport, shareTextReport } from '@/logbook/export';
import { importFlightHistory } from '@/logbook/flight-history';
import { importTrack } from '@/logbook/import';
import { loadLogbookMap, type LogbookMap } from '@/logbook/map-data';
import { createRecapPng } from '@/logbook/recap-image';
import { loadLogbook, toImportedLoggedFlight, toLoggedFlight, type LogbookEntry } from '@/logbook/summaries';
import { useSettings } from '@/settings/store';
import { brand, routeColor, statusColor } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { useTabBarClearance } from '@/components/tab-clearance';

type LogbookRow =
  | { kind: 'track'; key: string; entry: LogbookEntry }
  | { kind: 'imported'; key: string; flight: FlightRow; last: boolean };

type LogbookSection = { key: 'tracks' | 'imports'; title: string; data: LogbookRow[] };

/** Height of Mount Everest (m), for the altitude tile caption. */
const EVEREST_M = 8849;

/** Every real flight on the globe: recorded tracks and imported diary flights, as great-circle arcs between their ends. */
function globeData(map: LogbookMap | null): { routes: GlobeRoute[]; airports: GlobeAirport[] } {
  if (!map) return { routes: [], airports: [] };
  const routes: GlobeRoute[] = [];
  for (const track of map.tracks) {
    const start = track.path[0];
    const end = track.path[track.path.length - 1];
    if (!start || !end) continue;
    routes.push({
      id: track.id,
      coordinates: [
        { latitude: start.lat, longitude: start.lon },
        { latitude: end.lat, longitude: end.lon },
      ],
      color: routeColor(track.from ?? '', track.to ?? ''),
    });
  }
  const airports = new Map<string, GlobeAirport>();
  for (const airport of map.airports) {
    if (!airports.has(airport.code)) {
      airports.set(airport.code, { id: airport.code, latitude: airport.lat, longitude: airport.lon, color: brand.lagoon[0] });
    }
  }
  return { routes, airports: [...airports.values()] };
}

export default function LogbookScreen() {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const { altitudeUnit } = useSettings();
  const [entries, setEntries] = useState<LogbookEntry[] | null>(null);
  const [importedFlights, setImportedFlights] = useState<FlightRow[]>([]);
  const [mapData, setMapData] = useState<LogbookMap | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void Promise.all([loadLogbook(), listImportedFlights()]).then(([e, flights]) => {
        if (active) {
          setEntries(e);
          setImportedFlights(flights);
        }
      });
      void loadLogbookMap()
        .then((map) => active && setMapData(map))
        .catch(() => active && setMapData(null));
      return () => {
        active = false;
      };
    }, []),
  );

  const real = useMemo(() => entries?.filter((e) => !e.simulated) ?? [], [entries]);
  const globe = useMemo(() => globeData(mapData), [mapData]);
  const sum = totals(real.map((e) => e.stats));
  const logged = useMemo(() => [...real.map(toLoggedFlight), ...importedFlights.map(toImportedLoggedFlight)], [real, importedFlights]);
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

  const runFlightImport = async () => {
    const result = await importFlightHistory();
    if (result.kind === 'error') Alert.alert(t('logbook.importFlightsError'), result.message);
    else if (result.kind === 'ok') {
      const flights = await listImportedFlights();
      setImportedFlights(flights);
      void loadLogbookMap().then(setMapData, () => undefined);
      Alert.alert(result.imported ? t('logbook.importFlightsSuccess', { count: result.imported }) : t('logbook.importFlightsEmpty'));
    }
  };

  const routeLabel = (leg: { from: string | null; to: string | null; distanceM: number }) =>
    `${leg.from && leg.to ? `${leg.from}–${leg.to} · ` : ''}${formatKm(leg.distanceM, i18n.language)}`;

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
      `${t('logbook.recapShortest')}: ${recap.shortest ? routeLabel(recap.shortest) : '—'}`,
      `${t('logbook.recapCountriesFlown')}: ${nf.format(recap.countriesFlown)}`,
      `${t('logbook.recapCountriesVisited')}: ${nf.format(recap.countriesVisited)}`,
      `${t('logbook.recapNightFlights')}: ${nf.format(recap.nightFlights)}`,
      `${t('logbook.recapCompanies')}: ${recap.companies.join(', ') || '—'}`,
      `${t('logbook.recapAircraftTypes')}: ${recap.aircraftTypes.join(', ') || '—'}`,
      `${t('logbook.recapFavoriteAirport')}: ${recap.favoriteAirport?.code ?? '—'}`,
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

  const shareRecapImage = async () => {
    if (!recap) return;
    try {
      const image = createRecapPng({
        year: String(recap.year),
        title: t('logbook.heroTitle'),
        flights: `${nf.format(recap.flights)} ${t('logbook.recapFlights')}`,
        distance: `${t('logbook.distance')}: ${formatKm(recap.distanceM, i18n.language)}`,
        airborne: `${t('logbook.airborne')}: ${formatDuration(recap.airborneS / 60)}`,
        countries: `${t('logbook.recapCountriesFlown')}: ${nf.format(recap.countriesFlown)} · ${t('logbook.recapCountriesVisited')}: ${nf.format(recap.countriesVisited)}`,
        airports: `${t('logbook.recapAirports')}: ${nf.format(recap.airports)} · ${t('logbook.recapNightFlights')}: ${nf.format(recap.nightFlights)}`,
        route: recap.topRoute ? `${t('logbook.recapTopRoute')}: ${recap.topRoute.route} ×${recap.topRoute.count}` : '',
        longest: recap.longest ? `${t('logbook.recapLongest')}: ${routeLabel(recap.longest)}` : '',
        shortest: recap.shortest ? `${t('logbook.recapShortest')}: ${routeLabel(recap.shortest)}` : '',
        companies: recap.companies.length ? `${t('logbook.recapCompanies')}: ${recap.companies.slice(0, 3).join(', ')}` : '',
        aircraft: recap.aircraftTypes.length ? `${t('logbook.recapAircraftTypes')}: ${recap.aircraftTypes.slice(0, 3).join(', ')}` : '',
        brand: brand.lagoon[0],
      });
      await sharePngReport(image, `Planar ${recap.year}`);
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

  const sections = useMemo<LogbookSection[]>(() => {
    const result: LogbookSection[] = [];
    if (entries?.length) {
      result.push({
        key: 'tracks',
        title: t('logbook.tracksTitle'),
        data: entries.map((entry) => ({ kind: 'track', key: `track:${entry.id}`, entry })),
      });
    }
    if (importedFlights.length) {
      result.push({
        key: 'imports',
        title: t('logbook.importedFlightsTitle'),
        data: importedFlights.map((flight, index) => ({
          kind: 'imported',
          key: `import:${flight.id}`,
          flight,
          last: index === importedFlights.length - 1,
        })),
      });
    }
    return result;
  }, [entries, importedFlights, t]);

  const header = (
    <View style={styles.listHeader}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.headerActions}>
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
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('logbook.importFlights')}
                onPress={() => void runFlightImport()}
                hitSlop={6}
                style={({ pressed }) => [styles.headerButton, pressed && { opacity: 0.6 }]}
              >
                <Glyph name="doc.text" fallback="CSV" size={16} color={colors.accent} />
                <AppText style={{ color: colors.accent }}>{t('logbook.recapFlights')}</AppText>
              </Pressable>
            </View>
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
      ) : !entries.length && !importedFlights.length ? (
        <EmptyState title={`🧳 ${t('logbook.emptyTitle')}`} body={t('logbook.emptyBody')}>
          <PrimaryButton label={t('logbook.importTrack')} onPress={() => void runImport()} />
          <PrimaryButton label={t('logbook.importFlights')} onPress={() => void runFlightImport()} />
        </EmptyState>
      ) : null}

      {globe.routes.length ? (
        <Card style={styles.globeCard}>
          <AppText variant="title" accessibilityRole="header" style={styles.sectionTitle}>
            {t('logbook.globeRoutesTitle')}
          </AppText>
          <Globe
            routes={globe.routes}
            airports={globe.airports}
            accessibilityLabel={t('logbook.globeRoutesA11y', {
              flights: nf.format(globe.routes.length),
              airports: nf.format(globe.airports.length),
            })}
          />
          <AppText variant="caption" muted style={styles.globeHint}>
            {t('logbook.globeHint')}
          </AppText>
        </Card>
      ) : null}

      {recap ? (
        <YearHero recap={recap} years={years} onPickYear={setPickedYear} onShare={() => void shareRecap()} onShareImage={() => void shareRecapImage()} />
      ) : null}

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

      {logged.length ? (
        <View style={styles.section}>
          <BadgesCard badges={badges} />
          {real.length ? <MapCard /> : null}
        </View>
      ) : null}
    </View>
  );

  return (
    <SectionList<LogbookRow, LogbookSection>
      testID="logbook-screen"
      sections={sections}
      keyExtractor={(item) => item.key}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, clearance]}
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={header}
      renderSectionHeader={({ section }) => (
        <View style={styles.listSectionHead}>
          <AppText variant="title" accessibilityRole="header" style={styles.sectionTitle}>
            {section.title}
          </AppText>
        </View>
      )}
      renderItem={({ item }) =>
        item.kind === 'track' ? (
          <TrackRow entry={item.entry} testID="logbook-track-row" />
        ) : (
          <PastFlightRow flight={item.flight} last={item.last} testID="logbook-imported-flight-row" />
        )
      }
      ItemSeparatorComponent={({ leadingItem }: { leadingItem: LogbookRow }) => (leadingItem.kind === 'track' ? <View style={styles.rowSeparator} /> : null)}
      SectionSeparatorComponent={() => <View style={styles.sectionSeparator} />}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg },
  listHeader: { gap: spacing.xl },
  listSectionHead: { marginTop: spacing.xl, marginBottom: spacing.md },
  loading: { gap: spacing.md },
  globeCard: { gap: spacing.xs, overflow: 'hidden' },
  globeHint: { textAlign: 'center' },
  loadingHero: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 28, borderCurve: 'continuous', padding: spacing.xl, gap: spacing.md },
  loadingTrio: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
  loadingTile: {
    flexBasis: '46%',
    flexGrow: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    padding: spacing.lg,
    gap: spacing.sm,
  },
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
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  rowSeparator: { height: spacing.md },
  sectionSeparator: { height: spacing.xl },
});
