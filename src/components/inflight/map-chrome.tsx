import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { SFSymbol } from 'expo-symbols';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { radius } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { InflightGlyph } from './glyph';

const GLASS = Platform.OS === 'ios' && isLiquidGlassAvailable();

/** Backing for controls floating over the map: Liquid Glass where the system has it, a plain surface elsewhere. */
export function MapSurface({ style, children, ...rest }: ViewProps) {
  const { colors } = useTheme();
  if (GLASS) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive style={[styles.surface, style]} {...rest}>
        {children}
      </GlassView>
    );
  }
  return (
    <View
      style={[styles.surface, styles.solid, { backgroundColor: colors.surface, borderColor: colors.border }, style]}
      {...rest}
    >
      {children}
    </View>
  );
}

/** Round 44 pt map button with an SF Symbol, in the style of the system map controls. */
export function MapButton({
  symbol,
  fallback,
  label,
  onPress,
  style,
}: {
  symbol: SFSymbol;
  fallback: string;
  label: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <MapSurface style={[styles.button, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => [styles.buttonHit, { opacity: pressed ? 0.6 : 1 }]}
      >
        <InflightGlyph name={symbol} fallback={fallback} size={19} color={colors.accent} />
      </Pressable>
    </MapSurface>
  );
}

const styles = StyleSheet.create({
  surface: { borderRadius: radius.pill, overflow: 'hidden' },
  solid: {
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
    overflow: 'visible',
  },
  button: { width: 44, height: 44 },
  buttonHit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
