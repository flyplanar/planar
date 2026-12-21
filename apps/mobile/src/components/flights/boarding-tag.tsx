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
import { countdownLabel, flightNumber, statusBadge } from './flight-meta';
import { Glyph } from './glyph';

const tabular = { fontVariant: ['tabular-nums' as const] };

/** A compact route card with a persistent colour cue shared with the route map. */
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
  const number = flightNumber(flight);
  const countdown = countdownLabel(flight, report, now, t);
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
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.content}>
              <View style={styles.topRow}>
                <View style={styles.flightNumber}>
                  <Glyph ios="airplane.departure" fallback="✈" size={16} color={accent} />
                  <AppText variant="headline" numberOfLines={1} style={[styles.flex, { color: colors.text }]}>
                    {number ?? t('flights.noNumber')}
                  </AppText>
                </View>
                <View style={[styles.countdown, { backgroundColor: colors.surfaceMuted }]}>
                  <AppText variant="caption" numberOfLines={1} style={[styles.countdownText, tabular, { color: colors.textMuted }]}>
                    {countdown}
                  </AppText>
                </View>
              </View>

              <View style={styles.route}>
                <View style={styles.routeCopy}>
                  <View style={styles.routeCodes}>
                    <AppText variant="title" numberOfLines={1} adjustsFontSizeToFit style={[styles.code, styles.routeCode]}>
                      {flight.dep_code}
                    </AppText>
                    <Glyph ios="airplane" fallback="✈" size={17} color={accent} />
                    <AppText variant="title" numberOfLines={1} adjustsFontSizeToFit style={[styles.code, styles.routeCode, styles.routeCodeRight]}>
                      {flight.arr_code}
                    </AppText>
                  </View>
                  <View style={styles.routeCities}>
                    <AppText variant="caption" muted numberOfLines={1} style={styles.routeCity}>
                      {depCity}
                    </AppText>
                    <AppText variant="caption" muted numberOfLines={1} style={[styles.routeCity, styles.routeCityRight]}>
                      {arrCity}
                    </AppText>
                  </View>
                </View>
              </View>

              <View style={[styles.footer, { borderTopColor: colors.border }]}>
                <View style={styles.footerText}>
                  <AppText variant="callout" numberOfLines={1}>
                    {date}
                  </AppText>
                  <AppText variant="caption" muted numberOfLines={1} style={tabular}>
                    {times ? `${times} · ${km}` : km}
                  </AppText>
                </View>
                {badge && badgeColor ? (
                  <View style={styles.status}>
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
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  content: { flex: 1, minWidth: 0 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
  },
  flightNumber: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  countdown: { maxWidth: '54%', borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 1 },
  countdownText: { fontWeight: '700' },
  route: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md },
  routeCopy: { gap: 2 },
  routeCodes: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  routeCode: { flex: 1, minWidth: 0 },
  routeCodeRight: { textAlign: 'right' },
  routeCities: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  routeCity: { flex: 1, minWidth: 0 },
  routeCityRight: { textAlign: 'right' },
  code: { fontWeight: '800', letterSpacing: 0.4 },
  footer: {
    minHeight: 56,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  footerText: { flex: 1, minWidth: 0, gap: 2 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '52%' },
  statusDot: { width: 7, height: 7, borderRadius: radius.pill },
});
