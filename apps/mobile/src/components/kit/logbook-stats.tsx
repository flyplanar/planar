import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { LogbookSymbol, type LogbookIcon } from './logbook-symbol';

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
  value: { fontWeight: '700', fontVariant: ['tabular-nums'] },
});
