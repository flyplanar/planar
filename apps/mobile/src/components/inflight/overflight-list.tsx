import { StyleSheet, View } from 'react-native';
import { AppText, Card } from '@/components/ui';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

export interface OverflightListItem {
  id: string;
  name: string;
  sideLabel: string;
  distanceLabel: string;
}

/** Compact readout for nearby places supplied by the offline POI route lookup. */
export function OverflightList({ title, items }: { title: string; items: readonly OverflightListItem[] }) {
  const { colors } = useTheme();
  if (!items.length) return null;

  return (
    <Card style={styles.card}>
      <AppText variant="caption" accessibilityRole="header" style={styles.heading}>
        {title}
      </AppText>
      <View style={styles.rows}>
        {items.map((item) => (
          <View
            key={item.id}
            accessible
            accessibilityLabel={`${item.name}, ${item.sideLabel}, ${item.distanceLabel}`}
            style={styles.row}
          >
            <View style={[styles.marker, { backgroundColor: colors.accent }]} />
            <AppText variant="caption" numberOfLines={1} style={styles.name}>
              {item.name}
            </AppText>
            <View style={styles.detail}>
              <AppText variant="caption" muted numberOfLines={1} style={styles.side}>
                {item.sideLabel}
              </AppText>
              <AppText variant="caption" style={styles.distance}>
                {item.distanceLabel}
              </AppText>
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.md, borderRadius: radius.md, gap: spacing.xs },
  heading: { fontWeight: '700' },
  rows: { gap: spacing.xs },
  row: { minHeight: 26, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  marker: { width: 7, height: 7, borderRadius: radius.pill },
  name: { flex: 1, minWidth: 0 },
  detail: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  side: { maxWidth: 74 },
  distance: { fontVariant: ['tabular-nums'] },
});
