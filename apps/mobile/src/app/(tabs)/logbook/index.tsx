import { convertAltitude, formatDuration } from '@planar/shared';
import { computeBadges, earthLaps, EARTH_EQUATOR_CIRCUMFERENCE, EARTH_MOON_MEAN_DISTANCE, moonProgress, type YearRecap } from '@planar/stats';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, SectionList, StyleSheet, View } from 'react-native';
import { formatKm } from '@/components/format';
import {
  LogbookActionRow,
  LogbookFlightRow,
  LogbookGroup,
  LogbookLinkRow,
  LogbookSectionHeader,
  LogbookValueRow,
} from '@/components/kit/logbook-list';
import { LogbookStatGrid, LogbookStatTile } from '@/components/kit/logbook-stats';
import { logbookIcons } from '@/components/kit/logbook-symbol';
import { LogbookYearPicker } from '@/components/kit/logbook-year-picker';
import { Globe, type GlobeAirport, type GlobeRoute } from '@/components/logbook/globe';
import { LogbookHeaderActions } from '@/components/logbook/header-actions';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText } from '@/components/ui';
import { sharePngReport, shareTextReport } from '@/logbook/export';
import { importFlightsWithAlert } from '@/logbook/import-flights-alert';
import { importTrack } from '@/logbook/import';
import { ALL_YEARS, itemsOfYear, journalRecap, journalYears, loadJournal, loggedFlights, type JournalItem } from '@/logbook/journal';
import { createRecapPng } from '@/logbook/recap-image';
import { useFlightsActivity } from '@/flights/activity';
import { useSettings } from '@/settings/store';
import { brand, routeColor } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type MonthSection = { key: string; title: string; data: JournalItem[] };

/** Globe height: a hero, but short enough to leave the year's stats in view. */
const GLOBE_HEIGHT = 300;

/** Point facing the viewer: the spherical mean of the airports, or a default view of Europe and Africa. */
function globeFocus(airports: readonly GlobeAirport[]): { latitude: number; longitude: number } {
  if (!airports.length) return { latitude: 22, longitude: 8 };
  let x = 0;
  let y = 0;
  let z = 0;
  for (const a of airports) {
    const lat = (a.latitude * Math.PI) / 180;
    const lon = (a.longitude * Math.PI) / 180;
    x += Math.cos(lat) * Math.cos(lon);
    y += Math.cos(lat) * Math.sin(lon);
    z += Math.sin(lat);
  }
  const r = Math.hypot(x, y);
  return { latitude: Math.round((Math.atan2(z, r) * 180) / Math.PI), longitude: Math.round((Math.atan2(y, x) * 180) / Math.PI) };
}

/**
 * Every real flight of the selection as a route on the globe, plus the airports it joins. Routes
 * keep the journal's order (most recent first) and its item keys, so a tap opens that entry.
 */
function globeData(items: readonly JournalItem[], fallback: string, dot: string): { routes: GlobeRoute[]; airports: GlobeAirport[] } {
  const routes: GlobeRoute[] = [];
  const airports = new Map<string, GlobeAirport>();
  for (const item of items) {
    if (!item.logged) continue;
    if (item.path.length > 1) {
      routes.push({
        id: item.key,
        coordinates: item.path.map((p) => ({ latitude: p.lat, longitude: p.lon })),
        color: item.from && item.to ? routeColor(item.from, item.to) : fallback,
      });
    }
    for (const airport of item.airports) {
      if (!airports.has(airport.code)) airports.set(airport.code, { id: airport.code, latitude: airport.lat, longitude: airport.lon, color: dot });
    }
  }
  return { routes, airports: [...airports.values()] };
}

/** Month groups of the list, most recent first, titled "Mars 2026". */
function monthSections(items: readonly JournalItem[], language: string): MonthSection[] {
  const format = new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' });
  const sections: MonthSection[] = [];
  for (const item of items) {
    const key = `${item.year}-${item.month}`;
    let section = sections.at(-1);
    if (section?.key !== key) {
      const title = format.format(new Date(item.year, item.month, 1));
      section = { key, title: title.charAt(0).toLocaleUpperCase(language) + title.slice(1), data: [] };
      sections.push(section);
    }
    section.data.push(item);
  }
  return sections;
}

export default function LogbookScreen() {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { altitudeUnit } = useSettings();
  const [items, setItems] = useState<JournalItem[] | null>(null);
  const [pickedYear, setPickedYear] = useState<number>(ALL_YEARS);
  const version = useFlightsActivity((s) => s.version);

  useFocusEffect(
    useCallback(() => {
      // Read again when a finished flight gets its real times: the version must be used, or the React compiler drops it.
      let active = version >= 0;
      void loadJournal().then(
        (journal) => active && setItems(journal),
        () => active && setItems([]),
      );
      return () => {
        active = false;
      };
    }, [version]),
  );

  const all = useMemo(() => items ?? [], [items]);
  const years = useMemo(() => journalYears(all), [all]);
  const year = pickedYear !== ALL_YEARS && years.includes(pickedYear) ? pickedYear : ALL_YEARS;
  const selection = useMemo(() => itemsOfYear(all, year), [all, year]);
  const real = useMemo(() => selection.filter((item) => item.logged), [selection]);
  const recap = useMemo(() => journalRecap(all, year), [all, year]);
  const badges = useMemo(() => computeBadges(loggedFlights(all)), [all]);
  const globe = useMemo(() => globeData(selection, colors.accent, colors.text), [selection, colors.accent, colors.text]);
  const sections = useMemo(() => monthSections(selection, i18n.language), [selection, i18n.language]);

  const nf = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const pct = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 1 });
  const pct0 = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 0 });
  const km = (m: number) => formatKm(m, i18n.language);
  const periodTitle = year === ALL_YEARS ? t('logbook.totals') : t('logbook.recap', { year });
  const periodShort = year === ALL_YEARS ? t('logbook.yearAll') : String(year);

  const reload = () => void loadJournal().then(setItems, () => undefined);

  const runImport = async () => {
    const result = await importTrack();
    if (result.kind === 'ok') router.push({ pathname: '/logbook/track/[id]', params: { id: result.trackId } });
    else if (result.kind === 'error') Alert.alert(t('logbook.importError'), result.message);
  };

  const runFlightImport = async () => {
    if (await importFlightsWithAlert(t)) reload();
  };

  const legLabel = (leg: YearRecap['longest']) =>
    leg ? `${leg.from && leg.to ? `${leg.from}–${leg.to} · ` : ''}${km(leg.distanceM)}` : '—';

  const shareRecap = async () => {
    if (!recap.flights) return;
    const lines = [
      periodTitle,
      `${t('logbook.recapFlights')}: ${nf.format(recap.flights)}`,
      `${t('logbook.distance')}: ${km(recap.distanceM)}`,
      `${t('logbook.airborne')}: ${formatDuration(recap.airborneS / 60)}`,
      `${t('logbook.recapAirports')}: ${nf.format(recap.airports)}`,
      `${t('logbook.recapTopRoute')}: ${recap.topRoute ? `${recap.topRoute.route} ×${recap.topRoute.count}` : '—'}`,
      `${t('logbook.recapLongest')}: ${legLabel(recap.longest)}`,
      `${t('logbook.recapShortest')}: ${legLabel(recap.shortest)}`,
      `${t('logbook.recapCountriesFlown')}: ${nf.format(recap.countriesFlown)}`,
      `${t('logbook.recapCountriesVisited')}: ${nf.format(recap.countriesVisited)}`,
      ...(recap.delays ? [`${t('logbook.lostTime')}: ${formatDuration(recap.delays.lostMin)}`] : []),
      `${t('logbook.recapNightFlights')}: ${nf.format(recap.nightFlights)}`,
      `${t('logbook.recapCompanies')}: ${recap.companies.join(', ') || '—'}`,
      `${t('logbook.recapAircraftTypes')}: ${recap.aircraftTypes.join(', ') || '—'}`,
      `${t('logbook.recapFavoriteAirport')}: ${recap.favoriteAirport?.code ?? '—'}`,
      ...(recap.badges.length ? [t('logbook.recapBadges', { list: recap.badges.map((id) => t(`badges.items.${id}.title`)).join(', ') })] : []),
    ];
    try {
      await shareTextReport(lines.join('\n'), `Planar ${periodShort}`);
    } catch (error) {
      Alert.alert(t('logbook.shareError'), error instanceof Error ? error.message : String(error));
    }
  };

  const worst = recap.delays?.worst;
  const worstDelay = worst?.from && worst.to ? t('logbook.worstDelay', { route: `${worst.from}–${worst.to}`, delay: formatDuration(worst.delayMin ?? 0) }) : null;
  const longestRoute = recap.longest?.from && recap.longest.to ? `${recap.longest.from} → ${recap.longest.to}` : undefined;
  const periodTitleShort = year === ALL_YEARS ? t('logbook.totals') : String(year);

  const shareRecapImage = async () => {
    if (!recap.flights) return;
    try {
      const image = createRecapPng({
        period: periodTitleShort,
        distance: km(recap.distanceM),
        distanceLabel: t('logbook.distance'),
        stats: [
          { value: nf.format(recap.flights), label: t('logbook.recapFlights') },
          { value: nf.format(recap.airports), label: t('logbook.recapAirports') },
          { value: nf.format(recap.countriesVisited), label: t('logbook.countries') },
          { value: formatDuration(recap.airborneS / 60), label: t('logbook.airborne') },
        ],
        highlight: recap.longest ? `${t('logbook.recapLongest')}${i18n.language.startsWith('fr') ? '\u00a0: ' : ': '}${longestRoute ? `${longestRoute}, ` : ''}${km(recap.longest.distanceM)}` : '',
        routes: globe.routes,
        airports: globe.airports,
        center: globeFocus(globe.airports),
      });
      await sharePngReport(image, `Planar ${periodShort}`);
    } catch (error) {
      Alert.alert(t('logbook.shareError'), error instanceof Error ? error.message : String(error));
    }
  };

  // Curiosities of the selection. Altitude and time dilation only come from recorded tracks.
  const laps = earthLaps(recap.distanceM);
  const moon = moonProgress(recap.distanceM);
  const maxAltitudeM = real.reduce<number | null>((max, item) => {
    const value = item.logged?.maxAltitudeM ?? null;
    return value !== null && (max === null || value > max) ? value : max;
  }, null);
  const dilationS = real.reduce((sum, item) => sum + (item.logged?.timeDilationS ?? 0), 0);
  const recorded = real.some((item) => item.trackId !== null);
  const earned = badges.filter((badge) => badge.earnedAt !== null).length;

  const globeCaption = real.length
    ? `${t('logbook.flights', { count: real.length })} · ${t('logbook.airportsCount', { count: globe.airports.length })}`
    : t('logbook.globeEmpty');

  const header = (
    <View>
      <LogbookHeaderActions
        canShare={recap.flights > 0}
        onShareText={() => void shareRecap()}
        onShareImage={() => void shareRecapImage()}
        onImportTrack={() => void runImport()}
        onImportFlights={() => void runFlightImport()}
      />

      <Globe
        routes={globe.routes}
        airports={globe.airports}
        initialCenter={globeFocus(globe.airports)}
        autoRotate={!globe.routes.length}
        height={GLOBE_HEIGHT}
        onPress={globe.routes.length ? () => router.push('/logbook/map') : undefined}
        accessibilityLabel={
          real.length
            ? t('logbook.globeRoutesA11y', { flights: nf.format(real.length), airports: nf.format(globe.airports.length) })
            : t('logbook.globeEmpty')
        }
      />
      <View style={styles.globeCaption} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <AppText variant="callout" style={styles.center}>
          {globeCaption}
        </AppText>
        {real.length ? (
          <AppText variant="caption" muted style={styles.center}>
            {t('logbook.globeHint')}
          </AppText>
        ) : null}
      </View>

      {items === null ? (
        <View accessible accessibilityRole="progressbar" accessibilityLabel={`${t('logbook.title')}…`} style={styles.loading}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : null}

      {years.length ? (
        <View style={styles.picker}>
          <LogbookYearPicker
            years={years}
            value={year}
            allValue={ALL_YEARS}
            allLabel={t('logbook.yearAll')}
            accessibilityLabel={t('logbook.recapYearSelector')}
            onChange={setPickedYear}
          />
        </View>
      ) : null}

      {real.length ? (
        <>
          <LogbookSectionHeader prominent title={periodTitle} />
          <LogbookStatGrid>
            <LogbookStatTile icon={logbookIcons.flights} label={t('logbook.recapFlights')} value={nf.format(recap.flights)} />
            <LogbookStatTile icon={logbookIcons.distance} label={t('logbook.statDistance')} value={km(recap.distanceM)} />
            <LogbookStatTile icon={logbookIcons.airborne} label={t('logbook.airborne')} value={formatDuration(recap.airborneS / 60)} />
            <LogbookStatTile icon={logbookIcons.airports} label={t('logbook.recapAirports')} value={nf.format(recap.airports)} />
            <LogbookStatTile
              icon={logbookIcons.countries}
              label={t('logbook.countries')}
              value={nf.format(recap.countriesVisited)}
              detail={t('logbook.countriesFlownDetail', { count: recap.countriesFlown })}
            />
            <LogbookStatTile
              icon={logbookIcons.longest}
              label={t('logbook.recapLongest')}
              value={recap.longest ? km(recap.longest.distanceM) : '—'}
              detail={longestRoute}
            />
            {recap.delays ? (
              <LogbookStatTile
                icon={logbookIcons.delay}
                tint={recap.delays.lostMin ? brand.sunset[1] : undefined}
                label={t('logbook.lostTime')}
                value={formatDuration(recap.delays.lostMin)}
                detail={t('logbook.lostTimeDetail', { count: recap.delays.flights })}
              />
            ) : null}
            {recap.delays ? (
              <LogbookStatTile
                icon={logbookIcons.onTime}
                label={t('logbook.onTime')}
                value={pct0.format(recap.delays.onTime / recap.delays.flights)}
                detail={worstDelay ?? t('logbook.onTimeDetail')}
              />
            ) : null}
          </LogbookStatGrid>

          <LogbookSectionHeader prominent title={t('logbook.funTitle')} />
          <LogbookGroup>
            <LogbookValueRow
              icon={logbookIcons.earth}
              tint={brand.meadow[1]}
              title={t('logbook.earthLaps')}
              value={pct.format(laps.ratio)}
              detail={
                laps.laps >= 1
                  ? t('logbook.earthLapsDone', { count: laps.laps })
                  : t('logbook.earthLapsLeft', { distance: km((1 - laps.progress) * EARTH_EQUATOR_CIRCUMFERENCE.value) })
              }
            />
            <LogbookValueRow
              icon={logbookIcons.moon}
              tint={brand.lagoon[1]}
              title={t('logbook.moon')}
              value={pct.format(moon.ratio)}
              detail={moon.ratio >= 1 ? t('logbook.moonDone') : t('logbook.moonLeft', { distance: km(EARTH_MOON_MEAN_DISTANCE.value - recap.distanceM) })}
            />
            {recorded ? (
              <LogbookValueRow
                icon={logbookIcons.altitude}
                tint={brand.sunset[1]}
                title={t('logbook.maxAltitude')}
                value={maxAltitudeM === null ? '—' : `${nf.format(convertAltitude(maxAltitudeM, altitudeUnit))} ${t(`units.${altitudeUnit}`)}`}
                detail={maxAltitudeM === null ? t('logbook.altitudeNone') : t('logbook.altitudeEverest', { times: nf1.format(maxAltitudeM / 8849) })}
              />
            ) : null}
            {recorded ? (
              <LogbookValueRow
                icon={logbookIcons.dilation}
                tint={brand.sunset[0]}
                title={t('logbook.dilation')}
                value={t('logbook.dilationValue', { sign: dilationS >= 0 ? '+' : '−', nanoseconds: nf.format(Math.abs(dilationS) * 1e9) })}
                detail={dilationS >= 0 ? t('logbook.dilationOlder') : t('logbook.dilationYounger')}
              />
            ) : null}
          </LogbookGroup>
        </>
      ) : null}

      {items !== null ? (
        <>
          <LogbookSectionHeader prominent title={t('logbook.more')} />
          <LogbookGroup>
            <LogbookLinkRow
              href="/logbook/badges"
              icon={logbookIcons.badges}
              tint={brand.sunset[0]}
              title={t('badges.title')}
              value={t('badges.count', { earned, total: badges.length })}
            />
            <LogbookLinkRow href="/logbook/map" icon={logbookIcons.map} tint={brand.lagoon[1]} title={t('logbookMap.title')} />
          </LogbookGroup>
        </>
      ) : null}

      {sections.length ? <LogbookSectionHeader prominent title={t('logbook.tracksTitle')} /> : null}
    </View>
  );

  const empty =
    items !== null && !all.length ? (
      <View>
        <LogbookSectionHeader prominent title={t('logbook.emptyTitle')} />
        <AppText muted style={styles.emptyBody}>
          {t('logbook.emptyBodyAll')}
        </AppText>
        <LogbookGroup>
          <LogbookActionRow icon={logbookIcons.importTrack} title={t('logbook.importTrack')} onPress={() => void runImport()} />
          <LogbookActionRow icon={logbookIcons.importFlights} title={t('logbook.importFlights')} onPress={() => void runFlightImport()} />
        </LogbookGroup>
      </View>
    ) : null;

  return (
    <SectionList<JournalItem, MonthSection>
      testID="logbook-screen"
      sections={sections}
      keyExtractor={(item) => item.key}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, clearance]}
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={header}
      ListEmptyComponent={empty ?? undefined}
      renderSectionHeader={({ section }) => <LogbookSectionHeader title={section.title} />}
      renderItem={({ item, index, section }) => (
        <LogbookFlightRow
          item={item}
          first={index === 0}
          last={index === section.data.length - 1}
          linkedAbove={index > 0 && section.data[index - 1]!.connection !== null}
          testID={item.kind === 'flight' ? 'logbook-flight-row' : 'logbook-track-row'}
        />
      )}
      style={{ backgroundColor: colors.background }}
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg },
  center: { textAlign: 'center' },
  globeCaption: { gap: 2, marginTop: -spacing.sm, marginBottom: spacing.lg },
  loading: { paddingVertical: spacing.xl, alignItems: 'center' },
  picker: { marginBottom: spacing.xs },
  emptyBody: { paddingHorizontal: spacing.xs, marginBottom: spacing.md },
});
