import { AIRCRAFT_MODELS, collectAircraft, type AircraftMaker, type AircraftModel } from '@planar/stats';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, SectionList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LogbookSectionFooter, LogbookSectionHeader } from '@/components/kit/logbook-list';
import { LogbookScoreCard } from '@/components/kit/logbook-stats';
import { StickerRow } from '@/components/logbook/aircraft-sticker';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText } from '@/components/ui';
import { loggedFlights } from '@/logbook/journal';
import { useJournal } from '@/logbook/use-journal';
import { brand } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const COLUMNS = 3;

type Row = AircraftModel[];

/** Rows of the album, by maker. Fixed: only what is unlocked changes. */
const SECTIONS = [...new Set(AIRCRAFT_MODELS.map(({ maker }) => maker))].map((maker): { maker: AircraftMaker; models: Row; data: Row[] } => {
  const models = AIRCRAFT_MODELS.filter((model) => model.maker === maker);
  return { maker, models, data: Array.from({ length: Math.ceil(models.length / COLUMNS) }, (_, i) => models.slice(i * COLUMNS, (i + 1) * COLUMNS)) };
});

/** The album: one sticker per aircraft type, unlocked by flying on it. */
export default function StickersScreen() {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const { items } = useJournal();

  if (items === null) {
    return (
      <View accessible accessibilityRole="progressbar" accessibilityLabel={t('stickers.title')} style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const collected = collectAircraft(loggedFlights(items));
  const ids = new Set(collected.keys());
  const cell = (width - 2 * spacing.lg) / COLUMNS;
  const month = new Intl.DateTimeFormat(i18n.language, { month: 'short', year: 'numeric' });

  return (
    <SectionList
      sections={SECTIONS}
      keyExtractor={(row) => row[0]!.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={[styles.content, clearance]}
      stickySectionHeadersEnabled={false}
      style={{ backgroundColor: colors.background }}
      ListHeaderComponent={<LogbookScoreCard count={ids.size} total={AIRCRAFT_MODELS.length} tint={brand.dusk[1]} label={t('stickers.summary', { count: ids.size })} />}
      ListFooterComponent={<LogbookSectionFooter>{t('stickers.footer')}</LogbookSectionFooter>}
      renderSectionHeader={({ section }) => (
        <LogbookSectionHeader
          prominent
          title={t(`stickers.makers.${section.maker}`)}
          trailing={
            <AppText variant="callout" muted style={styles.tabular}>
              {t('badges.count', { earned: section.models.filter(({ id }) => ids.has(id)).length, total: section.models.length })}
            </AppText>
          }
        />
      )}
      renderItem={({ item: row }) => (
        <View style={styles.row}>
          <StickerRow models={row} collected={ids} cell={cell} />
          <View style={styles.labels}>
            {row.map((model) => {
              const flown = collected.get(model.id);
              const detail = flown ? [t('logbook.flights', { count: flown.flights }), t('stickers.firstOn', { date: month.format(flown.firstAt) })] : [t('stickers.locked')];
              return (
                <View key={model.id} accessible accessibilityLabel={[model.label, ...detail].join(', ')} style={{ width: cell }}>
                  <AppText variant="callout" muted={!flown} numberOfLines={1} style={[styles.center, flown && styles.flown]}>
                    {model.label}
                  </AppText>
                  {flown
                    ? detail.map((line) => (
                        <AppText key={line} variant="caption" muted numberOfLines={1} style={styles.center}>
                          {line}
                        </AppText>
                      ))
                    : null}
                </View>
              );
            })}
          </View>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  row: { marginBottom: spacing.lg },
  labels: { flexDirection: 'row' },
  center: { textAlign: 'center' },
  flown: { fontWeight: '600' },
  tabular: { fontVariant: ['tabular-nums'] },
});
