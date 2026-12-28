import { Canvas, Circle, LinearGradient, Path, Skia, vec } from '@shopify/react-native-skia';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { AppText } from '@/components/ui';
import { radius, spacing, type Scheme } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Checked for colour blindness and contrast on both card surfaces; every colour also has a written label. */
export const chartColors = {
  light: { instance: '#3A7BFF', flights: '#FF5F6D', tracks: '#12A67C', time: '#0E9FC0' },
  dark: { instance: '#3A7BFF', flights: '#FF5F6D', tracks: '#1FAE84', time: '#18B4D2' },
} as const satisfies Record<Scheme, Record<string, string>>;

/** The instance page never scrolls: this is the largest text it has room for. */
export const MAX_TEXT = 1.35;

function useSize() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const onLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) =>
    setSize((old) => (old.width === layout.width && old.height === layout.height ? old : { width: layout.width, height: layout.height }));
  return { ...size, onLayout };
}

export function ChartCard({ title, value, label, children, style }: {
  title: string;
  value?: string;
  /** What a screen reader says instead of the drawing. */
  label?: string;
  children: ReactNode;
  style?: object;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }, style]} accessible={label !== undefined} accessibilityLabel={label}>
      <View style={styles.cardHeader}>
        <AppText maxFontSizeMultiplier={MAX_TEXT} variant="callout" numberOfLines={1} style={styles.cardTitle}>
          {title}
        </AppText>
        {value ? (
          <AppText maxFontSizeMultiplier={MAX_TEXT} variant="callout" muted numberOfLines={1}>
            {value}
          </AppText>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** Response times, the latest at the right. The scale starts at zero so a calm server looks calm. */
export function PulseChart({ samples, capacity }: { samples: readonly number[]; capacity: number }) {
  const { scheme, colors } = useTheme();
  const color = chartColors[scheme].time;
  const { width, height, onLayout } = useSize();
  const drawn = useMemo(() => {
    if (!width || !height || !samples.length) return null;
    const pad = 6;
    const top = Math.max(...samples) * 1.25 || 1;
    const step = (width - pad * 2) / (capacity - 1);
    const points = samples.map((ms, i) => ({
      x: width - pad - (samples.length - 1 - i) * step,
      y: height - 2 - (ms / top) * (height - pad - 2),
    }));
    const line = Skia.PathBuilder.Make().moveTo(points[0]!.x, points[0]!.y);
    points.forEach((p, i) => {
      if (!i) return;
      const before = points[i - 1]!;
      const middle = (before.x + p.x) / 2;
      line.cubicTo(middle, before.y, middle, p.y, p.x, p.y);
    });
    const path = line.build();
    const last = points.at(-1)!;
    const area = Skia.PathBuilder.Make().addPath(path).lineTo(last.x, height).lineTo(points[0]!.x, height).close().build();
    return { path, area, last };
  }, [samples, capacity, width, height]);
  return (
    <View style={styles.fill} onLayout={onLayout}>
      <Canvas style={StyleSheet.absoluteFill}>
        {drawn ? (
          <>
            {samples.length > 1 ? (
              <>
                <Path path={drawn.area}>
                  <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={[`${color}40`, `${color}05`]} />
                </Path>
                <Path path={drawn.path} style="stroke" strokeWidth={2} strokeCap="round" strokeJoin="round" color={color} />
              </>
            ) : null}
            <Circle cx={drawn.last.x} cy={drawn.last.y} r={6} color={colors.surface} />
            <Circle cx={drawn.last.x} cy={drawn.last.y} r={4} color={color} />
          </>
        ) : null}
      </Canvas>
    </View>
  );
}

function Ring({ share, color, size, inset, thickness }: { share: number; color: string; size: number; inset: number; thickness: number }) {
  const end = useSharedValue(0);
  useEffect(() => {
    end.set(withTiming(share, { duration: 900 }));
  }, [share, end]);
  const path = useMemo(() => {
    const edge = inset + thickness / 2;
    return Skia.PathBuilder.Make().addArc(Skia.XYWHRect(edge, edge, size - edge * 2, size - edge * 2), -90, 359.9).build();
  }, [size, inset, thickness]);
  return (
    <>
      <Path path={path} style="stroke" strokeWidth={thickness} color={color} opacity={0.2} />
      {share > 0 ? <Path path={path} style="stroke" strokeWidth={thickness} strokeCap="round" color={color} end={end} /> : null}
    </>
  );
}

/** Concentric rings, the first one outside. */
export function Rings({ rings, size = 92 }: { rings: { share: number; color: string }[]; size?: number }) {
  return (
    <Canvas style={{ width: size, height: size }}>
      {rings.map((ring, i) => (
        <Ring key={i} {...ring} size={size} inset={i * 14} thickness={11} />
      ))}
    </Canvas>
  );
}

/** Part of a limit in use. A sliver stays visible when almost nothing is used. */
export function Meter({ share, color }: { share: number; color: string }) {
  const grown = useSharedValue(0);
  useEffect(() => {
    grown.set(withTiming(Math.min(1, share), { duration: 800 }));
  }, [share, grown]);
  const fill = useAnimatedStyle(() => ({ width: `${grown.value * 100}%` }));
  return (
    <View style={styles.meter}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: 0.2 }]} />
      <Animated.View style={[styles.meterFill, { backgroundColor: color }, share > 0 && styles.sliver, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 44 },
  card: { borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.md + 2, gap: spacing.sm },
  cardHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm },
  cardTitle: { fontWeight: '600', flexShrink: 1 },
  meter: { height: 10, borderRadius: 5, overflow: 'hidden' },
  meterFill: { height: 10, borderRadius: 5 },
  sliver: { minWidth: 10 },
});
