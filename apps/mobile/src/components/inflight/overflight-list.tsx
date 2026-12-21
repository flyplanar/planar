import type { PoiSide } from '@planar/flight-engine';
import type { SFSymbol } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';
import { AppText, Card } from '@/components/ui';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { InflightGlyph } from './glyph';

export interface OverflightListItem {
  id: string;
  name: string;
  side: PoiSide;
  sideLabel: string;
  distanceLabel: string;
}

const SIDE_SYMBOL: Record<PoiSide, { name: SFSymbol; fallback: string }> = {
  left: { name: 'arrow.left.circle.fill', fallback: '←' },
  right: { name: 'arrow.right.circle.fill', fallback: '→' },
  overhead: { name: 'arrow.down.circle.fill', fallback: '↓' },
};

/** Places near the aircraft along the route, from the flight's offline POI pack, as an inset list. */
export function OverflightList({ title, items }: { title: string; items: readonly OverflightListItem[] }) {
  const { colors } = useTheme();
  if (!items.length) return null;

  return (
    <Card style={styles.card}>
      <AppText variant="caption" muted accessibilityRole="header" style={styles.header}>
        {title}
      </AppText>
      {items.map((item, index) => {
        const symbol = SIDE_SYMBOL[item.side];
        return (
          <View
            key={item.id}
            accessible
            accessibilityLabel={`${item.name}, ${item.sideLabel}, ${item.distanceLabel}`}
            style={styles.row}
          >
            <InflightGlyph name={symbol.name} fallback={symbol.fallback} size={20} color={colors.accent} />
            <View
              style={[
                styles.rowBody,
                index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null,
              ]}
            >
              <View style={styles.texts}>
                <AppText variant="callout" numberOfLines={1}>
                  {item.name}
                </AppText>
                <AppText variant="caption" muted numberOfLines={1}>
                  {`${item.sideLabel} · ${item.distanceLabel}`}
                </AppText>
              </View>
            </View>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  header: { paddingBottom: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowBody: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: spacing.xs,
  },
  texts: { gap: 1 },
});
