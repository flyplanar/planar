/** Flights of a route on a day, from the user's provider, to find a flight whose number is unknown. */
import { fetchPlanarInstanceRoute, localDateString, searchRoute, STATUS_PROVIDER_INFO, type RouteFlight, type StatusProviderId } from '@planar/shared';
import { localDateTimeAt } from '@planar/stats';
import { airportCode } from '@/db/flights';
import type { AirportRow } from '@/db/airports';
import { statusSource, withProvider } from './flight-status';

/** Who can be asked, null without a key. */
export const routeSearcher = (): Promise<StatusProviderId | null> => statusSource();

export interface RouteSearchResult {
  flights: RouteFlight[];
  /** Provider to credit; the instance names the one it asked. */
  source: string;
}

export async function searchRouteFlights(departure: AirportRow, arrival: AirportRow, date: string): Promise<RouteSearchResult | null> {
  const localDateOf = (at: number) => {
    const { year, month, day } = localDateTimeAt(at, departure);
    return localDateString(new Date(year, month - 1, day));
  };
  const route = { from: airportCode(departure), to: airportCode(arrival), date };
  const provider = await routeSearcher();
  if (!provider) return null;
  return withProvider(provider, async ({ key, gateway, instanceUrl, get }): Promise<RouteSearchResult> => {
    if (provider !== 'instance') {
      return { flights: await searchRoute(provider, { ...route, key, gateway, now: Date.now() }, localDateOf, get), source: STATUS_PROVIDER_INFO[provider].name };
    }
    const { flights, attribution } = await fetchPlanarInstanceRoute({ ...route, key, instanceUrl }, get);
    return { flights, source: attribution?.name ?? '' };
  }, { secondary: true });
}
