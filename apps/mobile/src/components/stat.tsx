import { StyleSheet, View } from 'react-native';
import { spacing } from '@/theme/tokens';
import { AppText } from './ui';

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.cell} accessible accessibilityLabel={`${label}, ${value}`}>
      <AppText variant="caption" muted numberOfLines={1}>
        {label}
      </AppText>
      <AppText variant="headline" numberOfLines={1}>
        {value}
      </AppText>
    </View>
  );
}

export const statGrid = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md, columnGap: spacing.lg },
}).grid;

const styles = StyleSheet.create({ cell: { flexBasis: '45%', flexGrow: 1, gap: 2 } });
