import { distanceM } from '@planar/shared';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatFlightDate, formatKm } from '@/components/format';
import { AppText } from '@/components/ui';
import type { FlightRow } from '@/db/flights';
import { routeColor } from '@/theme/brand';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { flightNumber } from './flight-meta';
import { InsetGroup, ROW_ICON_WIDTH } from './inset-group';
import { Glyph } from './glyph';

/** One row of an inset grouped list: route, date and number, distance, disclosure chevron. */
export function PastFlightRow({ flight, last, testID }: { flight: FlightRow; last: boolean; testID?: string }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const accent = routeColor(flight.dep_code, flight.arr_code);
  const number = flightNumber(flight);
  const date = formatFlightDate(flight.departure_date, i18n.language);
  const km = formatKm(distanceM({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon }), i18n.language);
  const detail = [date, number].filter(Boolean).join(' · ');
  return (
    <Link href={{ pathname: '/flight/[id]', params: { id: flight.id } }} asChild>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={[t('flights.routeLabel', { from: flight.dep_code, to: flight.arr_code }), number, date, km].filter(Boolean).join(', ')}
        accessibilityHint={t('flights.openHint')}
      >
        {({ pressed }) => (
          <View style={[styles.row, { backgroundColor: pressed ? colors.surfaceMuted : colors.surface }]}>
            <View style={styles.icon}>
              <Glyph ios="airplane" fallback="✈" size={16} color={accent} />
            </View>
            <View style={[styles.main, !last && { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
              <View style={styles.flex}>
                <AppText variant="headline" numberOfLines={1}>
                  {flight.dep_code} → {flight.arr_code}
                </AppText>
                <AppText variant="callout" muted numberOfLines={1}>
                  {detail}
                </AppText>
              </View>
              <AppText variant="callout" muted numberOfLines={1} style={styles.km}>
                {km}
              </AppText>
              <Glyph ios="chevron.right" fallback="›" size={13} color={colors.textMuted} />
            </View>
          </View>
        )}
      </Pressable>
    </Link>
  );
}

/** Past flights as an inset grouped list, quieter than the upcoming cards. */
export function PastFlights({ flights }: { flights: readonly FlightRow[] }) {
  return (
    <InsetGroup>
      {flights.map((f, i) => (
        <PastFlightRow key={f.id} flight={f} last={i === flights.length - 1} />
      ))}
    </InsetGroup>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.lg, minHeight: 60 },
  icon: { width: ROW_ICON_WIDTH, alignItems: 'flex-start', justifyContent: 'center' },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    paddingRight: spacing.lg,
    alignSelf: 'stretch',
  },
  km: { fontVariant: ['tabular-nums'] },
});
