import { distanceM, type FlightStatusReport } from '@planar/shared';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatFlightDate, formatKm } from '@/components/format';
import { flightView } from '@/components/flight/view';
import { FriendAvatar } from '@/components/friends/avatar';
import { AppText } from '@/components/ui';
import { shortCity } from '@/db/cities';
import type { FlightRow } from '@/db/flights';
import { useLiveAircraft } from '@/providers/live-aircraft';
import { routeColor, statusColor } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AirlineLogo } from './airline-logo';
import { flightState, withAlpha } from './flight-meta';
import { RouteTrack } from './route-track';
import { useDisplayFlightNumber } from './use-display-flight-number';

const tabular = { fontVariant: ['tabular-nums' as const] };

/**
 * An upcoming flight: number and countdown, the two airports with their cities and local times,
 * then the date and one status. The route colour matches the arc drawn on the map above.
 */
export function FlightCard({
  flight,
  report,
  cities,
  now,
  friend,
  onDelete,
}: {
  flight: FlightRow;
  report: FlightStatusReport | null | undefined;
  cities: Record<string, string>;
  now: Date;
  /** Whose flight this is, when the list mixes several friends: named on the card. */
  friend?: { id: string; name: string };
  /** Offered to screen readers, which cannot swipe the card. */
  onDelete?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const accent = routeColor(flight.dep_code, flight.arr_code);
  const number = useDisplayFlightNumber(flight);
  const live = useLiveAircraft(flight.id);
  const view = flightView(flight, report, live?.position ?? null, now.getTime());
  const { status, countdown } = flightState(flight, report, now, t, view.moment, view.position?.leg);
  const tone = status ? statusColor[scheme][status.tone] : null;
  const cancelled = status?.tone === 'cancelled';
  const date = formatFlightDate(flight.departure_date, i18n.language);
  const km = formatKm(distanceM({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon }), i18n.language);
  const depCity = cities[flight.dep_ident] ? shortCity(cities[flight.dep_ident]!) : flight.dep_name;
  const arrCity = cities[flight.arr_ident] ? shortCity(cities[flight.arr_ident]!) : flight.arr_name;
  const depTime = report?.departure.estimatedLocal ?? report?.departure.scheduledLocal ?? null;
  const arrTime = report?.arrival.estimatedLocal ?? report?.arrival.scheduledLocal ?? null;
  // Estimated times take the status colour when they differ from the timetable.
  const depMoved = !!report?.departure.estimatedLocal && report.departure.estimatedLocal !== report.departure.scheduledLocal;
  const arrMoved = !!report?.arrival.estimatedLocal && report.arrival.estimatedLocal !== report.arrival.scheduledLocal;
  const movedColor = tone && status && status.tone !== 'air' ? tone : colors.text;

  const label = [
    friend?.name,
    t('flights.routeLabel', { from: `${depCity} ${flight.dep_code}`, to: `${arrCity} ${flight.arr_code}` }),
    number,
    date,
    countdown,
    depTime ? t('flights.timesLabel', { times: arrTime ? `${depTime} – ${arrTime}` : depTime }) : null,
    status?.label,
    km,
  ]
    .filter(Boolean)
    .join(', ');

  const card = (pressed: boolean) => (
    <View style={[styles.card, { backgroundColor: pressed ? colors.surfaceMuted : colors.surface, borderColor: colors.border }]}>
      <View style={styles.header}>
        {friend ? <FriendAvatar id={friend.id} name={friend.name} size={28} /> : <AirlineLogo code={number ? flight.carrier : null} />}
        <AppText variant="headline" numberOfLines={1} style={styles.flex}>
          {friend?.name ?? number ?? t('flights.noNumber')}
        </AppText>
        {countdown ? (
          <AppText variant="callout" numberOfLines={1} style={[styles.countdown, tabular, { color: colors.textMuted }]}>
            {countdown}
          </AppText>
        ) : null}
      </View>

      <View style={styles.route}>
        <Endpoint code={flight.dep_code} city={depCity} time={depTime} timeColor={depMoved ? movedColor : colors.text} muted={cancelled} />
        <View style={styles.path}>
          <RouteTrack progress={view.progress} color={accent} size={15} />
        </View>
        <Endpoint code={flight.arr_code} city={arrCity} time={arrTime} timeColor={arrMoved ? movedColor : colors.text} muted={cancelled} end />
      </View>

      <View style={[styles.footer, { borderTopColor: colors.border }]}>
        <AppText variant="callout" muted numberOfLines={1} style={[styles.flex, tabular]}>
          {friend && number ? `${number} · ${date}` : `${date} · ${km}`}
        </AppText>
        {status && tone ? (
          <View style={[styles.status, { backgroundColor: withAlpha(tone, scheme === 'dark' ? 0.2 : 0.12) }]}>
            <AppText variant="caption" numberOfLines={1} style={[styles.statusText, { color: tone }]}>
              {status.label}
            </AppText>
          </View>
        ) : null}
      </View>
    </View>
  );
  return (
    <Link href={{ pathname: flight.source === 'friend' ? '/friends/flight/[id]' : '/flight/[id]', params: { id: flight.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={t('flights.openHint')}
        accessibilityActions={onDelete ? [{ name: 'delete', label: t('flights.delete') }] : undefined}
        onAccessibilityAction={onDelete ? ({ nativeEvent }) => nativeEvent.actionName === 'delete' && onDelete() : undefined}
      >
        {({ pressed }) => card(pressed)}
      </Pressable>
    </Link>
  );
}

function Endpoint({
  code,
  city,
  time,
  timeColor,
  muted,
  end,
}: {
  code: string;
  city: string;
  time: string | null;
  timeColor: string;
  muted: boolean;
  end?: boolean;
}) {
  const align = end ? styles.end : null;
  return (
    <View style={[styles.endpoint, end && styles.endpointEnd]}>
      <AppText numberOfLines={1} adjustsFontSizeToFit muted={muted} style={[styles.code, align]}>
        {code}
      </AppText>
      <AppText variant="caption" muted numberOfLines={1} style={align}>
        {city}
      </AppText>
      {time ? (
        <AppText variant="callout" numberOfLines={1} style={[styles.time, tabular, align, { color: timeColor }]}>
          {time}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  countdown: { fontWeight: '600', maxWidth: '55%' },
  route: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.lg,
  },
  endpoint: { flex: 1, minWidth: 0, gap: 1 },
  endpointEnd: { alignItems: 'flex-end' },
  end: { textAlign: 'right' },
  code: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: 0.3 },
  time: { marginTop: spacing.xs, fontWeight: '600' },
  path: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
    width: 104,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  status: {
    maxWidth: '55%',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
  },
  statusText: { fontWeight: '600' },
});
