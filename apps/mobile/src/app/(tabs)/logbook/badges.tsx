import { computeBadges, type Badge } from '@planar/stats';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { LogbookGroup, LogbookProgressRow, LogbookSectionHeader } from '@/components/kit/logbook-list';
import { logbookBadgeIcons } from '@/components/kit/logbook-symbol';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText } from '@/components/ui';
import { loadJournal, loggedFlights } from '@/logbook/journal';
import { brand } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Earned badges take a warm tint; the rest stay grey until they are earned. */
const EARNED_TINT = brand.sunset[0];

export default function BadgesScreen() {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [badges, setBadges] = useState<Badge[] | null>(null);

  // Same flights as the logbook (past flights, imported diaries and real tracks), so the count matches.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadJournal().then(
        (items) => active && setBadges(computeBadges(loggedFlights(items))),
        () => active && setBadges(computeBadges([])),
      );
      return () => {
        active = false;
      };
    }, []),
  );

  if (badges === null) {
    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t('badges.title')}
        style={[styles.loading, { backgroundColor: colors.background }]}
      >
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const date = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' });
  const pct = new Intl.NumberFormat(i18n.language, { style: 'percent', maximumFractionDigits: 0 });
  const earnedList = badges.filter((b) => b.earnedAt !== null).sort((a, b) => b.earnedAt! - a.earnedAt!);
  const pending = badges.filter((b) => b.earnedAt === null).sort((a, b) => b.progress - a.progress);
  const progress = badges.length ? earnedList.length / badges.length : 0;

  const row = (b: Badge) => {
    const done = b.earnedAt !== null;
    return (
      <LogbookProgressRow
        key={b.id}
        icon={logbookBadgeIcons[b.id]}
        tint={EARNED_TINT}
        title={t(`badges.items.${b.id}.title`)}
        detail={t(`badges.items.${b.id}.desc`)}
        status={done ? t('badges.earnedOn', { date: date.format(b.earnedAt!) }) : pct.format(b.progress)}
        progress={b.progress}
        done={done}
      />
    );
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, clearance]}
      style={{ backgroundColor: colors.background }}
    >
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t('badges.summary', { earned: earnedList.length, total: badges.length })}
        accessibilityValue={{ min: 0, max: badges.length, now: earnedList.length }}
        style={[styles.summary, { backgroundColor: colors.surface }]}
      >
        <View style={styles.scoreRow}>
          <AppText variant="display" style={styles.score}>
            {earnedList.length}
          </AppText>
          <AppText variant="headline" muted style={styles.total}>
            / {badges.length}
          </AppText>
        </View>
        <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
          <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: EARNED_TINT }]} />
        </View>
        <AppText variant="callout" muted>
          {t('badges.summary', { earned: earnedList.length, total: badges.length })}
        </AppText>
      </View>

      {earnedList.length ? (
        <>
          <LogbookSectionHeader title={t('badges.earnedTitle')} />
          <LogbookGroup>{earnedList.map(row)}</LogbookGroup>
        </>
      ) : null}
      {pending.length ? (
        <>
          <LogbookSectionHeader title={t('badges.pendingTitle')} />
          <LogbookGroup>{pending.map(row)}</LogbookGroup>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  summary: { borderRadius: radius.md, borderCurve: 'continuous', padding: spacing.lg, gap: spacing.sm },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  score: { fontVariant: ['tabular-nums'] },
  total: { fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
});
