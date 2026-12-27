import { router, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { LogbookSymbol, logbookIcons, type LogbookIcon } from './logbook-symbol';

/** One statistic: tinted symbol, muted label, a large value, an optional line below. */
export function LogbookStatTile({
  icon,
  tint,
  label,
  value,
  detail,
}: {
  icon: LogbookIcon;
  /** Symbol colour; the accent by default, so every statistic reads the same. */
  tint?: string;
  label: string;
  value: string;
  detail?: string;
}) {
  const { colors } = useTheme();
  const color = tint ?? colors.accent;
  return (
    <View
      accessible
      accessibilityLabel={[label, value, detail].filter(Boolean).join(', ')}
      style={[styles.tile, { backgroundColor: colors.surface }]}
    >
      <View style={styles.labelRow}>
        <LogbookSymbol icon={icon} size={14} color={color} />
        <AppText variant="caption" muted style={styles.label} numberOfLines={1}>
          {label}
        </AppText>
      </View>
      <AppText variant="title" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={styles.value}>
        {value}
      </AppText>
      {detail ? (
        <AppText variant="caption" muted numberOfLines={1}>
          {detail}
        </AppText>
      ) : null}
    </View>
  );
}

/** The last tile of the grid: opens the page of the other statistics. */
export function LogbookMoreTile({ href, label, value, detail }: { href: Href; label: string; value: string; detail: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, value, detail].join(', ')}
      onPress={() => router.push(href)}
      style={({ pressed }) => [styles.tile, { backgroundColor: pressed ? colors.surfaceMuted : colors.surface }]}
    >
      <View style={styles.labelRow}>
        <LogbookSymbol icon={logbookIcons.stats} size={14} color={colors.accent} />
        <AppText variant="caption" style={[styles.label, styles.moreLabel, { color: colors.accent }]} numberOfLines={1}>
          {label}
        </AppText>
        <LogbookSymbol icon={logbookIcons.chevron} size={12} color={colors.textMuted} />
      </View>
      <AppText variant="title" style={styles.value}>
        {value}
      </AppText>
      <AppText variant="caption" muted numberOfLines={1}>
        {detail}
      </AppText>
    </Pressable>
  );
}

/** How much of a collection is unlocked: a large count, a bar and one line of text. */
export function LogbookScoreCard({ count, total, tint, label }: { count: number; total: number; tint: string; label: string }) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: total, now: count }}
      style={[styles.score, { backgroundColor: colors.surface }]}
    >
      <View style={styles.scoreRow}>
        <AppText variant="display" style={styles.tabular}>
          {count}
        </AppText>
        <AppText variant="headline" muted style={styles.tabular}>
          / {total}
        </AppText>
      </View>
      <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
        <View style={[styles.fill, { width: `${total ? (count / total) * 100 : 0}%`, backgroundColor: tint }]} />
      </View>
      <AppText variant="callout" muted>
        {label}
      </AppText>
    </View>
  );
}

/** Two-column grid of stat tiles. */
export function LogbookStatGrid({ children }: { children: ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tile: {
    flexBasis: '46%',
    flexGrow: 1,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    padding: spacing.md,
    paddingHorizontal: spacing.lg,
    gap: 2,
    minHeight: 88,
  },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, marginBottom: 2 },
  label: { flexShrink: 1, fontWeight: '600' },
  moreLabel: { flex: 1 },
  score: { borderRadius: radius.md, borderCurve: 'continuous', padding: spacing.lg, gap: spacing.sm },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.xs },
  tabular: { fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
  value: { fontWeight: '700', fontVariant: ['tabular-nums'] },
});
