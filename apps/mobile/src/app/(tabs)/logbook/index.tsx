import { convertAltitude, formatDuration } from '@planar/shared';
import { computeBadges, earthLaps, moonProgress, totals, yearRecap, yearsWithFlights } from '@planar/stats';
import { Link, router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { formatKm } from '@/components/format';
import { Stat, statGrid } from '@/components/stat';
import { AppText, Card, EmptyState, PrimaryButton } from '@/components/ui';
import { shareTextReport } from '@/logbook/export';
import { importTrack } from '@/logbook/import';
import { loadLogbook, toLoggedFlight, type LogbookEntry } from '@/logbook/summaries';
import { useSettings } from '@/settings/store';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { useTabBarClearance } from '@/components/tab-clearance';

const computeBadgesCount = computeBadges([]).length;

export default function LogbookScreen() {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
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
  const earnedBadges = useMemo(() => computeBadges(logged).filter((b) => b.earnedAt !== null).length, [logged]);
  const pct = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 2 });
  const nf = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 });
  const date = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' });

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

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel={t('logbook.importTrack')} onPress={() => void runImport()} hitSlop={10}>
              <AppText style={{ color: colors.accent }}>{t('logbook.import')}</AppText>
            </Pressable>
          ),
        }}
      />
      {entries && !entries.length ? <EmptyState title={t('logbook.emptyTitle')} body={t('logbook.emptyBody')} /> : null}
      {real.length ? (
        <Card style={styles.card}>
          <AppText variant="headline" accessibilityRole="header">
            {t('logbook.totals')} · {t('logbook.flights', { count: sum.flights })}
          </AppText>
          <View style={statGrid}>
            <Stat label={t('logbook.distance')} value={formatKm(sum.distanceM, i18n.language)} />
            <Stat label={t('logbook.airborne')} value={formatDuration(sum.airborneS / 60)} />
            <Stat label={t('logbook.earthLaps')} value={pct.format(earthLaps(sum.distanceM).ratio)} />
            <Stat label={t('logbook.moon')} value={pct.format(moonProgress(sum.distanceM).ratio)} />
            <Stat
              label={t('logbook.maxAltitude')}
              value={sum.maxAltitudeM === null ? '—' : `${nf.format(convertAltitude(sum.maxAltitudeM, altitudeUnit))} ${t(`units.${altitudeUnit}`)}`}
            />
            <Stat
              label={t('logbook.dilation')}
              value={t('logbook.dilationValue', { sign: sum.timeDilationS >= 0 ? '+' : '−', nanoseconds: nf.format(Math.abs(sum.timeDilationS) * 1e9) })}
            />
          </View>
        </Card>
      ) : null}
      {recap ? (
        <Card style={styles.card}>
          <View style={styles.row}>
            <AppText variant="headline" accessibilityRole="header" style={styles.flex}>
              {t('logbook.recap', { year: recap.year })}
            </AppText>
            {years.length > 1 ? (
              <View accessibilityRole="radiogroup" accessibilityLabel={t('logbook.recapYearSelector')} style={styles.yearChoices}>
                {years.slice(0, 4).map((y) => (
                  <Pressable
                    key={y}
                    accessibilityRole="radio"
                    accessibilityLabel={t('logbook.recap', { year: y })}
                    accessibilityState={{ selected: y === recap.year }}
                    onPress={() => setPickedYear(y)}
                    style={styles.yearChoice}
                  >
                    <AppText variant="caption" style={{ color: y === recap.year ? colors.accent : colors.textMuted }}>
                      {y}
                    </AppText>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
          <View style={statGrid}>
            <Stat label={t('logbook.recapFlights')} value={nf.format(recap.flights)} />
            <Stat label={t('logbook.distance')} value={formatKm(recap.distanceM, i18n.language)} />
            <Stat label={t('logbook.airborne')} value={formatDuration(recap.airborneS / 60)} />
            <Stat label={t('logbook.recapAirports')} value={nf.format(recap.airports)} />
            <Stat label={t('logbook.recapTopRoute')} value={recap.topRoute ? `${recap.topRoute.route} ×${recap.topRoute.count}` : '—'} />
            <Stat
              label={t('logbook.recapLongest')}
              value={
                recap.longest
                  ? `${recap.longest.from && recap.longest.to ? `${recap.longest.from}–${recap.longest.to} · ` : ''}${formatKm(recap.longest.distanceM, i18n.language)}`
                  : '—'
              }
            />
          </View>
          {recap.badges.length ? (
            <AppText variant="callout" muted>
              {t('logbook.recapBadges', { list: recap.badges.map((id) => `${t(`badges.items.${id}.emoji`)} ${t(`badges.items.${id}.title`)}`).join(', ') })}
            </AppText>
          ) : null}
          <PrimaryButton label={t('logbook.shareRecap')} onPress={() => void shareRecap()} />
        </Card>
      ) : null}
      {real.length ? (
        <Link href="/logbook/badges" asChild>
          <Pressable accessibilityRole="button">
            {({ pressed }) => (
              <Card style={[styles.card, styles.row, pressed && { opacity: 0.7 }]}>
                <AppText variant="headline" style={styles.flex}>
                  {t('badges.title')}
                </AppText>
                <AppText muted>{t('badges.count', { earned: earnedBadges, total: computeBadgesCount })}</AppText>
              </Card>
            )}
          </Pressable>
        </Link>
      ) : null}
      {real.length ? (
        <Link href="/logbook/map" asChild>
          <Pressable accessibilityRole="button">
            {({ pressed }) => (
              <Card style={[styles.card, styles.row, pressed && { opacity: 0.7 }]}>
                <AppText variant="headline" style={styles.flex}>
                  {t('logbookMap.title')}
                </AppText>
                <AppText muted>{t('logbookMap.cardHint')}</AppText>
              </Card>
            )}
          </Pressable>
        </Link>
      ) : null}
      {entries?.map((e) => (
        <Link key={e.id} href={{ pathname: '/logbook/track/[id]', params: { id: e.id } }} asChild>
          <Pressable accessibilityRole="button">
            {({ pressed }) => (
              <Card style={[styles.card, pressed && { opacity: 0.7 }]}>
                <View style={styles.row}>
                  <AppText variant="title" style={styles.flex}>
                    {e.dep_code && e.arr_code ? `${e.dep_code} → ${e.arr_code}` : t('logbook.unknownRoute')}
                  </AppText>
                  {e.simulated ? (
                    <AppText variant="caption" style={{ color: colors.estimated }}>
                      {t('logbook.simulated')}
                    </AppText>
                  ) : null}
                </View>
                <AppText variant="callout" muted>
                  {date.format(e.started_at)} · {formatKm(e.stats.distanceM, i18n.language)} · {formatDuration(e.stats.airborneS / 60)}
                </AppText>
              </Card>
            )}
          </Pressable>
        </Link>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  card: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  yearChoices: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  yearChoice: { minWidth: 40, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
});
