/** Brings the watches kept by the user's instance in line with the "changes to my flights" setting. */
import { localDateString } from '@planar/shared';
import { listFlights } from '@/db/flights';
import { deviceLanguage } from '@/i18n';
import { ensureFlightWatchOnInstance, getPlanarInstanceCredentials, hasFlightWatch, requestFlightWatchRemoval } from '@/providers/instance';
import { useSettings } from '@/settings/store';

const WATCHED_DAYS = 7;

/** False when the instance could not be told about every flight. */
export async function syncFlightWatches(): Promise<boolean> {
  if (!(await getPlanarInstanceCredentials())) return true;
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const horizon = new Date(today);
  horizon.setDate(today.getDate() + WATCHED_DAYS);
  const { upcoming } = await listFlights(localDateString(yesterday));
  let complete = true;
  for (const flight of upcoming) {
    try {
      if (!useSettings.getState().notifyChanges) {
        if (await hasFlightWatch(flight.id)) await requestFlightWatchRemoval(flight.id);
      } else if (flight.departure_date <= localDateString(horizon)) await ensureFlightWatchOnInstance(flight, deviceLanguage());
    } catch {
      complete = false;
    }
  }
  return complete;
}
