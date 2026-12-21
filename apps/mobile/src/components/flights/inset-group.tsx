import type { SFSymbol } from 'expo-symbols';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';

/** Width of the leading icon column, so row text and separators line up across a group. */
export const ROW_ICON_WIDTH = 32;

/** Rounded inset grouped container, the same shape as the flight cards. */
export function InsetGroup({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>{children}</View>;
}

/** Section title above a group or a list of cards, with an optional trailing count. */
export function SectionHeader({ title, count }: { title: string; count?: number }) {
  return (
    <View style={styles.header}>
      <AppText accessibilityRole="header" numberOfLines={1} style={styles.headerTitle}>
        {title}
      </AppText>
      {count ? (
        <AppText variant="callout" muted style={styles.tabular} accessibilityElementsHidden importantForAccessibility="no">
          {count}
        </AppText>
      ) : null}
    </View>
  );
}

/** A plain row of an inset group: leading symbol and text, optionally tappable in the accent colour. */
export function GroupRow({
  icon,
  fallback,
  label,
  onPress,
  last,
  testID,
}: {
  icon: SFSymbol;
  fallback: string;
  label: string;
  onPress?: () => void;
  last?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const tint = onPress ? colors.accent : colors.textMuted;
  const content = (pressed: boolean) => (
    <View style={[styles.row, { backgroundColor: pressed ? colors.surfaceMuted : colors.surface }]}>
      <View style={styles.icon}>
        <Glyph ios={icon} fallback={fallback} size={18} color={tint} />
      </View>
      <View style={[styles.rowMain, !last && { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
        <AppText variant={onPress ? 'body' : 'callout'} muted={!onPress} style={[styles.flex, onPress && { color: colors.accent }]}>
          {label}
        </AppText>
      </View>
    </View>
  );
  if (!onPress) return content(false);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
      {({ pressed }) => content(pressed)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  tabular: { fontVariant: ['tabular-nums'] },
  group: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  headerTitle: { fontSize: 20, lineHeight: 25, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.lg, minHeight: 48 },
  icon: { width: ROW_ICON_WIDTH, alignItems: 'flex-start', justifyContent: 'center' },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    paddingVertical: spacing.md,
    paddingRight: spacing.lg,
  },
});
