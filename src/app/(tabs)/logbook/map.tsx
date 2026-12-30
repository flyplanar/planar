import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MapSurface } from '@/components/inflight/map-chrome';
import { LogbookSymbol, logbookIcons } from '@/components/kit/logbook-symbol';
import { TabBarAnchor } from '@/components/tab-bar-anchor';
import { AppText } from '@/components/ui';
import { loadJournal } from '@/logbook/journal';
import { logbookMapOf, type LogbookMap } from '@/logbook/map-data';
import { AirportPlanLayers } from '@/map/airport-plan-layers';
import { frameBounds } from '@/map/frame';
import { useBasemap } from '@/map/use-basemap';
import { useDetailedMap } from '@/map/use-detailed-map';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Gap between the caption and the floating tab bar, which the bottom safe area already covers. */
const CAPTION_GAP = 10;
const HEADER = 44;
/** Room for the caption between the routes and the tab bar. */
const CAPTION = 76;
const SIDE_MARGIN = 28;
/** Closest zoom chosen for the routes; the bundled world map has no more detail beyond it. */
const MAX_FIT_ZOOM = 6;

/** Centered message with a symbol, in the spirit of the system's "content unavailable" views. */
function Unavailable({ title, body }: { title: string; body?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.fill, styles.center, styles.padded, { backgroundColor: colors.background }]}>
      <TabBarAnchor />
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
  const { top, bottom } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();
  const { online, maxZoom, plans, onRegion } = useDetailedMap();
  const { style, error } = useBasemap({ detail: online });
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

  const bounds = data?.bounds ?? null;
  const captionBottom = bottom + CAPTION_GAP;
  const frame = useMemo(() => {
    const area = { top: top + HEADER + 16, right: width - SIDE_MARGIN, bottom: height - captionBottom - CAPTION, left: SIDE_MARGIN };
    return bounds ? frameBounds(bounds, { width, height }, area, MAX_FIT_ZOOM) : null;
  }, [bounds, captionBottom, height, top, width]);

  if (!data || (data.tracks.length && !style && !error)) {
    return (
      <View style={[styles.fill, styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (!data.tracks.length || !frame) return <Unavailable title={t('logbookMap.emptyTitle')} body={t('logbookMap.emptyBodyAll')} />;
  if (!style) return <Unavailable title={t('logbookMap.mapUnavailable')} />;

  const open = (properties: Record<string, unknown> | null | undefined) => {
    const id = properties?.id;
    if (typeof id !== 'string') return;
    if (properties?.kind === 'flight') router.push({ pathname: '/logbook/flight/[id]', params: { id } });
    else router.push({ pathname: '/logbook/track/[id]', params: { id } });
  };

  // Light route hues (lime, amber) need a darker edge on the light basemap to stay readable.
  const casing = scheme === 'light' ? { color: colors.text, opacity: 0.22 } : { color: colors.background, opacity: 0.8 };

  return (
    <View style={styles.fill}>
      <TabBarAnchor />
      <View style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} attribution attributionPosition={{ bottom: CAPTION + CAPTION_GAP, right: spacing.lg }} compass={false} onRegionDidChange={({ nativeEvent }) => onRegion(nativeEvent)}>
          <Camera initialViewState={frame} maxZoom={maxZoom} />
          <AirportPlanLayers plans={plans} />
          <GeoJSONSource id="flights" data={data.lines} tolerance={0.05} onPress={(e) => open(e.nativeEvent.features[0]?.properties)}>
            <Layer
              id="flights-casing"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': casing.color,
                'line-width': ['interpolate', ['linear'], ['zoom'], 1, 4, 6, 6],
                'line-opacity': casing.opacity,
              }}
            />
            <Layer
              id="flights-line"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{
                'line-color': ['get', 'color'],
                'line-width': ['interpolate', ['linear'], ['zoom'], 1, 2.5, 6, 4],
              }}
            />
          </GeoJSONSource>
          <GeoJSONSource id="airports" data={data.dots}>
            <Layer
              id="airports-dot"
              type="circle"
              paint={{ 'circle-radius': 4, 'circle-color': colors.surface, 'circle-stroke-color': colors.text, 'circle-stroke-width': 1.75 }}
            />
            <Layer
              id="airports-label"
              type="symbol"
              // Codes never pile up: when two collide, one tries another side of its dot, then hides.
              layout={{
                'text-field': ['get', 'code'],
                'text-font': ['noto-sans-medium'],
                'text-size': 12,
                'text-variable-anchor': ['top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'],
                'text-radial-offset': 0.7,
                'text-justify': 'auto',
                'text-padding': 3,
              }}
              paint={{ 'text-color': colors.text, 'text-halo-color': colors.background, 'text-halo-width': 1.5 }}
            />
          </GeoJSONSource>
        </Map>
      </View>
      <MapSurface style={[styles.caption, { bottom: captionBottom }]}>
        <AppText variant="headline" accessibilityRole="header">
          {`${t('logbook.flights', { count: data.tracks.length })} · ${t('logbook.airportsCount', { count: data.airports.length })}`}
        </AppText>
        <AppText variant="caption" muted>
          {t('logbookMap.tapHintAll')}
        </AppText>
      </MapSurface>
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
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
});
