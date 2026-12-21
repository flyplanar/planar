/**
 * Route lookup by flight number with adsbdb (https://github.com/mrjackwills/adsbdb), free and
 * keyless (J3). adsbdb only knows ICAO callsigns ("AFR6"), so an IATA flight number ("AF 6") is
 * resolved through the airline endpoint first. Routes are the usual schedule for that callsign,
 * not the live flight of a given day. Route data © David J Taylor & Jim Mason, used per lookup
 * only: nothing is bulk-copied.
 */
import { parseFlightNumber } from './flight-time.ts';

export const ADSBDB_BASE_URL = 'https://api.adsbdb.com/v0';

export interface RouteAirport {
  iata: string | null;
  icao: string;
  name: string;
  municipality: string | null;
  lat: number;
  lon: number;
}

export interface FlightRoute {
  callsign: string;
  airline: { name: string; iata: string | null; icao: string } | null;
  origin: RouteAirport;
  destination: RouteAirport;
}

export type JsonFetch = (url: string) => Promise<{ status: number; json(): Promise<unknown> }>;

interface RawAirport {
  iata_code?: string | null;
  icao_code?: string;
  name?: string;
  municipality?: string | null;
  latitude?: number;
  longitude?: number;
}

function airport(a: RawAirport | undefined): RouteAirport | null {
  if (!a?.icao_code || typeof a.latitude !== 'number' || typeof a.longitude !== 'number') return null;
  return {
    iata: a.iata_code || null,
    icao: a.icao_code,
    name: a.name ?? a.icao_code,
    municipality: a.municipality ?? null,
    lat: a.latitude,
    lon: a.longitude,
  };
}

export function parseFlightRoute(body: unknown): FlightRoute | null {
  const fr = (body as { response?: { flightroute?: Record<string, unknown> } })?.response?.flightroute;
  if (!fr) return null;
  const origin = airport(fr.origin as RawAirport);
  const destination = airport(fr.destination as RawAirport);
  if (!origin || !destination) return null;
  const al = fr.airline as { name?: string; iata?: string | null; icao?: string } | null;
  return {
    callsign: String(fr.callsign ?? ''),
    airline: al?.icao ? { name: al.name ?? al.icao, iata: al.iata ?? null, icao: al.icao } : null,
    origin,
    destination,
  };
}

/** ICAO codes of airlines using this IATA (or ICAO) designator, most likely first. */
export async function airlineIcaoCodes(code: string, get: JsonFetch, base = ADSBDB_BASE_URL): Promise<string[]> {
  if (/^[A-Z]{3}$/.test(code)) return [code];
  const res = await get(`${base}/airline/${encodeURIComponent(code)}`);
  if (res.status === 404) return [];
  if (res.status !== 200) throw new Error(`adsbdb HTTP ${res.status}`);
  const list = (await res.json()) as { response?: { icao?: string }[] };
  return Array.isArray(list.response) ? list.response.map((a) => a.icao).filter((c): c is string => !!c) : [];
}

/** Exact ICAO callsigns for a flight number, in the same provider order used by route lookup. */
export async function flightIcaoCallsigns(flightNumber: string, get: JsonFetch, base = ADSBDB_BASE_URL): Promise<string[]> {
  const parsed = parseFlightNumber(flightNumber);
  if (!parsed) return [];
  const codes = await airlineIcaoCodes(parsed.carrier, get, base);
  return codes.slice(0, 4).map((icao) => `${icao}${parsed.number}`);
}

/**
 * Route of a flight number such as "AF 6", "AFR6" or "BA117": null when no airline using that
 * code has a known route for that number.
 */
export async function lookupRoute(flightNumber: string, get: JsonFetch, base = ADSBDB_BASE_URL): Promise<FlightRoute | null> {
  for (const callsign of await flightIcaoCallsigns(flightNumber, get, base)) {
    const res = await get(`${base}/callsign/${encodeURIComponent(callsign)}`);
    if (res.status === 404 || res.status === 400) continue;
    if (res.status !== 200) throw new Error(`adsbdb HTTP ${res.status}`);
    const route = parseFlightRoute(await res.json());
    if (route) return route;
  }
  return null;
}
