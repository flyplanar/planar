import { formatDuration } from '@planar/shared';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatKm } from '@/components/format';
import { AppText } from '@/components/ui';
import type { LogbookEntry } from '@/logbook/summaries';
import { routeColor, statusColor } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';
import { tabular } from './palette';

/** One recorded flight in the journal, with a per-route colour stripe. */
export function TrackRow({ entry, testID }: { entry: LogbookEntry; testID?: string }) {
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const date = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }).format(entry.started_at);
  const distance = formatKm(entry.stats.distanceM, i18n.language);
  const duration = formatDuration(entry.stats.airborneS / 60);
  const known = Boolean(entry.dep_code && entry.arr_code);
  const accent = known ? routeColor(entry.dep_code!, entry.arr_code!) : statusColor[scheme].unknown;
  const route = known ? t('logbook.routeA11y', { from: entry.dep_code, to: entry.arr_code }) : t('logbook.unknownRoute');
  const label = [route, date, distance, duration, entry.simulated ? t('logbook.simulated') : null].filter(Boolean).join(', ');

  return (
    <Link href={{ pathname: '/logbook/track/[id]', params: { id: entry.id } }} asChild>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label}>
        {({ pressed }) => (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
            ]}
          >
            <View style={[styles.stripe, { backgroundColor: accent, opacity: entry.simulated ? 0.45 : 1 }]} />
            <View style={styles.body}>
              <View style={styles.row}>
                {known ? (
                  <View style={[styles.route, styles.flex]}>
                    <AppText variant="title" style={[styles.code, tabular]}>
                      {entry.dep_code}
                    </AppText>
                    <Glyph name="airplane" fallback="✈︎" size={16} color={accent} />
                    <AppText variant="title" style={[styles.code, tabular]}>
                      {entry.arr_code}
                    </AppText>
                  </View>
                ) : (
                  <AppText variant="headline" style={styles.flex}>
                    {t('logbook.unknownRoute')}
                  </AppText>
                )}
                {entry.simulated ? (
                  <View style={[styles.pill, { borderColor: colors.estimated }]}>
                    <AppText variant="caption" style={{ color: colors.estimated }}>
                      {t('logbook.simulated')}
                    </AppText>
                  </View>
                ) : null}
                <Glyph name="chevron.right" fallback="›" size={14} color={colors.textMuted} />
              </View>
              <AppText variant="callout" muted style={tabular}>
                {date}
              </AppText>
              <View style={styles.chips}>
                <View style={[styles.chip, { backgroundColor: colors.surfaceMuted }]}>
                  <AppText variant="caption" style={tabular}>
                    📍 {distance}
                  </AppText>
                </View>
                <View style={[styles.chip, { backgroundColor: colors.surfaceMuted }]}>
                  <AppText variant="caption" style={tabular}>
                    ⏱️ {duration}
                  </AppText>
                </View>
              </View>
            </View>
          </View>
        )}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    minHeight: 44,
  },
  stripe: { width: 8 },
  body: { flex: 1, padding: spacing.lg, gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  route: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  code: { fontWeight: '800', letterSpacing: 0.5 },
  flex: { flex: 1 },
  pill: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  chip: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
});
