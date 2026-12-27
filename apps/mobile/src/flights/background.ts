/** When iOS may wake the app to refresh the flights of the day (see modules/background-refresh). */
import { daysAhead, localDateString, refreshInterval } from '@planar/shared';
import { requireOptionalNativeModule } from 'expo';
import { getFlightStatus } from '@/db/flight-status';
import { listFlights } from '@/db/flights';
import { isResting, statusSources } from '@/providers/flight-status';

const native = requireOptionalNativeModule<{ isRefresh(): boolean; schedule(at: number): Promise<void>; cancel(): Promise<void> }>('BackgroundRefresh');

/** iOS does not wake an app more often than this. */
const SOONEST_MS = 15 * 60_000;

/** A brief run: about 30 seconds, enough for a few requests and the widget, not for map downloads. */
export const isBriefRun = (): boolean => native?.isRefresh() ?? false;

/** Ask for the next run when a flight of the day or of tomorrow will be due; no flight, no run. */
export async function scheduleNextRefresh(): Promise<void> {
  if (!native) return;
  const now = new Date();
  const { upcoming } = await listFlights(localDateString(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)));
  let next = Infinity;
  for (const flight of upcoming) {
    if (daysAhead(flight.departure_date, now) > 1) break;
    if (!flight.carrier || !flight.number) continue;
    const source = (await statusSources(flight, now)).find((provider) => !isResting(provider));
    if (!source) continue;
    const report = await getFlightStatus(flight.id);
    const interval = refreshInterval(source, flight, report, now);
    if (Number.isFinite(interval)) next = Math.min(next, (report?.fetchedAt ?? now.getTime()) + interval);
  }
  if (Number.isFinite(next)) await native.schedule(Math.max(next, now.getTime() + SOONEST_MS));
  else await native.cancel();
}
