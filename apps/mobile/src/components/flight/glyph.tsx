import { SymbolView, type SFSymbol, type SymbolType, type SymbolWeight } from 'expo-symbols';
import { Platform, Text } from 'react-native';

/**
 * A small decorative icon: an SF Symbol on iOS, a text glyph elsewhere. Always hidden from
 * screen readers — the surrounding element carries the label.
 */
export function Glyph({
  ios,
  fallback,
  size = 16,
  color,
  weight = 'semibold',
  type = 'monochrome',
}: {
  ios: SFSymbol;
  fallback: string;
  size?: number;
  color: string;
  weight?: SymbolWeight;
  /** "multicolor" keeps the symbol's own system colours (weather symbols). */
  type?: SymbolType;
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
  if (Platform.OS !== 'ios') return text;
  return (
    <SymbolView
      name={{ ios }}
      fallback={text}
      size={size}
      type={type}
      tintColor={type === 'multicolor' ? undefined : color}
      weight={weight}
      resizeMode="scaleAspectFit"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
