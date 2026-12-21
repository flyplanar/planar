import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Text } from 'react-native';

/** SF Symbol on iOS, a plain text glyph elsewhere. Decorative: hidden from screen readers. */
export function Glyph({ ios, fallback, size = 18, color }: { ios: SFSymbol; fallback: string; size?: number; color: string }) {
  return (
    <SymbolView
      name={{ ios }}
      size={size}
      tintColor={color}
      weight="semibold"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
      fallback={
        <Text
          allowFontScaling={false}
          style={{
            fontSize: size * 0.9,
            lineHeight: size,
            color,
            textAlign: 'center',
            width: size,
          }}
        >
          {fallback}
        </Text>
      }
    />
  );
}
