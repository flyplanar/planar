/**
 * Status of friends' flights, looked up with this user's own provider or instance: friends only send
 * the flight. An instance answers like any provider, without a watch and without keeping the flight.
 */
import { flightPhase, localDateString, ProviderError } from '@planar/shared';
import { fetchStatusOf, mayAutoRefresh, NoKeyError } from '@/providers/flight-status';
import { friendsChanged } from './activity';
import { friendFlightStatuses, listFriendFlights, saveFriendFlightStatus } from './store';

/** The lookups count against the user's quota: only what is about to matter, a few at a time. */
const MAX_PER_REFRESH = 5;

const dayFromNow = (days: number) => {
  const day = new Date();
  day.setDate(day.getDate() + days);
  return localDateString(day);
};

let running: Promise<void> | null = null;

export function refreshFriendStatuses(): Promise<void> {
  running ??= refresh()
    .catch(() => undefined)
    .finally(() => (running = null));
  return running;
}

async function refresh(): Promise<void> {
  const [flights, statuses] = await Promise.all([listFriendFlights({ from: dayFromNow(-1) }), friendFlightStatuses()]);
  const last = dayFromNow(1);
  const now = new Date();
  const wanted = flights.filter(
    (f) => f.carrier && f.number && f.departure_date <= last && flightPhase(f, statuses[f.id], now) !== 'over' && mayAutoRefresh(f.id, statuses[f.id]?.fetchedAt ?? null),
  );
  for (const flight of wanted.slice(0, MAX_PER_REFRESH)) {
    try {
      const report = await fetchStatusOf(flight);
      if (!report) continue;
      await saveFriendFlightStatus(flight, report);
      friendsChanged();
    } catch (error) {
      // No key, a refused key or no quota left: the next flight would fail in the same way.
      if (error instanceof NoKeyError || (error instanceof ProviderError && (error.kind === 'auth' || error.kind === 'quota'))) return;
    }
  }
}
