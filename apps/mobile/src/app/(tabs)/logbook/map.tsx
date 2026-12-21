import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { LogbookSymbol, logbookIcons } from '@/components/kit/logbook-symbol';
import { useTabBarClearance } from '@/components/tab-clearance';
import { AppText } from '@/components/ui';
import { loadJournal } from '@/logbook/journal';
import { logbookMapOf, type LogbookMap } from '@/logbook/map-data';
import { useBasemap } from '@/map/use-basemap';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Centered message with a symbol, in the spirit of the system's "content unavailable" views. */
function Unavailable({ title, body }: { title: string; body?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.fill, styles.center, styles.padded, { backgroundColor: colors.background }]}>
      <LogbookSymbol icon={logbookIcons.map} size={44} color={colors.textMuted} />
      <AppText variant="title" accessibilityRole="header" style={[styles.centerText, styles.unavailableTitle]}>
        {title}
      </AppText>
      {body ? (
        <AppText muted style={styles.centerText}>
          {body}
        </AppText>
      ) : null}
    </View>
  );
}

export default function LogbookMapScreen() {
  const clearance = useTabBarClearance();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { style, error } = useBasemap();
  const [data, setData] = useState<LogbookMap | null>(null);

  // Reloaded on every focus: a flight or track opened from this map can be deleted before coming
  // back. Cheap after the first load, since recorded paths are cached in memory across visits; the
  // previous data stays on screen meanwhile.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadJournal()
        .then((items) => logbookMapOf(items, colors.accent))
        .then(
          (d) => active && setData(d),
          () => active && setData({ tracks: [], airports: [], lines: { type: 'FeatureCollection', features: [] }, dots: { type: 'FeatureCollection', features: [] }, bounds: null }),
        );
      return () => {
        active = false;
      };
    }, [colors.accent]),
  );

  if (!data || (data.tracks.length && !style && !error)) {
    return (
      <View style={[styles.fill, styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (!data.tracks.length || !data.bounds) return <Unavailable title={t('logbookMap.emptyTitle')} body={t('logbookMap.emptyBodyAll')} />;
  if (!style) return <Unavailable title={t('logbookMap.mapUnavailable')} />;

  const open = (properties: Record<string, unknown> | null | undefined) => {
    const id = properties?.id;
    if (typeof id !== 'string') return;
    if (properties?.kind === 'flight') router.push({ pathname: '/logbook/flight/[id]', params: { id } });
    else router.push({ pathname: '/logbook/track/[id]', params: { id } });
  };

  return (
    <View style={styles.fill}>
      <View style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} attribution compass={false}>
          <Camera
            initialViewState={{
              bounds: data.bounds,
              // Keep the lines clear of the caption and the floating tab bar.
              padding: { top: 40, right: 40, bottom: clearance.paddingBottom + 90, left: 40 },
            }}
          />
          <GeoJSONSource id="flights" data={data.lines} onPress={(e) => open(e.nativeEvent.features[0]?.properties)}>
            <Layer
              id="flights-line"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': ['get', 'color'],
                'line-width': ['interpolate', ['linear'], ['zoom'], 1, 1.5, 6, 3],
                'line-opacity': 0.9,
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
      <View style={[styles.caption, { bottom: clearance.paddingBottom, backgroundColor: colors.surface }]}>
        <AppText variant="headline" accessibilityRole="header">
          {`${t('logbook.flights', { count: data.tracks.length })} · ${t('logbook.airportsCount', { count: data.airports.length })}`}
        </AppText>
        <AppText variant="caption" muted>
          {t('logbookMap.tapHintAll')}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  padded: { padding: spacing.xl, gap: spacing.sm },
  centerText: { textAlign: 'center', maxWidth: 420 },
  unavailableTitle: { fontWeight: '700', marginTop: spacing.sm },
  caption: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    gap: 2,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
});
