import { formatDuration, InstanceLacksError, parseFlightNumber, ProviderError, type RouteFlight } from '@planar/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { clockAt, formatFlightDate } from '@/components/format';
import { FormRow, FormSection } from '@/components/kit/add-flight-form';
import { AppText } from '@/components/ui';
import { displayFlightNumber } from '@/db/airlines';
import type { AirportRow } from '@/db/airports';
import { airportCode } from '@/db/flights';
import { searchRouteFlights, type RouteSearchResult } from '@/providers/route-search';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AirlineLogo } from './airline-logo';
import { Glyph } from './glyph';

/** Room for the airline mark, so the times line up; separators start after it. */
const LOGO = 34;

type SearchError = 'quota' | 'instanceOutdated' | 'instanceNoKey' | 'error';

function searchErrorOf(error: unknown): SearchError {
  if (error instanceof InstanceLacksError) return error.reason === 'outdated' ? 'instanceOutdated' : 'instanceNoKey';
  return error instanceof ProviderError && error.kind === 'quota' ? 'quota' : 'error';
}

/** Second step of adding a flight without its number: pick it among the flights of that day. */
export function RouteFlightsStep({
  departure,
  arrival,
  date,
  selected,
  onSelect,
  onSkip,
}: {
  departure: AirportRow;
  arrival: AirportRow;
  date: string;
  selected: string | null;
  onSelect: (number: string) => void;
  /** Save the flight without a number. */
  onSkip: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [result, setResult] = useState<RouteSearchResult | null | undefined>(undefined);
  const [error, setError] = useState<SearchError | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    // "Retry" changes the number: it must be used, or the React compiler drops it.
    let active = attempt >= 0;
    void searchRouteFlights(departure, arrival, date)
      .then((found) => active && setResult(found))
      .catch((e: unknown) => active && setError(searchErrorOf(e)));
    return () => {
      active = false;
    };
  }, [arrival, attempt, date, departure]);

  const retry = () => {
    setError(null);
    setResult(undefined);
    setAttempt((n) => n + 1);
  };
  const flights = result?.flights ?? [];
  const heading = `${airportCode(departure)} → ${airportCode(arrival)}`;

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <View style={styles.heading}>
        <AppText variant="title">{heading}</AppText>
        <AppText variant="callout" muted>
          {formatFlightDate(date, i18n.language)}
        </AppText>
      </View>

      {error ? (
        <FormSection footer={t(`flights.search.${error}`)} footerTone="danger">
          <FormRow onPress={retry}>
            <AppText style={{ color: colors.accent }}>{t('flights.retry')}</AppText>
          </FormRow>
        </FormSection>
      ) : result === undefined ? (
        <FormSection>
          <FormRow accessibilityLabel={t('flights.search.loading')}>
            <ActivityIndicator size="small" color={colors.accent} />
            <AppText muted>{t('flights.search.loading')}</AppText>
          </FormRow>
        </FormSection>
      ) : flights.length ? (
        <FormSection title={t('flights.search.title')} footer={t('status.attribution', { name: result!.source })} separatorInset={spacing.lg + LOGO + spacing.md}>
          {flights.map((flight) => (
            <RouteFlightRow key={flight.number} flight={flight} departure={departure} arrival={arrival} selected={flight.number === selected} onPress={() => onSelect(flight.number)} />
          ))}
        </FormSection>
      ) : (
        <FormSection footer={t('flights.search.noneHint')}>
          <FormRow>
            <AppText muted>{t('flights.search.none')}</AppText>
          </FormRow>
        </FormSection>
      )}

      <FormSection footer={t('flights.search.skipHint')}>
        <FormRow testID="save-without-number" onPress={onSkip}>
          <AppText style={{ color: colors.accent }}>{t('flights.search.skip')}</AppText>
        </FormRow>
      </FormSection>
    </ScrollView>
  );
}

function RouteFlightRow({ flight, departure, arrival, selected, onPress }: { flight: RouteFlight; departure: AirportRow; arrival: AirportRow; selected: boolean; onPress: () => void }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const parsed = parseFlightNumber(flight.number);
  const [number, setNumber] = useState(flight.number);
  useEffect(() => {
    const parts = parseFlightNumber(flight.number);
    if (!parts) return;
    let active = true;
    void displayFlightNumber(parts).then((shown) => active && shown && setNumber(shown)).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [flight.number]);

  const leaves = flight.departureLocal ?? (flight.departureAt === null ? '—' : clockAt(flight.departureAt, departure, i18n.language));
  const lands = flight.arrivalLocal ?? (flight.arrivalAt === null ? '—' : clockAt(flight.arrivalAt, arrival, i18n.language));
  const duration = flight.departureAt !== null && flight.arrivalAt !== null ? formatDuration((flight.arrivalAt - flight.departureAt) / 60_000) : null;
  const detail = [number, flight.airline, duration].filter(Boolean).join(' · ');
  return (
    <FormRow
      onPress={onPress}
      accessibilityLabel={`${detail}, ${t('flights.search.times', { from: leaves, to: lands })}`}
      accessibilityState={{ selected }}
      style={styles.row}
    >
      <View style={[styles.logo, { backgroundColor: colors.surfaceMuted }]}>
        <AirlineLogo code={parsed?.carrier} size={24} />
      </View>
      <View style={styles.flex}>
        <AppText variant="headline" style={styles.times}>
          {leaves} → {lands}
        </AppText>
        <AppText variant="callout" muted numberOfLines={1}>
          {detail}
        </AppText>
      </View>
      <View style={styles.check}>{selected ? <Glyph ios="checkmark" fallback="✓" size={17} color={colors.accent} /> : null}</View>
    </FormRow>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.xl },
  heading: { gap: 2, paddingHorizontal: spacing.lg },
  flex: { flex: 1 },
  row: { paddingVertical: spacing.sm },
  logo: { width: LOGO, height: LOGO, borderRadius: radius.sm, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  times: { fontVariant: ['tabular-nums'] },
  check: { width: 20, alignItems: 'center' },
});
