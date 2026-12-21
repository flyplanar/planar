import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import type { GradientName } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { gradientBg, inkOn, tabular } from './palette';

/** A bright gradient tile for a fun statistic: emoji sticker, big number, playful caption. */
export function FunTile({
  tone,
  emoji,
  label,
  value,
  caption,
}: {
  tone: GradientName;
  emoji: string;
  label: string;
  value: string;
  caption: string;
}) {
  const ink = inkOn[tone];
  return (
    <View accessible accessibilityLabel={`${label}, ${value}. ${caption}`} style={[styles.tile, gradientBg(tone, 145)]}>
      <View style={[styles.emoji, { backgroundColor: ink.chip }]}>
        <AppText style={styles.emojiText} maxFontSizeMultiplier={1.3}>
          {emoji}
        </AppText>
      </View>
      <AppText variant="display" numberOfLines={1} adjustsFontSizeToFit style={[styles.value, tabular, { color: ink.text }]}>
        {value}
      </AppText>
      <AppText variant="caption" style={[styles.label, { color: ink.text }]}>
        {label}
      </AppText>
      <AppText variant="caption" style={{ color: ink.soft }}>
        {caption}
      </AppText>
    </View>
  );
}

/** A calmer surface tile for plain totals, with a coloured number. */
export function TotalTile({ emoji, label, value, accent }: { emoji: string; label: string; value: string; accent: string }) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${value}`}
      style={[styles.tile, styles.total, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={[styles.emoji, { backgroundColor: colors.surfaceMuted }]}>
        <AppText style={styles.emojiText} maxFontSizeMultiplier={1.3}>
          {emoji}
        </AppText>
      </View>
      <AppText variant="display" numberOfLines={1} adjustsFontSizeToFit style={[styles.value, tabular, { color: accent }]}>
        {value}
      </AppText>
      <AppText variant="caption" muted>
        {label}
      </AppText>
    </View>
  );
}

export const tileGrid = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
}).grid;

const styles = StyleSheet.create({
  tile: {
    flexBasis: '46%',
    flexGrow: 1,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    padding: spacing.lg,
    gap: 2,
    overflow: 'hidden',
  },
  total: { borderWidth: StyleSheet.hairlineWidth },
  emoji: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  emojiText: { fontSize: 22, lineHeight: 28 },
  value: { fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.5 },
  label: { fontWeight: '700' },
});
