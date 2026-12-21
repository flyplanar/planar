import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Text, type ColorValue } from 'react-native';

type SFName = Extract<SymbolViewProps['name'], string>;

/** An SF Symbol on iOS, a plain text glyph elsewhere. Decorative: hidden from screen readers. */
export function Glyph({ name, fallback, size = 17, color }: { name: SFName; fallback: string; size?: number; color: ColorValue }) {
  return (
    <SymbolView
      name={name}
      size={size}
      tintColor={color}
      weight="semibold"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      fallback={
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no"
          maxFontSizeMultiplier={1.4}
          style={{ fontSize: size, lineHeight: size * 1.2, color, fontWeight: '700' }}
        >
          {fallback}
        </Text>
      }
    />
  );
}
