import { lookupRoute, type FlightRoute, type JsonFetch } from '@planar/shared';
import { getAirportByCode, type AirportRow } from '@/db/airports';

const get: JsonFetch = async (url) => {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  return { status: res.status, json: () => res.json() as Promise<unknown> };
};

export interface ResolvedRoute {
  route: FlightRoute;
  /** Matching airports of the offline database (null if absent from it). */
  departure: AirportRow | null;
  arrival: AirportRow | null;
}

/** Usual route of a flight number (adsbdb), mapped to the offline airport database. */
export async function findRoute(flightNumber: string): Promise<ResolvedRoute | null> {
  const route = await lookupRoute(flightNumber, get);
  if (!route) return null;
  const [departure, arrival] = await Promise.all([
    getAirportByCode(route.origin.icao).then((a) => a ?? (route.origin.iata ? getAirportByCode(route.origin.iata) : null)),
    getAirportByCode(route.destination.icao).then((a) => a ?? (route.destination.iata ? getAirportByCode(route.destination.iata) : null)),
  ]);
  return { route, departure, arrival };
}
