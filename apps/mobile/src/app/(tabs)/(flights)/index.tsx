import { distanceM, localDateString } from '@planar/shared';
import { Link, router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { formatFlightDate, formatKm } from '@/components/format';
import { AppText, Card, EmptyState, PrimaryButton } from '@/components/ui';
import { listFlights, type FlightRow } from '@/db/flights';
import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { useTabBarClearance } from '@/components/tab-clearance';

function FlightCard({ flight }: { flight: FlightRow }) {
  const { i18n } = useTranslation();
  const km = formatKm(
    distanceM({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon }),
    i18n.language,
  );
  const title = [flight.carrier && flight.number ? `${flight.carrier} ${flight.number}` : null, formatFlightDate(flight.departure_date, i18n.language)]
    .filter(Boolean)
    .join(' · ');
  return (
    <Link href={{ pathname: '/flight/[id]', params: { id: flight.id } }} asChild>
      <Pressable accessibilityRole="button" accessibilityLabel={`${flight.dep_code} → ${flight.arr_code}, ${title}`}>
        {({ pressed }) => (
          <Card style={[styles.card, pressed && { opacity: 0.7 }]}>
            <View style={styles.route}>
              <AppText variant="title">{flight.dep_code}</AppText>
              <AppText variant="headline" muted>
                →
              </AppText>
              <AppText variant="title">{flight.arr_code}</AppText>
            </View>
            <AppText variant="callout" muted numberOfLines={1}>
              {title} · {km}
            </AppText>
          </Card>
        )}
      </Pressable>
    </Link>
  );
}

export default function FlightsScreen() {
  const clearance = useTabBarClearance();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [flights, setFlights] = useState<{ upcoming: FlightRow[]; past: FlightRow[] } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void listFlights(localDateString(new Date())).then((f) => active && setFlights(f));
      return () => {
        active = false;
      };
    }, []),
  );

  const empty = flights && !flights.upcoming.length && !flights.past.length;
  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel={t('flights.add')} hitSlop={12} onPress={() => router.push('/add')}>
              <AppText variant="title" style={{ color: colors.accent }}>
                +
              </AppText>
            </Pressable>
          ),
        }}
      />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[styles.content, clearance]}>
        {empty ? (
          <EmptyState title={t('flights.emptyTitle')} body={t('flights.emptyBody')}>
            <PrimaryButton label={t('flights.add')} onPress={() => router.push('/add')} style={styles.cta} />
          </EmptyState>
        ) : null}
        {flights?.upcoming.length ? (
          <AppText variant="headline" accessibilityRole="header">
            {t('flights.upcoming')}
          </AppText>
        ) : null}
        {flights?.upcoming.map((f) => <FlightCard key={f.id} flight={f} />)}
        {flights?.past.length ? (
          <AppText variant="headline" accessibilityRole="header" style={styles.section}>
            {t('flights.past')}
          </AppText>
        ) : null}
        {flights?.past.map((f) => <FlightCard key={f.id} flight={f} />)}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  card: { gap: spacing.xs },
  route: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  section: { marginTop: spacing.lg },
  cta: { marginTop: spacing.sm },
});
