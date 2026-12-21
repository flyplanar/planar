import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Text, type ColorValue } from 'react-native';

/** An SF Symbol on iOS, a plain text glyph elsewhere. Decorative: hidden from screen readers. */
export function InflightGlyph({
  name,
  fallback,
  size = 15,
  color,
}: {
  name: SFSymbol;
  fallback: string;
  size?: number;
  color: ColorValue;
}) {
  return (
    <SymbolView
      name={{ ios: name }}
      size={size}
      tintColor={color}
      weight="semibold"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
      fallback={
        <Text
          allowFontScaling={false}
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={{ width: size, fontSize: size * 0.9, lineHeight: size, color, fontWeight: '700', textAlign: 'center' }}
        >
          {fallback}
        </Text>
      }
    />
  );
}
