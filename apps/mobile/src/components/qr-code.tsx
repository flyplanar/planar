import { Canvas, Path, Skia } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { toQR } from 'toqr';
import { radius } from '@/theme/tokens';

/** Light modules a reader needs around the code. */
const QUIET_ZONE = 4;

/** A QR code, dark on white in both themes: many readers do not take an inverted one. */
export function QrCode({ value, size, accessibilityLabel }: { value: string; size: number; accessibilityLabel: string }) {
  const { path, scale } = useMemo(() => {
    const modules = toQR(value);
    const side = Math.sqrt(modules.length);
    let svg = '';
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        if (!modules[y * side + x]) continue;
        // One rectangle per run, so that no hairline shows between two modules.
        const start = x;
        while (x + 1 < side && modules[y * side + x + 1]) x++;
        svg += `M${start + QUIET_ZONE} ${y + QUIET_ZONE}H${x + 1 + QUIET_ZONE}V${y + 1 + QUIET_ZONE}H${start + QUIET_ZONE}Z`;
      }
    }
    return { path: Skia.Path.MakeFromSVGString(svg)!, scale: size / (side + 2 * QUIET_ZONE) };
  }, [value, size]);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel} style={[styles.card, { width: size, height: size }]}>
      <Canvas style={styles.canvas}>
        <Path path={path} color="#0B1220" transform={[{ scale }]} antiAlias={false} />
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden' },
  canvas: { flex: 1 },
});
