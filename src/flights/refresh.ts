/**
 * Keeps the user's flights up to date: at launch, while the app is open and from the background
 * task. How often each flight is worth a request is decided by `refreshInterval`.
 */
import { daysAhead, localDateString } from '@planar/shared';
import { getFlightStatus } from '@/db/flight-status';
import { listFlights } from '@/db/flights';
import { isRefreshDue, NoKeyError, refreshFlightStatus } from '@/providers/flight-status';

/** Requests of one pass; the next pass takes the rest. */
const MAX_PER_PASS = 12;
/** The free AeroDataBox plan answers one request a second. */
const PAUSE_MS = 1_100;

export const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let running: Promise<void> | null = null;

/** `daysLimit`: only flights leaving within that many days (the background task has little time). */
export function refreshOwnFlights(daysLimit = Infinity): Promise<void> {
  running ??= refresh(daysLimit)
    .catch(() => undefined)
    .finally(() => (running = null));
  return running;
}

async function refresh(daysLimit: number): Promise<void> {
  const now = new Date();
  // From yesterday on: an overnight flight may still be in the air.
  const { upcoming } = await listFlights(localDateString(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)));
  let asked = 0;
  for (const flight of upcoming) {
    if (asked >= MAX_PER_PASS || daysAhead(flight.departure_date, now) > daysLimit) return;
    if (!(await isRefreshDue(flight, await getFlightStatus(flight.id)))) continue;
    if (asked++) await pause(PAUSE_MS);
    try {
      await refreshFlightStatus(flight, { automatic: true });
    } catch (error) {
      // A provider that refused its key is resting: `isRefreshDue` skips it from here on.
      if (error instanceof NoKeyError) return;
    }
  }
}
