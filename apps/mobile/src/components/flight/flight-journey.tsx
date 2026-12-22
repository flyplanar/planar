import { distanceM, estimateBlockMinutes, formatDuration, type FlightStatusReport } from '@planar/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { AirlineLogo } from '@/components/flights/airline-logo';
import { flightState } from '@/components/flights/flight-meta';
import { useDisplayFlightNumber } from '@/components/flights/use-display-flight-number';
import { formatFlightDate, formatKm } from '@/components/format';
import { AppText } from '@/components/ui';
import { shortCity } from '@/db/cities';
import type { FlightRow } from '@/db/flights';
import { routeColor, statusColor } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';
import { withAlpha } from './look';

/** Top bar of the flight sheet, kept in place while it scrolls: airline, number, date and close. */
export function FlightSheetBar({ flight, onClose }: { flight: FlightRow; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const number = useDisplayFlightNumber(flight);
  const date = formatFlightDate(flight.departure_date, i18n.language);
  return (
    <View style={[styles.bar, { backgroundColor: colors.background }]}>
      {number ? <AirlineLogo code={flight.carrier} size={34} /> : null}
      <View style={styles.flex} accessible accessibilityLabel={[number ? t('flightSheet.flightLabel', { number }) : null, date].filter(Boolean).join(', ')}>
        <AppText variant="headline" numberOfLines={1}>
          {number ?? t('flights.noNumber')}
        </AppText>
        <AppText variant="callout" muted numberOfLines={1}>
          {date}
        </AppText>
      </View>
      <Pressable
        testID="flight-close"
        accessibilityRole="button"
        accessibilityLabel={t('flightSheet.close')}
        onPress={onClose}
        hitSlop={8}
        style={({ pressed }) => [styles.close, { backgroundColor: colors.surfaceMuted, opacity: pressed ? 0.6 : 1 }]}
      >
        <Glyph ios="xmark" fallback="✕" size={13} color={colors.textMuted} weight="bold" />
      </Pressable>
    </View>
  );
}

/** The journey at a glance: both cities, the route in its map colour, its length and what comes next. */
export function FlightJourney({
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
  const { status, countdown } = flightState(flight, report, now, t);
  const tone = status ? statusColor[scheme][status.tone] : null;
  const from = cities[flight.dep_ident] ? shortCity(cities[flight.dep_ident]!) : flight.dep_name;
  const to = cities[flight.arr_ident] ? shortCity(cities[flight.arr_ident]!) : flight.arr_name;
  const dist = distanceM({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon });
  const km = formatKm(dist, i18n.language);
  const duration = formatDuration(estimateBlockMinutes(dist));

  return (
    <View style={styles.journey}>
      <View
        style={styles.ends}
        accessible
        accessibilityRole="header"
        accessibilityLabel={[t('flightSheet.routeLabel', { from, to }), duration, km].join(', ')}
      >
        <View style={styles.end}>
          <AppText variant="display" style={styles.code} numberOfLines={1} adjustsFontSizeToFit>
            {flight.dep_code}
          </AppText>
          <AppText variant="callout" muted numberOfLines={1}>
            {from}
          </AppText>
        </View>
        <View style={styles.path}>
          <AppText variant="caption" muted numberOfLines={1} style={styles.tabular}>
            {duration}
          </AppText>
          <View style={styles.track}>
            <View style={[styles.dot, { borderColor: accent }]} />
            <View style={[styles.rule, { backgroundColor: accent }]} />
            <Glyph ios="airplane" fallback="✈" size={19} color={accent} />
            <View style={[styles.rule, { backgroundColor: accent }]} />
            <View style={[styles.dot, { borderColor: accent }]} />
          </View>
          <AppText variant="caption" muted numberOfLines={1} style={styles.tabular}>
            {km}
          </AppText>
        </View>
        <View style={[styles.end, styles.alignEnd]}>
          <AppText variant="display" style={styles.code} numberOfLines={1} adjustsFontSizeToFit>
            {flight.arr_code}
          </AppText>
          <AppText variant="callout" muted numberOfLines={1}>
            {to}
          </AppText>
        </View>
      </View>

      {countdown || status ? (
        <View style={styles.next}>
          {countdown ? (
            <View style={[styles.pill, { backgroundColor: withAlpha(accent, scheme === 'dark' ? 0.24 : 0.2) }]}>
              <Glyph ios="clock.fill" fallback="◷" size={13} color={colors.text} />
              <AppText variant="callout" style={[styles.pillText, styles.tabular]}>
                {t('flightSheet.takeoff', { when: countdown })}
              </AppText>
            </View>
          ) : null}
          {status && tone ? (
            <View style={[styles.pill, { backgroundColor: withAlpha(tone, scheme === 'dark' ? 0.2 : 0.12) }]} accessibilityLiveRegion="polite">
              <AppText variant="callout" style={[styles.pillText, { color: tone }]}>
                {status.label}
              </AppText>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  tabular: { fontVariant: ['tabular-nums'] },
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.sm },
  close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  journey: { gap: spacing.lg },
  ends: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  end: { flex: 1, minWidth: 0 },
  alignEnd: { alignItems: 'flex-end' },
  code: { fontSize: 38, lineHeight: 44, letterSpacing: 0.3 },
  path: { flex: 1.25, alignItems: 'center', gap: 2 },
  track: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'stretch' },
  rule: { flex: 1, height: 2.5, borderRadius: 2 },
  dot: { width: 9, height: 9, borderRadius: 5, borderWidth: 2.5 },
  next: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6 },
  pillText: { fontWeight: '600' },
});
