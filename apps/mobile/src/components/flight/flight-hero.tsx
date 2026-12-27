import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import type { FlightStatusReport } from '@planar/shared';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { formatFlightDate } from '@/components/format';
import { AppText } from '@/components/ui';
import type { FlightRow } from '@/db/flights';
import { endpointsGeoJSON, pathBounds, routeGeoJSON } from '@/map/route';
import { useBasemap } from '@/map/use-basemap';
import { routeOf } from '@/packs/manager';
import { routeColor, statusColor } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AirlineLogo } from '@/components/flights/airline-logo';
import { useDisplayFlightNumber } from '@/components/flights/use-display-flight-number';
import { Glyph } from './glyph';
import { phaseOf, statusSummary, withAlpha } from './look';

/** The overview map shows the world and the bundled basemap only, never the flight's packs. */
const PACKS = { world: null, corridor: null } as const;
const MAP_PADDING = { top: 36, right: 40, bottom: 36, left: 40 };

/** Still overview of the route: the great-circle arc in the route's colour between both airports. */
function RouteMap({ flight }: { flight: FlightRow }) {
  const { colors, scheme } = useTheme();
  const { style } = useBasemap(PACKS);
  const path = useMemo(() => routeOf(flight), [flight]);
  const bounds = useMemo(() => pathBounds(path), [path]);
  const line = useMemo(() => routeGeoJSON(path), [path]);
  const ends = useMemo(
    () =>
      endpointsGeoJSON([
        { lat: flight.dep_lat, lon: flight.dep_lon, code: flight.dep_code },
        { lat: flight.arr_lat, lon: flight.arr_lon, code: flight.arr_code },
      ]),
    [flight],
  );
  const accent = routeColor(flight.dep_code, flight.arr_code);
  // Light route hues (lime, amber) need a darker edge on the light basemap to stay readable.
  const casing = scheme === 'light' ? { color: colors.text, opacity: 0.22 } : { color: colors.background, opacity: 0.85 };

  return (
    <View
      style={[styles.map, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {style ? (
        <Map
          style={StyleSheet.absoluteFill}
          mapStyle={style}
          logo={false}
          attribution
          compass={false}
          dragPan={false}
          touchZoom={false}
          touchRotate={false}
          touchPitch={false}
          doubleTapZoom={false}
          doubleTapHoldZoom={false}
        >
          <Camera initialViewState={{ bounds, padding: MAP_PADDING }} maxZoom={8} />
          <GeoJSONSource id="route" data={line}>
            <Layer
              id="route-casing"
              type="line"
              layout={{ 'line-cap': 'round', 'line-join': 'round' }}
              paint={{ 'line-color': casing.color, 'line-opacity': casing.opacity, 'line-width': 5.5 }}
            />
            <Layer id="route-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': accent, 'line-width': 3 }} />
          </GeoJSONSource>
          <GeoJSONSource id="ends" data={ends}>
            <Layer
              id="ends-dot"
              type="circle"
              paint={{ 'circle-radius': 5, 'circle-color': accent, 'circle-stroke-color': colors.surface, 'circle-stroke-width': 2 }}
            />
            <Layer
              id="ends-label"
              type="symbol"
              layout={{
                'text-field': ['get', 'code'],
                'text-font': ['noto-sans-medium'],
                'text-size': 13,
                'text-letter-spacing': 0.04,
                // Short hops put both airports close together: each label tries another side before overlapping.
                'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
                'text-radial-offset': 0.8,
                'text-justify': 'auto',
                'text-padding': 2,
              }}
              paint={{ 'text-color': colors.text, 'text-halo-color': colors.background, 'text-halo-width': 1.5 }}
            />
          </GeoJSONSource>
        </Map>
      ) : null}
    </View>
  );
}

/** Top of the flight sheet: the route map, then the airport codes and cities, number, date and status. */
export function FlightHero({ flight, report }: { flight: FlightRow; report: FlightStatusReport | null | undefined }) {
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const accent = routeColor(flight.dep_code, flight.arr_code);
  const phase = phaseOf(report, flight.departure_date);
  const number = useDisplayFlightNumber(flight);
  const date = formatFlightDate(flight.departure_date, i18n.language);
  const status = report ? statusSummary(report, t) : null;
  const tone = status ? statusColor[scheme][status.tone] : null;

  return (
    <View style={styles.hero}>
      <RouteMap flight={flight} />

      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={`${t('flightSheet.routeLabel', { from: flight.dep_name, to: flight.arr_name })}. ${t(`flightSheet.phase.${phase}`)}`}
        style={styles.route}
      >
        <View style={styles.codes}>
          <AppText variant="display" style={styles.code} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {flight.dep_code}
          </AppText>
          <View style={styles.track}>
            <View style={[styles.rule, { backgroundColor: withAlpha(accent, 0.45) }]} />
            <Glyph ios="airplane" fallback="✈" size={18} color={accent} />
            <View style={[styles.rule, { backgroundColor: withAlpha(accent, 0.45) }]} />
          </View>
          <AppText variant="display" style={[styles.code, styles.end]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {flight.arr_code}
          </AppText>
        </View>
        <View style={styles.cities}>
          <AppText variant="callout" muted style={styles.flex} numberOfLines={2}>
            {flight.dep_name}
          </AppText>
          <AppText variant="callout" muted style={[styles.flex, styles.end]} numberOfLines={2}>
            {flight.arr_name}
          </AppText>
        </View>
      </View>

      <View style={styles.meta}>
        <View style={styles.metaPrimary}>
          {number ? (
            <View style={styles.flightNumber}>
              <AirlineLogo code={flight.carrier} size={20} />
              <AppText variant="callout" style={{ color: colors.textMuted }} accessibilityLabel={t('flightSheet.flightLabel', { number })}>
                {number}
              </AppText>
            </View>
          ) : null}
          <AppText variant="callout" style={[styles.flex, { color: colors.textMuted }]}>{date}</AppText>
        </View>
        {status && tone ? (
          <View style={[styles.status, { backgroundColor: withAlpha(tone, 0.14) }]} accessible accessibilityLabel={status.label} accessibilityLiveRegion="polite">
            <AppText variant="caption" style={[styles.statusText, { color: tone }]}>
              {status.label}
            </AppText>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { gap: spacing.md },
  map: { height: 190, borderRadius: radius.md, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderCurve: 'continuous' },
  route: { gap: 2, paddingHorizontal: spacing.xs },
  codes: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  code: { fontVariant: ['tabular-nums'], letterSpacing: 0.5, maxWidth: '40%' },
  track: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minWidth: 40 },
  rule: { flex: 1, height: 2, borderRadius: 1 },
  cities: { flexDirection: 'row', gap: spacing.lg },
  end: { textAlign: 'right' },
  flex: { flex: 1 },
  meta: { gap: spacing.xs, paddingHorizontal: spacing.xs },
  metaPrimary: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  flightNumber: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  status: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: spacing.sm + 2, paddingVertical: 3 },
  statusText: { fontWeight: '600' },
});
