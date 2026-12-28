import { Pressable, StyleSheet, View } from 'react-native';
import { Glyph } from '@/components/flight/glyph';
import { useTheme } from '@/theme/use-theme';

/** Minus and plus side by side, like the stepper of iOS. */
export function Stepper({ label, value, onStep, canDecrease = true, canIncrease = true }: {
  label: string;
  /** Read by screen readers after each step. */
  value: string;
  onStep: (direction: -1 | 1) => void;
  canDecrease?: boolean;
  canIncrease?: boolean;
}) {
  const { colors } = useTheme();
  const side = (direction: -1 | 1, enabled: boolean) => (
    <Pressable
      disabled={!enabled}
      onPress={() => onStep(direction)}
      hitSlop={{ top: 8, bottom: 8 }}
      style={({ pressed }) => [styles.side, { opacity: enabled ? (pressed ? 0.4 : 1) : 0.3 }]}
    >
      <Glyph ios={direction < 0 ? 'minus' : 'plus'} fallback={direction < 0 ? '−' : '+'} size={15} color={colors.text} weight="medium" />
    </Pressable>
  );
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'increment' && canIncrease) onStep(1);
        if (nativeEvent.actionName === 'decrement' && canDecrease) onStep(-1);
      }}
      style={[styles.stepper, { backgroundColor: colors.surfaceMuted }]}
    >
      {side(-1, canDecrease)}
      <View style={[styles.divider, { backgroundColor: colors.border }]} />
      {side(1, canIncrease)}
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', height: 32, borderRadius: 16, borderCurve: 'continuous' },
  side: { width: 46, height: 32, alignItems: 'center', justifyContent: 'center' },
  divider: { width: StyleSheet.hairlineWidth, height: 18 },
});
