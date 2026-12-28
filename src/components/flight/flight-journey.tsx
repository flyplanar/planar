import { blockTime, formatDuration, type FlightStatusReport } from '@planar/shared';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { AirlineLogo } from '@/components/flights/airline-logo';
import { RouteTrack } from '@/components/flights/route-track';
import { useDisplayFlightNumber } from '@/components/flights/use-display-flight-number';
import { formatFlightDate, formatKm } from '@/components/format';
import { AppText } from '@/components/ui';
import { shortCity } from '@/db/cities';
import type { FlightRow } from '@/db/flights';
import { routeColor } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { Glyph } from './glyph';
import { PhaseBox } from './phase-box';
import { routeLengthM, type FlightView } from './view';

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

/** The journey at a glance: both cities, the aircraft moving along the route in its map colour, and the phase. */
export function FlightJourney({
  flight,
  report,
  view,
  cities,
  now,
}: {
  flight: FlightRow;
  report: FlightStatusReport | null | undefined;
  view: FlightView;
  cities: Record<string, string>;
  now: number;
}) {
  const { t, i18n } = useTranslation();
  const accent = routeColor(flight.dep_code, flight.arr_code);
  const from = cities[flight.dep_ident] ? shortCity(cities[flight.dep_ident]!) : flight.dep_name;
  const to = cities[flight.arr_ident] ? shortCity(cities[flight.arr_ident]!) : flight.arr_name;
  const dist = routeLengthM(flight);
  const length = `${formatDuration(blockTime(flight, report, dist).minutes)} · ${formatKm(dist, i18n.language)}`;

  return (
    <View style={styles.journey}>
      <View accessible accessibilityRole="header" accessibilityLabel={[t('flightSheet.routeLabel', { from, to }), length].join(', ')}>
        <View style={styles.codes}>
          <AppText variant="display" style={styles.code} numberOfLines={1}>
            {flight.dep_code}
          </AppText>
          <RouteTrack progress={view.progress} color={accent} size={21} />
          <AppText variant="display" style={styles.code} numberOfLines={1}>
            {flight.arr_code}
          </AppText>
        </View>
        <View style={styles.under}>
          <AppText variant="callout" muted numberOfLines={1} style={styles.city}>
            {from}
          </AppText>
          <AppText variant="caption" muted numberOfLines={1} style={styles.tabular}>
            {length}
          </AppText>
          <AppText variant="callout" muted numberOfLines={1} style={[styles.city, styles.right]}>
            {to}
          </AppText>
        </View>
      </View>
      {report === undefined ? null : <PhaseBox flight={flight} report={report} view={view} city={to} now={now} />}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  tabular: { fontVariant: ['tabular-nums'] },
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.sm },
  close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  journey: { gap: spacing.lg },
  codes: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  code: { fontSize: 38, lineHeight: 44, letterSpacing: 0.3 },
  under: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  city: { flex: 1, minWidth: 0 },
  right: { textAlign: 'right' },
});
