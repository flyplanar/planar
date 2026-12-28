import { StyleSheet, View } from 'react-native';
import { Glyph } from './glyph';

/** A route with its aircraft where it is: the part flown stands out, the rest is dimmed. `progress` null: not known, in the middle. */
export function RouteTrack({ progress, color, size }: { progress: number | null; color: string; size: number }) {
  const done = progress === null ? 0.5 : Math.max(0, Math.min(1, progress));
  const thickness = size > 16 ? 3 : 2;
  const line = { height: thickness, borderRadius: thickness / 2, backgroundColor: color };
  return (
    <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[line, { flex: done, opacity: progress === null ? 0.35 : 1 }]} />
      <Glyph ios="airplane" fallback="✈" size={size} color={color} />
      <View style={[line, { flex: 1 - done, opacity: 0.35 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4 },
});
