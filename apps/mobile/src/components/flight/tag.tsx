import type { SFSymbol } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';
import { roundedFace, withAlpha } from './look';

/**
 * Planar's luggage-tag: a soft card with a punched eyelet on the left, a tinted glyph, a tiny
 * caption and a bold value (terminal, gate, belt…).
 */
export function Tag({ ios, fallback, label, value, tint, a11y }: { ios: SFSymbol; fallback: string; label: string; value: string; tint: string; a11y: string }) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={a11y}
      style={[styles.tag, { backgroundColor: withAlpha(tint, 0.14), borderColor: withAlpha(tint, 0.45) }]}
    >
      <View style={[styles.eyelet, { backgroundColor: colors.surface, borderColor: withAlpha(tint, 0.6) }]} />
      <Glyph ios={ios} fallback={fallback} size={16} color={tint} />
      <View>
        <AppText style={[styles.label, { color: tint }]} maxFontSizeMultiplier={1.6}>
          {label}
        </AppText>
        <AppText style={styles.value} maxFontSizeMultiplier={1.6}>
          {value}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.sm,
    paddingRight: spacing.lg,
    paddingVertical: 6,
    borderWidth: 1.5,
    borderTopLeftRadius: 8,
    borderBottomLeftRadius: 8,
    borderTopRightRadius: 18,
    borderBottomRightRadius: 18,
    minHeight: 44,
  },
  eyelet: { width: 9, height: 9, borderRadius: 5, borderWidth: 1.5 },
  label: { fontSize: 10, lineHeight: 12, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase' },
  value: { fontSize: 17, lineHeight: 21, fontWeight: '800', fontFamily: roundedFace, fontVariant: ['tabular-nums'] },
});
