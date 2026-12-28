import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { LogbookGroup, LogbookLinkRow, LogbookSectionHeader, LogbookValueRow } from '@/components/kit/logbook-list';
import { logbookIcons, logbookStatIcons } from '@/components/kit/logbook-symbol';
import { LogbookYearPicker } from '@/components/kit/logbook-year-picker';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText } from '@/components/ui';
import { ALL_YEARS, itemsOfYear, journalRecap, journalYears, loggedFlights } from '@/logbook/journal';
import { statValues } from '@/logbook/stat-values';
import { placeOf, STAT_GROUPS, type StatGroupId, type StatId } from '@/logbook/stats-list';
import { useJournal } from '@/logbook/use-journal';
import { useSettings } from '@/settings/store';
import { brand } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const TINTS: Record<StatGroupId, string> = { flights: brand.lagoon[1], places: brand.meadow[1], aircraft: brand.sunset[1], perspective: brand.sunset[0] };

/** Every statistic that is neither pinned to the logbook nor switched off. */
export default function StatsScreen() {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ year?: string }>();
  const { altitudeUnit, statPlaces } = useSettings();
  const { items } = useJournal();
  const [pickedYear, setPickedYear] = useState(Number(params.year) || ALL_YEARS);

  if (items === null) {
    return (
      <View accessible accessibilityRole="progressbar" accessibilityLabel={t('stats.more')} style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const years = journalYears(items);
  const year = years.includes(pickedYear) ? pickedYear : ALL_YEARS;
  const selection = itemsOfYear(items, year);
  const recorded = selection.some((item) => item.logged && item.trackId !== null);
  const values = statValues(journalRecap(items, year), loggedFlights(selection), recorded, altitudeUnit, t, i18n.language);
  const groups = STAT_GROUPS.map(({ id, stats }) => ({
    id,
    stats: (stats as readonly StatId[]).filter((stat) => placeOf(statPlaces, stat) === 'more' && values[stat].value !== null),
  })).filter(({ stats }) => stats.length);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]} style={{ backgroundColor: colors.background }}>
      {years.length ? (
        <LogbookYearPicker
          years={years}
          value={year}
          allValue={ALL_YEARS}
          allLabel={t('logbook.yearAll')}
          accessibilityLabel={t('logbook.recapYearSelector')}
          onChange={setPickedYear}
        />
      ) : null}
      {groups.map((group) => (
        <View key={group.id}>
          <LogbookSectionHeader title={t(`stats.groups.${group.id}`)} />
          <LogbookGroup>
            {group.stats.map((stat) => (
              <LogbookValueRow
                key={stat}
                icon={logbookStatIcons[stat]}
                tint={TINTS[group.id]}
                title={t(`stats.items.${stat}`)}
                value={values[stat].value ?? ''}
                detail={values[stat].detail}
              />
            ))}
          </LogbookGroup>
        </View>
      ))}
      {groups.length ? null : (
        <AppText muted style={styles.empty}>
          {t('stats.empty')}
        </AppText>
      )}
      <View style={styles.choose}>
        <LogbookGroup>
          <LogbookLinkRow href="/settings/stats" icon={logbookIcons.stats} tint={brand.lagoon[1]} title={t('stats.choose')} />
        </LogbookGroup>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  empty: { textAlign: 'center', paddingVertical: spacing.xl },
  choose: { marginTop: spacing.xl },
});
