/**
 * Status of friends' flights, looked up with this user's own provider or instance: friends only send
 * the flight. An instance answers like any provider, without a watch and without keeping the flight.
 */
import { localDateString } from '@planar/shared';
import { pause } from '@/flights/refresh';
import { fetchStatusOf, isRefreshDue, NoKeyError } from '@/providers/flight-status';
import { friendsChanged } from './activity';
import { friendFlightStatuses, listFriendFlights, saveFriendFlightStatus } from './store';

/** The lookups count against the user's quota: soonest first, a few at a time. */
const MAX_PER_REFRESH = 6;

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
  let asked = 0;
  for (const flight of flights) {
    if (asked >= MAX_PER_REFRESH) return;
    if (!(await isRefreshDue(flight, statuses[flight.id] ?? null))) continue;
    if (asked++) await pause(1_100);
    try {
      const report = await fetchStatusOf(flight, { automatic: true });
      if (!report) continue;
      await saveFriendFlightStatus(flight, report);
      friendsChanged();
    } catch (error) {
      // A provider that refused its key or has no quota left is resting: the next flights are not due.
      if (error instanceof NoKeyError) return;
    }
  }
}
