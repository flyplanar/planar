import { computeBadges, type Badge } from '@planar/stats';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Card } from '@/components/ui';
import { loadLogbook, toLoggedFlight } from '@/logbook/summaries';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { useTabBarClearance } from '@/components/tab-clearance';

export default function BadgesScreen() {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [badges, setBadges] = useState<Badge[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadLogbook().then((entries) => active && setBadges(computeBadges(entries.filter((e) => !e.simulated).map(toLoggedFlight))));
      return () => {
        active = false;
      };
    }, []),
  );

  const date = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' });
  const pct = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 0 });
  const earned = badges?.filter((b) => b.earnedAt !== null).length ?? 0;
  const sorted = badges ? [...badges].sort((a, b) => Number(b.earnedAt !== null) - Number(a.earnedAt !== null) || b.progress - a.progress) : [];

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]}>
      {badges ? <AppText variant="headline">{t('badges.summary', { earned, total: badges.length })}</AppText> : null}
      {sorted.map((b) => {
        const done = b.earnedAt !== null;
        const status = done ? t('badges.earnedOn', { date: date.format(b.earnedAt!) }) : pct.format(b.progress);
        return (
          <Card key={b.id} style={[styles.card, !done && { opacity: 0.75 }]}>
            <View accessible accessibilityLabel={`${t(`badges.items.${b.id}.title`)}, ${t(`badges.items.${b.id}.desc`)}, ${status}`}>
              <View style={styles.row}>
                <AppText style={styles.emoji}>{done ? t(`badges.items.${b.id}.emoji`) : '🔒'}</AppText>
                <View style={styles.flex}>
                  <AppText variant="headline">{t(`badges.items.${b.id}.title`)}</AppText>
                  <AppText variant="callout" muted>
                    {t(`badges.items.${b.id}.desc`)}
                  </AppText>
                </View>
              </View>
              <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
                <View style={[styles.bar, { width: `${b.progress * 100}%`, backgroundColor: done ? colors.success : colors.accent }]} />
              </View>
              <AppText variant="caption" muted>
                {status}
              </AppText>
            </View>
          </Card>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  card: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.sm },
  emoji: { fontSize: 32 },
  flex: { flex: 1, gap: 2 },
  track: { height: 6, borderRadius: radius.sm, overflow: 'hidden', marginBottom: spacing.xs },
  bar: { height: '100%' },
});
