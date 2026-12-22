import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableProps, type TextProps, type ViewProps } from 'react-native';
import { radius, spacing, type } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type Variant = keyof typeof type;

export function AppText({ variant = 'body', muted, style, ...rest }: TextProps & { variant?: Variant; muted?: boolean }) {
  const { colors } = useTheme();
  return (
    <Text
      maxFontSizeMultiplier={2}
      style={[type[variant], { color: muted ? colors.textMuted : colors.text }, style]}
      {...rest}
    />
  );
}

export function Card({ style, ...rest }: ViewProps) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, style]}
      {...rest}
    />
  );
}

export function EmptyState({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <Card style={styles.empty}>
      <AppText variant="headline" accessibilityRole="header">
        {title}
      </AppText>
      <AppText muted>{body}</AppText>
      {children}
    </Card>
  );
}

export function PrimaryButton({
  label,
  tone = 'accent',
  style,
  ...rest
}: PressableProps & { label: string; tone?: 'accent' | 'danger' }) {
  const { colors } = useTheme();
  const bg = tone === 'danger' ? colors.danger : colors.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ ...rest.accessibilityState, disabled: !!rest.disabled }}
      style={(state) => [
        styles.button,
        { backgroundColor: bg, opacity: rest.disabled ? 0.5 : state.pressed ? 0.8 : 1 },
        typeof style === 'function' ? style(state) : style,
      ]}
      {...rest}
    >
      <AppText variant="headline" style={{ color: colors.accentText }}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.lg,
  },
  empty: { gap: spacing.sm },
  button: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
});
