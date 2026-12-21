import { distanceM } from '@planar/shared';
import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatFlightDate, formatKm } from '@/components/format';
import { AppText } from '@/components/ui';
import type { FlightRow } from '@/db/flights';
import { routeColor } from '@/theme/brand';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { flightNumber, withAlpha } from './flight-meta';
import { Glyph } from './glyph';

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
        accessibilityLabel={[
          t('flights.routeLabel', {
            from: flight.dep_code,
            to: flight.arr_code,
          }),
          number,
          date,
          km,
        ]
          .filter(Boolean)
          .join(', ')}
      >
        {({ pressed }) => (
          <View style={[styles.row, { backgroundColor: colors.surface }, pressed && { backgroundColor: colors.surfaceMuted }]}>
            <View style={[styles.swatch, { backgroundColor: withAlpha(accent, 0.2) }]}>
              <View style={[styles.swatchDot, { backgroundColor: accent }]} />
            </View>
            <View
              style={[
                styles.main,
                !last && {
                  borderBottomColor: colors.border,
                  borderBottomWidth: StyleSheet.hairlineWidth,
                },
              ]}
            >
              <View style={styles.flex}>
                <AppText variant="headline" numberOfLines={1}>
                  {flight.dep_code} → {flight.arr_code}
                </AppText>
                <AppText variant="caption" muted numberOfLines={1}>
                  {detail}
                </AppText>
              </View>
              <AppText variant="caption" muted style={styles.km}>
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

/** Past flights, compact and quieter than the tags above. */
export function PastFlights({ flights }: { flights: readonly FlightRow[] }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {flights.map((f, i) => (
        <PastFlightRow key={f.id} flight={f} last={i === flights.length - 1} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  group: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: spacing.lg,
    minHeight: 56,
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchDot: { width: 10, height: 10, borderRadius: 5 },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingRight: spacing.lg,
    alignSelf: 'stretch',
  },
  km: { fontVariant: ['tabular-nums'] },
});
