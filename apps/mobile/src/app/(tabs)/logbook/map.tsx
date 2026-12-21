import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { DISTANCE_BUCKETS_M } from '@planar/stats';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { formatKm } from '@/components/format';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText, Card, EmptyState } from '@/components/ui';
import { loadLogbookMap, type LogbookMap } from '@/logbook/map-data';
import { useBasemap } from '@/map/use-basemap';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

export default function LogbookMapScreen() {
  const clearance = useTabBarClearance();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { style, error } = useBasemap();
  const [data, setData] = useState<LogbookMap | null>(null);

  // Reloaded on every focus: a track opened from this map can be deleted before coming back.
  // Cheap after the first load, since simplified paths are cached in memory across visits; the
  // previous data stays on screen meanwhile.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadLogbookMap().then((d) => active && setData(d));
      return () => {
        active = false;
      };
    }, []),
  );

  // One colour per distance class (short → ultra long), from the theme so it follows dark mode.
  const bucketColors = [colors.success, colors.accent, colors.estimated, colors.warning];
  const km = (m: number) => formatKm(m, i18n.language);
  const legend = [
    t('logbookMap.legendUnder', { max: km(DISTANCE_BUCKETS_M[0]) }),
    ...DISTANCE_BUCKETS_M.slice(1).map((max, i) => t('logbookMap.legendBetween', { min: km(DISTANCE_BUCKETS_M[i]!), max: km(max) })),
    t('logbookMap.legendOver', { min: km(DISTANCE_BUCKETS_M.at(-1)!) }),
  ];

  if (!data || (data.tracks.length && !style && !error)) return <ActivityIndicator style={styles.fill} />;
  if (!data.tracks.length || !data.bounds) {
    return (
      <View style={styles.padded}>
        <EmptyState title={t('logbookMap.emptyTitle')} body={t('logbookMap.emptyBody')} />
      </View>
    );
  }
  if (!style) {
    return (
      <View style={[styles.fill, styles.center, styles.padded]}>
        <AppText muted>{t('logbookMap.mapUnavailable')}</AppText>
      </View>
    );
  }

  const openTrack = (id: unknown) => {
    if (typeof id === 'string') router.push({ pathname: '/logbook/track/[id]', params: { id } });
  };

  return (
    <View style={styles.fill}>
      <View style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} attribution compass={false}>
          <Camera
            initialViewState={{
              bounds: data.bounds,
              // Keep the lines clear of the legend card and the floating tab bar.
              padding: { top: 40, right: 40, bottom: clearance.paddingBottom + 120, left: 40 },
            }}
          />
          <GeoJSONSource id="flights" data={data.lines} onPress={(e) => openTrack(e.nativeEvent.features[0]?.properties?.id)}>
            <Layer
              id="flights-line"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': ['match', ['get', 'bucket'], 0, bucketColors[0]!, 1, bucketColors[1]!, 2, bucketColors[2]!, bucketColors[3]!],
                'line-width': ['interpolate', ['linear'], ['zoom'], 1, 1.5, 6, 3],
                'line-opacity': 0.85,
              }}
            />
          </GeoJSONSource>
          <GeoJSONSource id="airports" data={data.dots}>
            <Layer
              id="airports-dot"
              type="circle"
              paint={{ 'circle-radius': 4, 'circle-color': colors.text, 'circle-stroke-color': colors.surface, 'circle-stroke-width': 1.5 }}
            />
            <Layer
              id="airports-label"
              type="symbol"
              // Codes only once zoomed in a little: at world scale they would pile up.
              minzoom={3}
              layout={{ 'text-field': ['get', 'code'], 'text-font': ['noto-sans-medium'], 'text-size': 12, 'text-offset': [0, 1], 'text-anchor': 'top' }}
              paint={{ 'text-color': colors.text, 'text-halo-color': colors.background, 'text-halo-width': 1.5 }}
            />
          </GeoJSONSource>
        </Map>
      </View>
      <Card style={[styles.legend, { bottom: clearance.paddingBottom }]}>
        <AppText variant="caption" muted>
          {t('logbookMap.legendTitle', { count: data.tracks.length })}
        </AppText>
        <View style={styles.legendRow}>
          {legend.map((label, i) => (
            <View key={label} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: bucketColors[i] }]} />
              <AppText variant="caption">{label}</AppText>
            </View>
          ))}
        </View>
        <AppText variant="caption" muted>
          {t('logbookMap.tapHint')}
        </AppText>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  padded: { padding: spacing.lg },
  legend: { position: 'absolute', left: spacing.lg, right: spacing.lg, gap: spacing.xs },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  swatch: { width: 14, height: 4, borderRadius: radius.sm },
});
