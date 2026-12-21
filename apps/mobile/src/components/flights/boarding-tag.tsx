import { distanceM, type FlightStatusReport } from '@planar/shared';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatFlightDate, formatKm } from '@/components/format';
import { AppText } from '@/components/ui';
import type { FlightRow } from '@/db/flights';
import { routeColor, statusColor } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { countdownLabel, daysUntil, flightNumber, inkOn, statusBadge, withAlpha } from './flight-meta';
import { Glyph } from './glyph';

const tabular = { fontVariant: ['tabular-nums' as const] };
const NOTCH = 22;

function Endpoint({ code, city, align }: { code: string; city: string; align: 'left' | 'right' }) {
  const textAlign = align;
  return (
    <View style={[styles.endpoint, { alignItems: align === 'left' ? 'flex-start' : 'flex-end' }]}>
      <AppText variant="display" style={[styles.code, { textAlign }]} numberOfLines={1} adjustsFontSizeToFit>
        {code}
      </AppText>
      <AppText variant="callout" muted numberOfLines={1} style={{ textAlign }}>
        {city}
      </AppText>
    </View>
  );
}

/** Dotted flight path with a little plane in the middle, in the route's colour. */
function RouteLine({ color }: { color: string }) {
  const dots = (side: string) => (
    <View style={styles.dots}>
      {Array.from({ length: 4 }, (_, i) => (
        <View
          key={`${side}${i}`}
          style={[
            styles.dot,
            {
              backgroundColor: color,
              opacity: side === 'l' ? 0.35 + i * 0.15 : 0.8 - i * 0.15,
            },
          ]}
        />
      ))}
    </View>
  );
  return (
    <View style={styles.routeLine}>
      {dots('l')}
      <View style={[styles.planeBubble, { backgroundColor: withAlpha(color, 0.18) }]}>
        <Glyph ios="airplane" fallback="✈" size={16} color={color} />
      </View>
      {dots('r')}
    </View>
  );
}

/**
 * An upcoming flight as a colourful luggage tag: route-coloured band with the flight number
 * and a countdown, big airport codes, then a perforated stub with the date and status.
 */
export function BoardingTag({
  flight,
  report,
  cities,
  now,
}: {
  flight: FlightRow;
  report: FlightStatusReport | null | undefined;
  cities: Record<string, string>;
  now: Date;
}) {
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const accent = routeColor(flight.dep_code, flight.arr_code);
  const ink = inkOn(accent);
  const number = flightNumber(flight);
  const countdown = countdownLabel(flight, report, now, t);
  const soon = daysUntil(flight.departure_date, now) <= 1;
  const badge = statusBadge(report, t);
  const badgeColor = badge ? statusColor[scheme][badge.tone] : null;
  const date = formatFlightDate(flight.departure_date, i18n.language);
  const km = formatKm(distanceM({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon }), i18n.language);
  const depCity = cities[flight.dep_ident] ?? flight.dep_name;
  const arrCity = cities[flight.arr_ident] ?? flight.arr_name;
  const depTime = report?.departure.estimatedLocal ?? report?.departure.scheduledLocal ?? null;
  const arrTime = report?.arrival.estimatedLocal ?? report?.arrival.scheduledLocal ?? null;
  const times = depTime && arrTime ? `${depTime} → ${arrTime}` : depTime;

  const label = [
    t('flights.routeLabel', {
      from: `${depCity} ${flight.dep_code}`,
      to: `${arrCity} ${flight.arr_code}`,
    }),
    number,
    date,
    countdown,
    times ? t('flights.timesLabel', { times: times.replace('→', '–') }) : null,
    badge?.label,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Link href={{ pathname: '/flight/[id]', params: { id: flight.id } }} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={t('flights.openHint')}>
        {({ pressed }) => (
          <View
            style={[
              styles.shadow,
              {
                boxShadow: `0 6px 18px ${withAlpha(accent, scheme === 'dark' ? 0.18 : 0.28)}`,
              },
              pressed && styles.pressed,
            ]}
          >
            <View style={[styles.tag, { backgroundColor: colors.surface }]}>
              <View
                style={[
                  styles.band,
                  {
                    backgroundColor: accent,
                    backgroundImage: `linear-gradient(100deg, ${accent} 40%, ${withAlpha(accent, 0.55)})`,
                  },
                ]}
              >
                <View style={styles.bandTitle}>
                  <Glyph ios="airplane.departure" fallback="✈" size={16} color={ink} />
                  <AppText variant="headline" numberOfLines={1} style={[styles.flex, { color: ink }]}>
                    {number ?? t('flights.noNumber')}
                  </AppText>
                </View>
                <View
                  style={[
                    styles.countdown,
                    {
                      backgroundColor: soon ? colors.text : withAlpha('#FFFFFF', 0.92),
                    },
                  ]}
                >
                  <AppText
                    variant="caption"
                    numberOfLines={1}
                    style={[styles.countdownText, tabular, { color: soon ? colors.background : '#0B1220' }]}
                  >
                    {countdown}
                  </AppText>
                </View>
              </View>

              <View style={styles.body}>
                <Endpoint code={flight.dep_code} city={depCity} align="left" />
                <RouteLine color={accent} />
                <Endpoint code={flight.arr_code} city={arrCity} align="right" />
              </View>

              <View style={styles.perforation}>
                <View style={[styles.notch, styles.notchLeft, { backgroundColor: colors.background }]} />
                <View style={styles.dashes}>
                  {Array.from({ length: 48 }, (_, i) => (
                    <View key={i} style={[styles.dash, { backgroundColor: colors.border }]} />
                  ))}
                </View>
                <View style={[styles.notch, styles.notchRight, { backgroundColor: colors.background }]} />
              </View>

              <View style={styles.stub}>
                <View style={styles.flex}>
                  <AppText variant="callout" numberOfLines={1}>
                    {date}
                  </AppText>
                  <AppText variant="caption" muted numberOfLines={1} style={tabular}>
                    {times ? `${times} · ${km}` : km}
                  </AppText>
                </View>
                {badge && badgeColor ? (
                  <View style={[styles.status, { backgroundColor: withAlpha(badgeColor, 0.16) }]}>
                    <View style={[styles.statusDot, { backgroundColor: badgeColor }]} />
                    <AppText variant="caption" numberOfLines={1} style={{ color: badgeColor }}>
                      {badge.label}
                    </AppText>
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        )}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
  shadow: { borderRadius: radius.lg },
  tag: { borderRadius: radius.lg, overflow: 'hidden' },
  band: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: 44,
  },
  bandTitle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  countdown: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 1,
    flexShrink: 0,
    maxWidth: '60%',
  },
  countdownText: { fontWeight: '700' },
  body: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  endpoint: { flex: 1, minWidth: 0 },
  code: { fontWeight: '800', letterSpacing: 0.5 },
  routeLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 1,
    minWidth: 64,
  },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 4, height: 4, borderRadius: 2 },
  planeBubble: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  perforation: { height: NOTCH, justifyContent: 'center' },
  notch: {
    position: 'absolute',
    width: NOTCH,
    height: NOTCH,
    borderRadius: NOTCH / 2,
    top: 0,
  },
  notchLeft: { left: -NOTCH / 2 },
  notchRight: { right: -NOTCH / 2 },
  // Drawn as small bars: one-sided dashed borders are not reliable on iOS.
  dashes: {
    flexDirection: 'row',
    gap: 5,
    overflow: 'hidden',
    marginHorizontal: NOTCH / 2 + spacing.sm,
  },
  dash: { width: 6, height: 2, borderRadius: 1 },
  stub: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.lg,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 1,
    flexShrink: 1,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
});
