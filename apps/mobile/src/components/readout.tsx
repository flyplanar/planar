import { StyleSheet, View } from 'react-native';
import { AppText } from './ui';

/** One instrument value. Exposed to screen readers as a single "label, value unit" element. */
export function Readout({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <View style={styles.cell} accessible accessibilityLabel={`${label}, ${value}${unit ? ` ${unit}` : ''}`}>
      <AppText variant="caption" muted numberOfLines={1}>
        {label}
      </AppText>
      <View style={styles.value}>
        <AppText variant="readout" numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </AppText>
        {unit ? (
          <AppText variant="callout" muted>
            {unit}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Two columns: 2 × 40 % plus the grid's column gap always fits.
  cell: { flexBasis: '40%', flexGrow: 1, gap: 2 },
  value: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
});
