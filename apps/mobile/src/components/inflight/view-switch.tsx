import { SegmentedControl } from '@expo/ui/community/segmented-control';
import { StyleSheet, View } from 'react-native';
import { spacing } from '@/theme/tokens';
import { MapSurface } from './map-chrome';

export type InflightView = 'pfd' | 'map';
const VIEWS: readonly InflightView[] = ['pfd', 'map'];

/**
 * Native segmented control switching between the instruments and the map. Over the map it sits on a
 * floating surface so it stays legible on any basemap; over the black instruments it is forced dark.
 */
export function ViewSwitch({
  value,
  labels,
  accessibilityLabel,
  onChange,
}: {
  value: InflightView;
  labels: Record<InflightView, string>;
  accessibilityLabel: string;
  onChange: (view: InflightView) => void;
}) {
  const control = (
    <SegmentedControl
      testID="inflight-view-switch"
      accessibilityLabel={accessibilityLabel}
      values={VIEWS.map((v) => labels[v])}
      selectedIndex={VIEWS.indexOf(value)}
      appearance={value === 'pfd' ? 'dark' : undefined}
      onChange={(e) => {
        const next = VIEWS[e.nativeEvent.selectedSegmentIndex];
        if (next && next !== value) onChange(next);
      }}
      style={styles.control}
    />
  );
  if (value === 'pfd') return <View style={styles.bare}>{control}</View>;
  return <MapSurface style={styles.surface}>{control}</MapSurface>;
}

const styles = StyleSheet.create({
  control: { width: 208 },
  bare: { paddingVertical: spacing.xs },
  surface: { padding: spacing.xs },
});
