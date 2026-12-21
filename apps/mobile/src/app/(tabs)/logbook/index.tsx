import { convertAltitude, formatDuration } from '@planar/shared';
import { computeBadges, earthLaps, EARTH_EQUATOR_CIRCUMFERENCE, EARTH_MOON_MEAN_DISTANCE, moonProgress, totals, yearRecap, yearsWithFlights } from '@planar/stats';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { formatKm } from '@/components/format';
import { FunTile, TotalTile, tileGrid } from '@/components/logbook/fun-tile';
import { Glyph } from '@/components/logbook/glyph';
import { BadgesCard, MapCard } from '@/components/logbook/link-cards';
import { TrackRow } from '@/components/logbook/track-row';
import { YearHero } from '@/components/logbook/year-hero';
import { AppText, EmptyState, PrimaryButton } from '@/components/ui';
import { shareTextReport } from '@/logbook/export';
import { importTrack } from '@/logbook/import';
import { loadLogbook, toLoggedFlight, type LogbookEntry } from '@/logbook/summaries';
import { useSettings } from '@/settings/store';
import { brand, statusColor } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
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

      {entries && !entries.length ? (
        <EmptyState title={`🧳 ${t('logbook.emptyTitle')}`} body={t('logbook.emptyBody')}>
          <PrimaryButton label={t('logbook.importTrack')} onPress={() => void runImport()} />
        </EmptyState>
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
  section: { gap: spacing.md },
  sectionTitle: { fontWeight: '800' },
  headerButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44, paddingHorizontal: spacing.xs },
});
