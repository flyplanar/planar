/** Flights of a route on a day, from the user's providers, to find a flight whose number is unknown. */
import { canSearchRoutes, localDateString, searchRoute, type RouteFlight, type StatusProviderId } from '@planar/shared';
import { localDateTimeAt } from '@planar/stats';
import { airportCode } from '@/db/flights';
import type { AirportRow } from '@/db/airports';
import { statusSources, withProvider } from './flight-status';

/** Providers that can be asked for that day, best first; empty without a key of one of them. */
export async function routeSearchers(date: string): Promise<StatusProviderId[]> {
  return (await statusSources({ departure_date: date })).filter(canSearchRoutes);
}

export interface RouteSearchResult {
  flights: RouteFlight[];
  provider: StatusProviderId;
}

/** The first provider that lists something answers; the error of the first one that failed when none does. */
export async function searchRouteFlights(departure: AirportRow, arrival: AirportRow, date: string): Promise<RouteSearchResult | null> {
  const localDateOf = (at: number) => {
    const { year, month, day } = localDateTimeAt(at, departure);
    return localDateString(new Date(year, month - 1, day));
  };
  let failure: unknown = null;
  let answered: StatusProviderId | null = null;
  for (const provider of await routeSearchers(date)) {
    try {
      const flights = await withProvider(provider, ({ key, gateway, get }) =>
        searchRoute(provider, { key, gateway, from: airportCode(departure), to: airportCode(arrival), date, now: Date.now() }, localDateOf, get),
      );
      if (flights.length) return { flights, provider };
      answered ??= provider;
    } catch (error) {
      failure ??= error;
    }
  }
  if (answered) return { flights: [], provider: answered };
  if (failure) throw failure;
  return null;
}
