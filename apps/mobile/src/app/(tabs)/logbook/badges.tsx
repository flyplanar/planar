import { computeBadges, type Badge } from '@planar/stats';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { loadLogbook, toLoggedFlight } from '@/logbook/summaries';
import { brand, gradient } from '@/theme/brand';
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
  const progress = badges?.length ? earned / badges.length : 0;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]}>
      {badges === null ? (
        <View accessible accessibilityRole="progressbar" accessibilityLabel={t('badges.title')} style={styles.loading}>
          <ActivityIndicator size="small" color={colors.accent} />
        </View>
      ) : (
        <>
          <View style={[styles.hero, { backgroundImage: gradient('night', 145) }]}>
            <View style={styles.heroTop}>
              <View style={styles.heroMark}>
                <AppText style={styles.heroEmoji} maxFontSizeMultiplier={1.3}>
                  🏅
                </AppText>
              </View>
              <AppText variant="headline" style={styles.heroTitle}>
                {t('badges.title')}
              </AppText>
            </View>
            <View style={styles.scoreRow}>
              <AppText variant="display" style={styles.score}>
                {earned}
              </AppText>
              <AppText variant="headline" style={styles.total}>
                / {badges.length}
              </AppText>
            </View>
            <View style={[styles.heroTrack, { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
              <View style={[styles.heroBar, { width: `${progress * 100}%` }]} />
            </View>
            <AppText variant="callout" style={styles.heroCaption}>
              {t('badges.summary', { earned, total: badges.length })}
            </AppText>
          </View>

          {sorted.map((b) => {
            const done = b.earnedAt !== null;
            const status = done ? t('badges.earnedOn', { date: date.format(b.earnedAt!) }) : pct.format(b.progress);
            return (
              <View
                key={b.id}
                accessible
                accessibilityLabel={`${t(`badges.items.${b.id}.title`)}, ${t(`badges.items.${b.id}.desc`)}, ${status}`}
                style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, !done && styles.lockedCard]}
              >
                <View style={styles.row}>
                  <View style={[styles.emblem, { backgroundColor: done ? `${brand.sunset[0]}24` : colors.surfaceMuted }]}>
                    <AppText style={styles.emoji} maxFontSizeMultiplier={1.3}>
                      {done ? t(`badges.items.${b.id}.emoji`) : '🔒'}
                    </AppText>
                  </View>
                  <View style={styles.flex}>
                    <AppText variant="headline">{t(`badges.items.${b.id}.title`)}</AppText>
                    <AppText variant="callout" muted>
                      {t(`badges.items.${b.id}.desc`)}
                    </AppText>
                  </View>
                </View>
                <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
                  <View
                    style={[
                      styles.bar,
                      {
                        width: `${b.progress * 100}%`,
                        backgroundImage: done ? gradient('meadow', 90) : gradient('lagoon', 90),
                      },
                    ]}
                  />
                </View>
                <AppText variant="caption" muted>
                  {status}
                </AppText>
              </View>
            );
          })}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  loading: { minHeight: 220, alignItems: 'center', justifyContent: 'center' },
  hero: { borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.xl, gap: spacing.md, overflow: 'hidden', marginBottom: spacing.xs },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroMark: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' },
  heroEmoji: { fontSize: 23, lineHeight: 29 },
  heroTitle: { color: '#FFFFFF' },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs, marginTop: spacing.xs },
  score: { color: '#FFFFFF', fontSize: 52, lineHeight: 58, fontWeight: '800', fontVariant: ['tabular-nums'] },
  total: { color: 'rgba(255,255,255,0.72)', fontVariant: ['tabular-nums'] },
  heroTrack: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  heroBar: { height: '100%', borderRadius: radius.pill, backgroundImage: gradient('meadow', 90) },
  heroCaption: { color: 'rgba(255,255,255,0.84)' },
  card: { gap: spacing.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.lg },
  lockedCard: { opacity: 0.8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  emblem: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 27, lineHeight: 34 },
  flex: { flex: 1, gap: 2 },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden', marginTop: spacing.xs },
  bar: { height: '100%' },
});
