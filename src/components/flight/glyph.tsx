import { SymbolView, type SFSymbol, type SymbolType, type SymbolWeight } from 'expo-symbols';
import { Platform, Text } from 'react-native';
import { symbolName } from '../android-symbols';

/**
 * A small decorative icon: an SF Symbol on iOS, the matching Material Symbol on Android, else a text glyph. Always hidden from
 * screen readers — the surrounding element carries the label.
 */
export function Glyph({
  ios,
  fallback,
  size = 16,
  color,
  weight = 'semibold',
  type = 'monochrome',
  palette,
}: {
  ios: SFSymbol;
  fallback: string;
  size?: number;
  color: string;
  weight?: SymbolWeight;
  type?: SymbolType;
  /** One colour per layer of the symbol (weather symbols). */
  palette?: string[];
}) {
  const text = (
    <Text
      accessible={false}
      importantForAccessibility="no"
      maxFontSizeMultiplier={1.4}
      style={{ fontSize: size * 0.9, lineHeight: size * 1.15, color, textAlign: 'center', minWidth: size }}
    >
      {fallback}
    </Text>
  );
  return (
    <SymbolView
      name={symbolName(ios)}
      fallback={text}
      size={size}
      type={palette ? 'palette' : type}
      colors={palette}
      tintColor={Platform.OS === 'ios' && (palette || type === 'multicolor') ? undefined : color}
      weight={weight}
      resizeMode="scaleAspectFit"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
