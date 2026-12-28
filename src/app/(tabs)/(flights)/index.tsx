import { connectionBetween, departureInstantOf, distanceM, flightPhase, localDateString, type FlightStatusReport } from '@planar/shared';
import { router, Stack, useFocusEffect, usePathname } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { EmptyFlights } from '@/components/flights/empty-flights';
import { FlightCard } from '@/components/flights/flight-card';
import { ConnectionLink } from '@/components/flights/connection-link';
import { CurrentFlightBanner } from '@/components/flights/current-flight-banner';
import { GroupRow, InsetGroup, SectionHeader } from '@/components/flights/inset-group';
import { HeaderButton, MapSheet } from '@/components/flights/map-sheet';
import { SwipeToDelete } from '@/components/flights/swipe-to-delete';
import { formatKm } from '@/components/format';
import { AppText, PrimaryButton } from '@/components/ui';
import { loadCities } from '@/db/cities';
import { getFlightStatus } from '@/db/flight-status';
import { getFlight, listFlights, type FlightRow } from '@/db/flights';
import { flightsChanged, useFlightsActivity } from '@/flights/activity';
import { confirmFlightDeletion } from '@/flights/confirm-delete';
import { syncReminders } from '@/notifications/reminders';
import { deleteFlightAndPacks } from '@/packs/manager';
import { spacing } from '@/theme/tokens';
import { useTracking } from '@/tracking/store';

interface ScreenData {
  /** Flights that may still be ahead or under way: from yesterday on (overnight flights). */
  flights: FlightRow[];
  /** Flights of earlier days, already in the logbook. */
  earlier: number;
  reports: Record<string, FlightStatusReport | null>;
  cities: Record<string, string>;
}

async function loadScreen(): Promise<ScreenData> {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const { upcoming, past } = await listFlights(localDateString(yesterday));
  const [reports, cities] = await Promise.all([
    Promise.all(upcoming.map(async (f) => [f.id, f.carrier && f.number ? await getFlightStatus(f.id).catch(() => null) : null] as const)).then(
      (entries) => Object.fromEntries(entries),
    ),
    loadCities(upcoming),
  ]);
  return { flights: upcoming, earlier: past.filter((f) => f.cancelled_at === null).length, reports, cities };
}

type Reports = Record<string, FlightStatusReport | null>;

/** Ahead of time order: by day, then by the best known departure time (unknown times last). */
function byDeparture(reports: Reports) {
  return (a: FlightRow, b: FlightRow) =>
    a.departure_date.localeCompare(b.departure_date) ||
    (departureInstantOf(a, reports[a.id]) ?? Number.MAX_SAFE_INTEGER) - (departureInstantOf(b, reports[b.id]) ?? Number.MAX_SAFE_INTEGER);
}

/**
 * Flights still worth showing, split into the journey under way (flights in the air or landed less
 * than an hour ago, plus the connections that follow them) and the ones ahead.
 */
function splitFlights(flights: readonly FlightRow[], reports: Reports, now: Date): { current: FlightRow[]; upcoming: FlightRow[] } {
  const current: FlightRow[] = [];
  const upcoming: FlightRow[] = [];
  const active = flights
    .map((flight) => ({ flight, phase: flightPhase(flight, reports[flight.id], now) }))
    .filter(({ phase }) => phase !== 'over')
    .sort((a, b) => byDeparture(reports)(a.flight, b.flight));
  for (const { flight, phase } of active) {
    const previous = current.at(-1);
    const continues = !upcoming.length && previous?.cancelled_at === null && flight.cancelled_at === null && connectionBetween(previous, reports[previous.id], flight, reports[flight.id]);
    (phase === 'current' || continues ? current : upcoming).push(flight);
  }
  return { current, upcoming };
}

/** Flight cards in order, with a link between consecutive flights of one journey. */
function FlightList({ flights, reports, cities, now, onDelete }: {
  flights: FlightRow[];
  reports: Reports;
  cities: Record<string, string>;
  now: Date;
  onDelete: (id: string) => void;
}) {
  const { t } = useTranslation();
  return flights.map((flight, index) => {
    const previous = index ? flights[index - 1]! : null;
    const flown = previous?.cancelled_at === null && flight.cancelled_at === null;
    const connection = previous && flown ? connectionBetween(previous, reports[previous.id], flight, reports[flight.id]) : null;
    return (
      <View key={flight.id} style={styles.section}>
        {connection ? <ConnectionLink connection={connection} code={previous!.arr_code} /> : null}
        <SwipeToDelete onDelete={() => onDelete(flight.id)}>
          <FlightCard
            flight={flight}
            report={reports[flight.id]}
            cities={cities}
            now={now}
            onDelete={() => confirmFlightDeletion(t, { onDelete: () => onDelete(flight.id) })}
          />
        </SwipeToDelete>
      </View>
    );
  });
}

/** Flight whose sheet is open over this screen (route `/flight/[id]`), read again if it is not listed. */
function useOpenFlight(listed: readonly FlightRow[]): { id: string | null; flight: FlightRow | null } {
  const id = /^\/flight\/([^/]+)$/.exec(usePathname())?.[1] ?? null;
  const known = id ? listed.find((f) => f.id === id) : undefined;
  const [fetched, setFetched] = useState<FlightRow | null>(null);
  const missing = id && !known ? id : null;
  useEffect(() => {
    if (!missing) return;
    let active = true;
    void getFlight(missing)
      .then((flight) => active && setFetched(flight))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [missing]);
  return { id, flight: known ?? (fetched && fetched.id === id ? fetched : null) };
}

export default function FlightsScreen() {
  const { t, i18n } = useTranslation();
  const trackingStatus = useTracking((s) => s.status);
  const trackingMode = useTracking((s) => s.mode);
  const trackingFlightId = useTracking((s) => s.flightId);
  const [data, setData] = useState<ScreenData | null>(null);
  const [failedLoad, setFailedLoad] = useState<number | null>(null);
  const loadError = failedLoad !== null;
  const [reloadIndex, setReloadIndex] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const version = useFlightsActivity((s) => s.version);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setNow(new Date());
      setFailedLoad(null);
      loadScreen()
        .then((d) => active && setData(d))
        // "Retry" and a refreshed status change the number, which runs this effect again: it must be used, or the React compiler drops it.
        .catch(() => active && setFailedLoad(reloadIndex + version));
      // Keep the countdowns fresh while the list is on screen.
      const timer = setInterval(() => setNow(new Date()), 60_000);
      return () => {
        active = false;
        clearInterval(timer);
      };
    }, [reloadIndex, version]),
  );

  // Gone from the list at once: stopping its watch may first wait for an instance that does not answer.
  const [deleted, setDeleted] = useState<readonly string[]>([]);
  const deleteFlight = (id: string) => {
    setDeleted((ids) => [...ids, id]);
    void deleteFlightAndPacks(id)
      .then(syncReminders)
      // Still there: show it again.
      .catch(() => setDeleted((ids) => ids.filter((other) => other !== id)))
      .finally(flightsChanged);
  };
  const flights = (data?.flights ?? []).filter((flight) => !deleted.includes(flight.id));

  const add = () => router.push('/add');
  const openFlight = (id: string) => router.push({ pathname: '/flight/[id]', params: { id } });
  const open = useOpenFlight(flights);
  // Flights leave this tab for the logbook an hour after landing, also while the screen stays open.
  const reports = data?.reports ?? {};
  const { current, upcoming } = splitFlights(flights, reports, now);
  const active = [...current, ...upcoming];
  // Cancelled flights stay listed, but are neither flown nor ahead.
  const planned = active.filter((flight) => flight.cancelled_at === null);
  const ahead = upcoming.filter((flight) => flight.cancelled_at === null).length;
  const logged = data ? data.earlier + flights.filter((flight) => flight.cancelled_at === null).length - planned.length : 0;
  const currentFlight = trackingStatus === 'tracking' && trackingFlightId
    ? flights.find((flight) => flight.id === trackingFlightId) ?? null
    : null;
  const mapFlights = currentFlight
    ? [currentFlight, ...active.filter((flight) => flight.id !== currentFlight.id)]
    : active;
  const empty = data !== null && !active.length && !logged;
  const totalKm = planned.reduce((sum, f) => sum + distanceM({ lat: f.dep_lat, lon: f.dep_lon }, { lat: f.arr_lat, lon: f.arr_lon }), 0);
  const summary = !data
    ? loadError
      ? t('flights.loadError')
      : ' '
    : planned.length
      ? `${ahead ? t('flights.upcomingCount', { count: ahead }) : t('flights.currentCount', { count: current.length })} · ${t('flights.upcomingDistance', { distance: formatKm(totalKm, i18n.language) })}`
      : logged
        ? t('flights.pastCount', { count: logged })
        : t('flights.firstTakeoff');

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <MapSheet
        tab="flights"
        title={t('flights.myFlights')}
        summary={summary}
        actions={<HeaderButton testID="flight-add-header" icon="plus" fallback="+" label={t('flights.add')} onPress={add} />}
        flights={mapFlights}
        focused={open.flight}
        open={open.id !== null}
        reports={data?.reports}
        cities={data?.cities ?? {}}
        onOpen={openFlight}
      >
        {currentFlight ? <CurrentFlightBanner flight={currentFlight} mode={trackingMode ?? 'gnss'} /> : null}

        {!data && loadError ? (
          <View style={styles.loadFailure} accessibilityLiveRegion="polite">
            <AppText accessibilityRole="alert">{t('flights.loadErrorBody')}</AppText>
            <PrimaryButton label={t('flights.retry')} onPress={() => setReloadIndex((n) => n + 1)} />
          </View>
        ) : null}

        {empty ? <EmptyFlights onAdd={add} /> : null}

        {current.length ? (
          <View style={styles.section}>
            <SectionHeader title={t('flights.current')} count={current.length} />
            <FlightList flights={current} reports={reports} cities={data?.cities ?? {}} now={now} onDelete={deleteFlight} />
          </View>
        ) : null}

        {upcoming.length ? (
          <View style={styles.section}>
            <SectionHeader title={t('flights.upcoming')} count={upcoming.length} />
            <FlightList flights={upcoming} reports={reports} cities={data?.cities ?? {}} now={now} onDelete={deleteFlight} />
          </View>
        ) : data && logged && !current.length ? (
          <View style={styles.section}>
            <SectionHeader title={t('flights.upcoming')} />
            <InsetGroup>
              <GroupRow icon="calendar" fallback="▢" label={t('flights.noUpcoming')} />
              <GroupRow testID="flight-add" icon="plus.circle.fill" fallback="+" label={t('flights.add')} onPress={add} />
              <GroupRow icon="book" fallback="▤" label={t('flights.openLogbook')} onPress={() => router.navigate('/logbook')} last />
            </InsetGroup>
          </View>
        ) : null}
      </MapSheet>
    </>
  );
}

const styles = StyleSheet.create({
  loadFailure: { gap: spacing.md },
  section: { gap: spacing.sm + 2 },
});
