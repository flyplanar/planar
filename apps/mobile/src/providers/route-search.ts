/** Flights of a route on a day, from the user's providers, to find a flight whose number is unknown. */
import { fetchPlanarInstanceRoute, localDateString, searchRoute, STATUS_PROVIDER_INFO, type RouteFlight, type StatusProviderId } from '@planar/shared';
import { localDateTimeAt } from '@planar/stats';
import { airportCode } from '@/db/flights';
import type { AirportRow } from '@/db/airports';
import { statusSources, withProvider } from './flight-status';

/** Providers that can be asked for that day, best first; empty without a key of one of them. */
export const routeSearchers = (date: string): Promise<StatusProviderId[]> => statusSources({ departure_date: date });

export interface RouteSearchResult {
  flights: RouteFlight[];
  /** Provider to credit; the instance names the one it asked. */
  source: string;
}

/** The first provider that lists something answers; the error of the first one that failed when none does. */
export async function searchRouteFlights(departure: AirportRow, arrival: AirportRow, date: string): Promise<RouteSearchResult | null> {
  const localDateOf = (at: number) => {
    const { year, month, day } = localDateTimeAt(at, departure);
    return localDateString(new Date(year, month - 1, day));
  };
  let failure: unknown = null;
  let answered = false;
  const route = { from: airportCode(departure), to: airportCode(arrival), date };
  for (const provider of await routeSearchers(date)) {
    try {
      const found = await withProvider(provider, async ({ key, gateway, instanceUrl, get }): Promise<RouteSearchResult> => {
        if (provider !== 'instance') {
          return { flights: await searchRoute(provider, { ...route, key, gateway, now: Date.now() }, localDateOf, get), source: STATUS_PROVIDER_INFO[provider].name };
        }
        const { flights, attribution } = await fetchPlanarInstanceRoute({ ...route, key, instanceUrl }, get);
        return { flights, source: attribution?.name ?? '' };
      }, { secondary: true });
      if (found.flights.length) return found;
      answered = true;
    } catch (error) {
      failure ??= error;
    }
  }
  if (answered) return { flights: [], source: '' };
  if (failure) throw failure;
  return null;
}
