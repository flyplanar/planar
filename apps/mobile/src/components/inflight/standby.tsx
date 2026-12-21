import { Pressable, StyleSheet, View } from 'react-native';
import { Glyph } from '@/components/flights/glyph';
import { AppText, PrimaryButton } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import type { InflightStandbyProps } from './standby.types';

/** Nothing tracked yet, laid out like the system "content unavailable" view (iOS: standby.ios.tsx). */
export function InflightStandby({ title, description, primary, secondary }: InflightStandbyProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      <Glyph ios="airplane" fallback="✈" size={44} color={colors.textMuted} />
      <AppText variant="title" accessibilityRole="header" style={styles.center}>
        {title}
      </AppText>
      <AppText variant="callout" muted style={styles.center}>
        {description}
      </AppText>
      <PrimaryButton testID={primary.testID} label={primary.label} onPress={primary.onPress} disabled={primary.disabled} style={styles.button} />
      {secondary.map((action) => (
        <Pressable key={action.label} testID={action.testID} accessibilityRole="button" onPress={action.onPress} disabled={action.disabled} style={styles.link}>
          <AppText variant="headline" style={{ color: colors.accent }}>
            {action.label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.xl },
  center: { textAlign: 'center' },
  button: { marginTop: spacing.md, alignSelf: 'stretch' },
  link: { paddingVertical: spacing.sm },
});
