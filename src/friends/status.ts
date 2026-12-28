/**
 * Status of friends' flights, looked up with this user's own provider or instance: friends only send
 * the flight. An instance answers like any provider, without a watch and without keeping the flight.
 */
import { isFlightOver, isReportOutdated, localDateString, withFormerGate, type FlightStatusReport } from '@planar/shared';
import { askPastFlight } from '@/flights/history';
import { tellFriendLanded } from '@/notifications/friend-alerts';
import { pause } from '@/flights/refresh';
import { fetchStatusOf, isRefreshDue, NoKeyError } from '@/providers/flight-status';
import { friendsChanged } from './activity';
import { friendFlightStatuses, listFriendFlights, saveFriendFlightStatus, type FriendFlight } from './store';

/** The lookups count against the user's quota: soonest first, a few at a time. */
const MAX_PER_REFRESH = 6;

const hasLanded = (status: FlightStatusReport['status']) => status === 'landed' || status === 'arrived';

const dayFromNow = (days: number) => {
  const day = new Date();
  day.setDate(day.getDate() + days);
  return localDateString(day);
};

/** One flight, asked for by the user: its status, or its real times once it is over. */
export async function refreshFriendStatus(flight: FriendFlight): Promise<{ report?: FlightStatusReport; problem?: 'notFound' | 'unknown' }> {
  const stored = (await friendFlightStatuses())[flight.id] ?? null;
  const now = new Date();
  const over = isFlightOver(flight, stored, now) && !isReportOutdated(flight, stored, now);
  const answer = await (over ? askPastFlight(flight) : fetchStatusOf(flight));
  if (!answer) return { problem: over ? 'unknown' : 'notFound' };
  const report = withFormerGate(stored, answer);
  await saveFriendFlightStatus(flight, report);
  friendsChanged();
  return { report };
}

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
      const before = statuses[flight.id]?.status;
      await saveFriendFlightStatus(flight, withFormerGate(statuses[flight.id], report));
      friendsChanged();
      if (before && !hasLanded(before) && hasLanded(report.status)) await tellFriendLanded(flight.id).catch(() => undefined);
    } catch (error) {
      // A provider that refused its key or has no quota left is resting: the next flights are not due.
      if (error instanceof NoKeyError) return;
    }
  }
}
