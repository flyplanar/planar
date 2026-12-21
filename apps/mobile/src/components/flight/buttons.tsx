import type { SFSymbol } from 'expo-symbols';
import { Pressable, StyleSheet, type PressableProps } from 'react-native';
import { AppText } from '@/components/ui';
import { brand, gradient, type GradientName } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';
import { roundedFace, withAlpha } from './look';

type Icon = { ios: SFSymbol; fallback: string };
/** Dark ink keeps the label readable on every brand gradient, light or dark scheme. */
const INK = brand.night[0];

/** Big gradient pill for the main action of a section. */
export function GradientButton({ label, icon, tone = 'lagoon', style, ...rest }: Omit<PressableProps, 'children'> & { label: string; icon: Icon; tone?: GradientName }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      style={(state) => [
        styles.button,
        { backgroundImage: gradient(tone, 100), opacity: rest.disabled ? 0.5 : 1, transform: [{ scale: state.pressed ? 0.98 : 1 }] },
        typeof style === 'function' ? style(state) : style,
      ]}
      {...rest}
    >
      <Glyph ios={icon.ios} fallback={icon.fallback} size={18} color={INK} />
      <AppText variant="headline" style={[styles.label, { color: INK }]}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** Soft outlined pill for a destructive action that should not shout. */
export function DangerButton({ label, icon, style, ...rest }: Omit<PressableProps, 'children'> & { label: string; icon: Icon }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      style={(state) => [
        styles.button,
        styles.outlined,
        { borderColor: withAlpha(colors.danger, 0.55), backgroundColor: withAlpha(colors.danger, state.pressed ? 0.16 : 0.07) },
        typeof style === 'function' ? style(state) : style,
      ]}
      {...rest}
    >
      <Glyph ios={icon.ios} fallback={icon.fallback} size={17} color={colors.danger} />
      <AppText variant="headline" style={[styles.label, { color: colors.danger }]}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 52,
    borderRadius: 999,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  outlined: { borderWidth: 1.5 },
  label: { fontFamily: roundedFace, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
});
