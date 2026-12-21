import { SegmentedControl } from '@expo/ui/community/segmented-control';
import { MenuView } from '@expo/ui/community/menu';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { LogbookSymbol, logbookIcons } from './logbook-symbol';

/** Up to this many choices ("All" included) fit a segmented control; more go in a menu. */
const MAX_SEGMENTS = 4;

/**
 * Year filter: a native segmented control for a few years, a native menu beyond that.
 * `allValue` stands for every year and is always the first choice.
 */
export function LogbookYearPicker({
  years,
  value,
  allValue,
  allLabel,
  accessibilityLabel,
  onChange,
}: {
  years: readonly number[];
  value: number;
  allValue: number;
  allLabel: string;
  accessibilityLabel: string;
  onChange: (year: number) => void;
}) {
  const { colors, scheme } = useTheme();
  const options = [allValue, ...years];
  const label = (year: number) => (year === allValue ? allLabel : String(year));

  if (options.length <= MAX_SEGMENTS) {
    return (
      <SegmentedControl
        values={options.map(label)}
        selectedIndex={Math.max(0, options.indexOf(value))}
        onChange={(event) => onChange(options[event.nativeEvent.selectedSegmentIndex] ?? allValue)}
        accessibilityLabel={accessibilityLabel}
        appearance={scheme}
        style={styles.segmented}
      />
    );
  }

  return (
    <View style={styles.menuRow}>
      <MenuView
        title={accessibilityLabel}
        colorScheme={scheme}
        actions={options.map((year) => ({ id: String(year), title: label(year), state: year === value ? 'on' : 'off' }))}
        onPressAction={(event) => onChange(Number(event.nativeEvent.event))}
      >
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={`${accessibilityLabel}, ${label(value)}`}
          style={[styles.menuButton, { backgroundColor: colors.surface }]}
        >
          <AppText variant="headline" style={[styles.menuText, { color: colors.accent }]}>
            {label(value)}
          </AppText>
          <LogbookSymbol icon={logbookIcons.upDown} size={13} color={colors.accent} />
        </View>
      </MenuView>
    </View>
  );
}

const styles = StyleSheet.create({
  segmented: { width: '100%', minHeight: 32 },
  menuRow: { flexDirection: 'row' },
  menuButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
  },
  menuText: { fontVariant: ['tabular-nums'] },
});
