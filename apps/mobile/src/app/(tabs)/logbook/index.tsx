import { convertAltitude, formatDuration } from '@planar/shared';
import { earthLaps, moonProgress, totals } from '@planar/stats';
import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { formatKm } from '@/components/format';
import { Stat, statGrid } from '@/components/stat';
import { AppText, Card, EmptyState } from '@/components/ui';
import { loadLogbook, type LogbookEntry } from '@/logbook/summaries';
import { useSettings } from '@/settings/store';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

export default function LogbookScreen() {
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

  const real = entries?.filter((e) => !e.simulated) ?? [];
  const sum = totals(real.map((e) => e.stats));
  const pct = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 2 });
  const nf = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 });
  const date = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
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
              value={t('logbook.dilationValue', { sign: sum.timeDilationS >= 0 ? '+' : '−', ns: nf.format(Math.abs(sum.timeDilationS) * 1e9) })}
            />
          </View>
        </Card>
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
  flex: { flex: 1 },
});
