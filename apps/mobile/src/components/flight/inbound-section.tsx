import { Camera, GeoJSONSource, Images, Layer, Map } from '@maplibre/maplibre-react-native';
import {
  distanceM,
  formatDuration,
  greatCirclePath,
  inboundArrival,
  inboundImpact,
  initialBearingDeg,
  parseFlightNumber,
  type FlightStatusReport,
  type InboundFlight,
  type LatLon,
} from '@planar/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useDisplayFlightNumber } from '@/components/flights/use-display-flight-number';
import { SheetRow, SheetSection } from '@/components/kit/flight-sheet';
import { IncomingAircraftCard } from '@/components/incoming-aircraft-card';
import { clockAt } from '@/components/format';
import { getAirportByIata } from '@/db/airports';
import type { FlightRow } from '@/db/flights';
import { endpointsGeoJSON, pathBounds, routeGeoJSON } from '@/map/route';
import { useBasemap } from '@/map/use-basemap';
import { inboundMatters, loadInbound } from '@/providers/inbound';
import { routeColor, statusColor } from '@/theme/brand';
import { useTheme } from '@/theme/use-theme';
import { statusSummary, timeTone } from './look';

const MAP_IMAGES = { aircraft: { source: require('@/assets/map/aircraft.png'), sdf: true } };
const PACKS = { world: null, corridor: null } as const;
/** An older position is not drawn as where the aircraft is. */
const POSITION_FRESH_MS = 20 * 60_000;

/** The aircraft on its way here, over the route of its previous flight. */
function InboundMap({ from, to, here }: { from: LatLon & { code: string }; to: LatLon & { code: string }; here: (LatLon & { heading: number }) | null }) {
  const { colors } = useTheme();
  const { style } = useBasemap(PACKS);
  const route = useMemo(() => greatCirclePath(from, to, 96), [from, to]);
  const bounds = useMemo(() => pathBounds(route), [route]);
  const line = useMemo(() => routeGeoJSON(route), [route]);
  const ends = useMemo(() => endpointsGeoJSON([from, { ...to, lon: route.at(-1)!.lon }]), [from, to, route]);
  const plane = useMemo((): GeoJSON.Feature<GeoJSON.Point> | null => {
    if (!here) return null;
    // The route may run past ±180°: the aircraft is drawn on the same side.
    const middle = route[Math.floor(route.length / 2)]!.lon;
    const lon = here.lon + 360 * Math.round((middle - here.lon) / 360);
    return { type: 'Feature', properties: { heading: here.heading }, geometry: { type: 'Point', coordinates: [lon, here.lat] } };
  }, [here, route]);
  const accent = routeColor(from.code, to.code);

  return (
    <View style={[styles.map, { backgroundColor: colors.surfaceMuted }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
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
          <Camera initialViewState={{ bounds, padding: { top: 34, right: 44, bottom: 34, left: 44 } }} maxZoom={8} />
          <Images images={MAP_IMAGES} />
          <GeoJSONSource id="inbound-route" data={line}>
            <Layer id="inbound-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={{ 'line-color': accent, 'line-width': 3, 'line-opacity': here ? 0.55 : 1 }} />
          </GeoJSONSource>
          <GeoJSONSource id="inbound-ends" data={ends}>
            <Layer id="inbound-dots" type="circle" paint={{ 'circle-radius': 4.5, 'circle-color': accent, 'circle-stroke-color': colors.surface, 'circle-stroke-width': 2 }} />
            <Layer
              id="inbound-codes"
              type="symbol"
              layout={{
                'text-field': ['get', 'code'],
                'text-font': ['noto-sans-medium'],
                'text-size': 13,
                'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
                'text-radial-offset': 0.8,
                'text-justify': 'auto',
              }}
              paint={{ 'text-color': colors.text, 'text-halo-color': colors.background, 'text-halo-width': 1.5 }}
            />
          </GeoJSONSource>
          {plane ? (
            <GeoJSONSource id="inbound-aircraft" data={plane}>
              <Layer
                id="inbound-aircraft-icon"
                type="symbol"
                layout={{ 'icon-image': 'aircraft', 'icon-size': 0.5, 'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }}
                paint={{ 'icon-color': colors.text, 'icon-halo-color': colors.background, 'icon-halo-width': 2 }}
              />
            </GeoJSONSource>
          ) : null}
        </Map>
      ) : null}
    </View>
  );
}

const placeOf = (lat: number, lon: number, code: string) => ({ lat, lon, code });

/** The flight this aircraft makes just before: where it is, when it lands, and whether that delays the user's. */
export function InboundSection({ flight, report }: { flight: FlightRow; report: FlightStatusReport | null | undefined }) {
  const { t, i18n } = useTranslation();
  const { scheme } = useTheme();
  const [now, setNow] = useState<number | null>(null);
  /** Undefined until the first answer, null when nobody knows the previous flight. */
  const [inbound, setInbound] = useState<InboundFlight | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState<(LatLon & { code: string }) | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!inboundMatters(report, Date.now())) return;
      let active = true;
      const load = () => {
        setNow(Date.now());
        if (!inboundMatters(report, Date.now())) return;
        setBusy(true);
        void loadInbound(flight, report)
          .then((found) => active && setInbound(found))
          // An earlier answer stays: it carries its own time.
          .catch(() => active && setInbound((known) => known ?? null))
          .finally(() => active && setBusy(false));
      };
      load();
      const timer = setInterval(load, 60_000);
      return () => {
        active = false;
        clearInterval(timer);
      };
    }, [flight, report]),
  );

  const from = inbound?.report.departure.iata ?? null;
  useEffect(() => {
    if (!from) return;
    let active = true;
    void getAirportByIata(from)
      .then((airport) => active && setOrigin(airport ? placeOf(airport.lat, airport.lon, from) : null))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [from]);

  const home = useMemo(() => placeOf(flight.dep_lat, flight.dep_lon, flight.dep_code), [flight]);
  const position = inbound?.position && now !== null && now - inbound.position.t < POSITION_FRESH_MS ? inbound.position : null;
  const here = useMemo(
    () => (position ? { lat: position.lat, lon: position.lon, heading: position.trackDeg ?? initialBearingDeg(position, home) } : null),
    [home, position],
  );
  const parsed = useMemo(() => {
    const number = inbound?.report.number;
    return number ? parseFlightNumber(number) : null;
  }, [inbound]);
  const number = useDisplayFlightNumber(parsed);

  if (now === null || !inboundMatters(report, now)) return null;
  // The provider only knows the aircraft: where it is still says something.
  if (inbound === null) return <IncomingAircraftCard flight={flight} report={report} />;
  if (!inbound) {
    return (
      <SheetSection title={t('inbound.title')}>
        <SheetRow icon={{ ios: 'airplane.arrival', fallback: '✈' }} label={t('inbound.loading')} busy={busy} />
      </SheetSection>
    );
  }

  const previous = inbound.report;
  const impact = inboundImpact(previous, report);
  const arrival = inboundArrival(previous);
  const landed = previous.status === 'landed' || previous.status === 'arrived';
  const status = statusSummary(previous, t);
  const tones = statusColor[scheme];
  const landing = arrival === null ? null : clockAt(arrival, home, i18n.language);
  const lateBy = impact && impact.lateMin >= 5 ? t('inbound.lateBy', { delay: formatDuration(impact.lateMin) }) : null;
  const possible = impact?.earliestDeparture ? t('inbound.possible', { time: clockAt(impact.earliestDeparture, home, i18n.language) }) : null;
  const why = !impact
    ? null
    : impact.kind === 'fine'
      ? {
          icon: 'checkmark.circle.fill' as const,
          color: tones.onTime,
          label: t(landed ? 'inbound.here' : 'inbound.fine'),
          detail: impact.groundMin > 0 ? t('inbound.ground', { duration: formatDuration(impact.groundMin) }) : null,
        }
      : {
          icon: 'exclamationmark.triangle.fill' as const,
          color: impact.kind === 'late' ? tones.late : tones.slight,
          label: t(impact.kind === 'late' ? 'inbound.why' : 'inbound.risk'),
          detail: [landing ? t(landed ? 'inbound.landedAt' : 'inbound.landsAt', { time: landing }) : null, lateBy, possible].filter(Boolean).join(' '),
        };
  const flying = previous.status === 'departed' || previous.status === 'airborne';
  const whereNow = position
    ? [
        t('incoming.distance', { km: Math.round(distanceM(position, home) / 1000).toLocaleString(i18n.language) }),
        position.altitudeFt === null ? null : t('incoming.altitude', { feet: Math.round(position.altitudeFt).toLocaleString(i18n.language) }),
      ]
    : [];
  const planned = previous.arrival.scheduledLocal;
  const moved = planned && landing && planned !== landing;

  return (
    <SheetSection
      title={t('inbound.title')}
      accessory={busy ? <ActivityIndicator size="small" accessibilityLabel={t('inbound.loading')} /> : null}
      footer={previous.provider === 'aerodatabox' && position ? t('incoming.attribution') : undefined}
    >
      {why ? <SheetRow key="why" icon={{ ios: why.icon, fallback: '!', color: why.color }} label={why.label} subtitle={why.detail} /> : null}
      {origin && !landed ? <InboundMap key="map" from={origin} to={home} here={flying ? here : null} /> : null}
      <SheetRow
        key="flight"
        icon={{ ios: landed ? 'airplane.arrival' : 'airplane', fallback: '✈', color: tones[status.tone] }}
        label={[number, `${from ?? '—'} → ${flight.dep_code}`].filter(Boolean).join(' · ')}
        subtitle={[status.label, report.aircraft?.registration].filter(Boolean).join(' · ')}
      />
      {landing ? (
        <SheetRow
          key="arrival"
          icon={{ ios: 'clock', fallback: '◷', color: impact ? tones[timeTone(previous, impact.lateMin)] : undefined }}
          label={t(landed ? 'inbound.landed' : 'inbound.expected')}
          subtitle={moved ? t('flightSheet.wasTime', { time: planned }) : null}
          value={landing}
        />
      ) : null}
      {whereNow.length ? <SheetRow key="where" icon={{ ios: 'location', fallback: '⌖' }} label={whereNow.filter(Boolean).join(' · ')} /> : null}
    </SheetSection>
  );
}

const styles = StyleSheet.create({
  map: { height: 190, overflow: 'hidden' },
});
