import { Camera, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { ADSB_CORRELATION_MAX_AGE_SECONDS, correlateGpsAdsbPosition, type IncomingAircraft } from '@planar/shared';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui';
import { formatKm } from '@/components/format';
import type { FlightRow } from '@/db/flights';
import { pathBounds, routeGeoJSON } from '@/map/route';
import { useBasemap } from '@/map/use-basemap';
import { routeOf } from '@/packs/manager';
import { useCurrentAircraft } from '@/providers/current-aircraft';
import { useTracking } from '@/tracking/store';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';
import { useDisplayFlightNumber } from './use-display-flight-number';

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const PACKS = { world: null, corridor: null } as const;

function point(longitude: number, latitude: number): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [longitude, latitude] } }],
  };
}

function ageLabel(
  seconds: number | null,
  labels: { unknown: string; justSeen: string; minutesAgo: (count: number) => string; hoursAgo: (count: number) => string },
): string {
  if (seconds === null) return labels.unknown;
  if (seconds < 60) return labels.justSeen;
  if (seconds < 3600) return labels.minutesAgo(Math.floor(seconds / 60));
  return labels.hoursAgo(Math.floor(seconds / 3600));
}

function PositionMap({
  flight,
  gps,
  gpsStale,
  aircraft,
}: {
  flight: FlightRow;
  gps: { lat: number; lon: number } | null;
  gpsStale: boolean;
  aircraft: IncomingAircraft | null;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const { style, error } = useBasemap(PACKS);
  const route = useMemo(() => routeOf(flight), [flight]);
  const bounds = useMemo(() => pathBounds(route), [route]);
  const line = useMemo(() => routeGeoJSON(route), [route]);
  const gpsData = useMemo(() => (gps ? point(gps.lon, gps.lat) : EMPTY), [gps]);
  const adsbData = useMemo(() => (aircraft ? point(aircraft.longitude, aircraft.latitude) : EMPTY), [aircraft]);

  return (
    <View style={[styles.map, { backgroundColor: colors.surfaceMuted }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {style ? (
        <Map style={StyleSheet.absoluteFill} mapStyle={style} logo={false} attribution={false} compass={false} dragPan={false} touchZoom={false} touchRotate={false} touchPitch={false} doubleTapZoom={false} doubleTapHoldZoom={false}>
          <Camera initialViewState={{ bounds, padding: { top: 16, right: 20, bottom: 16, left: 20 } }} maxZoom={5} />
          <GeoJSONSource id="current-flight-route" data={line}>
            <Layer id="current-flight-route-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': colors.textMuted, 'line-width': 2, 'line-opacity': 0.62, 'line-dasharray': [2, 1.5] }} />
          </GeoJSONSource>
          <GeoJSONSource id="current-flight-adsb" data={adsbData}>
            <Layer id="current-flight-adsb-dot" type="circle" paint={{ 'circle-radius': 7, 'circle-color': colors.accent, 'circle-stroke-color': colors.surface, 'circle-stroke-width': 2.5 }} />
          </GeoJSONSource>
          <GeoJSONSource id="current-flight-gps" data={gpsData}>
            <Layer
              id="current-flight-gps-dot"
              type="circle"
              paint={{
                'circle-radius': 5,
                'circle-color': gpsStale ? colors.textMuted : colors.success,
                'circle-stroke-color': colors.surface,
                'circle-stroke-width': 2.5,
              }}
            />
          </GeoJSONSource>
        </Map>
      ) : (
        <View style={styles.mapLoading}>
          {error ? (
            <AppText variant="caption" muted>{t('logbookMap.mapUnavailable')}</AppText>
          ) : (
            <ActivityIndicator color={colors.accent} />
          )}
        </View>
      )}
    </View>
  );
}

/** Pinned summary of the real or simulated flight currently being tracked. */
export function CurrentFlightBanner({ flight, mode }: { flight: FlightRow; mode: 'gnss' | 'simulation' }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [now, setNow] = useState<number | null>(null);
  const gps = useTracking((s) => (s.status === 'tracking' && s.flightId === flight.id ? s.last : null));
  const aircraftState = useCurrentAircraft(flight, mode === 'gnss');
  const aircraft = mode === 'gnss' ? aircraftState.aircraft : null;
  useEffect(() => {
    const updateTime = () => setNow(Date.now());
    updateTime();
    const timer = setInterval(updateTime, 15_000);
    return () => clearInterval(timer);
  }, []);
  // The last phone fix always stays on the map (it is the offline position); only its
  // comparison with ADS-B needs both positions to be at most 90 seconds old.
  const gpsAgeSeconds = now !== null && gps ? Math.max(0, (now - gps.t) / 1000) : null;
  const gpsStale = gpsAgeSeconds !== null && gpsAgeSeconds > ADSB_CORRELATION_MAX_AGE_SECONDS;
  const correlation = now !== null && gps && aircraft ? correlateGpsAdsbPosition(gps, aircraft, now) : null;
  const adsbAgeSeconds = now !== null && aircraft
    ? Math.max(0, (aircraft.positionAgeSeconds ?? 0) + (now - aircraft.fetchedAt) / 1000)
    : null;
  const mapAircraft = aircraft && adsbAgeSeconds !== null && adsbAgeSeconds <= ADSB_CORRELATION_MAX_AGE_SECONDS ? aircraft : null;
  const flightNumber = useDisplayFlightNumber(flight);
  const route = `${flight.dep_code} → ${flight.arr_code}`;
  const ageLabels = {
    unknown: t('incoming.unknownAge'),
    justSeen: t('incoming.justSeen'),
    minutesAgo: (count: number) => t('incoming.minutesAgo', { count }),
    hoursAgo: (count: number) => t('incoming.hoursAgo', { count }),
  };
  const age = ageLabel(adsbAgeSeconds, ageLabels);
  const gpsLabel = mode === 'simulation'
    ? t('flights.simulatedPosition')
    : gpsStale
      ? t('flights.phoneGpsAge', { age: ageLabel(gpsAgeSeconds, ageLabels) })
      : t('flights.phoneGps');
  const gpsCoordinate = gps ? { lat: gps.lat, lon: gps.lon } : null;
  let detail = '';
  if (mode === 'simulation') detail = t('flights.currentSimulation');
  else if (!aircraftState.online) detail = t('flights.adsbOffline');
  else if (aircraftState.error) detail = t('flights.adsbError');
  else if (!aircraft) detail = t('flights.adsbNoPosition');
  else if (correlation?.fresh) detail = t('flights.gpsAdsbDistance', { distance: formatKm(correlation.separationM, i18n.language) });
  else detail = t('flights.adsbLastSeen', { age });

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.heading}>
        <Glyph ios="airplane.circle.fill" fallback="✈" size={24} color={colors.accent} />
        <View style={styles.headingText}>
          <AppText variant="headline" accessibilityRole="header">{t('flights.currentFlight')}</AppText>
          <AppText variant="caption" muted numberOfLines={1}>{[flightNumber, route].filter(Boolean).join(' · ')}</AppText>
        </View>
        <Pressable
          testID="open-current-flight"
          accessibilityRole="button"
          accessibilityLabel={t('flights.openCurrentFlight')}
          hitSlop={8}
          onPress={() => router.navigate('/inflight')}
          style={({ pressed }) => [styles.open, { backgroundColor: colors.surfaceMuted, opacity: pressed ? 0.65 : 1 }]}
        >
          <Glyph ios="arrow.up.right" fallback="↗" size={15} color={colors.accent} />
        </Pressable>
      </View>

      <PositionMap key={flight.id} flight={flight} gps={gpsCoordinate} gpsStale={gpsStale} aircraft={mapAircraft} />

      <View style={styles.footer}>
        <View style={styles.legend}>
          {gps ? <Legend color={gpsStale ? colors.textMuted : colors.success} label={gpsLabel} /> : null}
          {mapAircraft ? <Legend color={colors.accent} label={t('flights.adsbPosition', { age })} /> : null}
        </View>
        <AppText variant="caption" muted numberOfLines={2} style={styles.detail}>
          {detail}
        </AppText>
        {mapAircraft ? (
          <AppText variant="caption" muted>
            {t('incoming.attribution')}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <AppText variant="caption" muted numberOfLines={1}>{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 18, overflow: 'hidden' },
  heading: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  headingText: { flex: 1, minWidth: 0, gap: 2 },
  open: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  map: { height: 156, overflow: 'hidden' },
  mapLoading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  footer: { gap: spacing.xs, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dot: { width: 9, height: 9, borderRadius: 5 },
  detail: { minHeight: 16 },
});
