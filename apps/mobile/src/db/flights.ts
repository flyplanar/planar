import type { AirportRow } from './airports';
import { getAppDb } from './app-db';

export interface FlightRow {
  id: string;
  carrier: string | null;
  number: string | null;
  departure_date: string;
  dep_ident: string;
  dep_code: string;
  dep_name: string;
  dep_lat: number;
  dep_lon: number;
  arr_ident: string;
  arr_code: string;
  arr_name: string;
  arr_lat: number;
  arr_lon: number;
  seat: string | null;
  source: string;
  created_at: number;
  updated_at: number;
}

export interface NewFlight {
  id: string;
  carrier: string | null;
  number: string | null;
  departureDate: string;
  departure: AirportRow;
  arrival: AirportRow;
  seat: string | null;
}

/** Short code shown everywhere: IATA, else ICAO, else the OurAirports ident. */
export const airportCode = (a: Pick<AirportRow, 'iata' | 'icao' | 'ident'>) => a.iata ?? a.icao ?? a.ident;

export async function createFlight(f: NewFlight): Promise<void> {
  const db = await getAppDb();
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO flights (id, carrier, number, departure_date,
       dep_ident, dep_code, dep_name, dep_lat, dep_lon,
       arr_ident, arr_code, arr_name, arr_lat, arr_lon, seat, source, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)`,
    [
      f.id,
      f.carrier,
      f.number,
      f.departureDate,
      f.departure.ident,
      airportCode(f.departure),
      f.departure.name,
      f.departure.lat,
      f.departure.lon,
      f.arrival.ident,
      airportCode(f.arrival),
      f.arrival.name,
      f.arrival.lat,
      f.arrival.lon,
      f.seat,
      now,
      now,
    ],
  );
}

/** Upcoming flights first (today included), then past ones, most recent first. */
export async function listFlights(today: string): Promise<{ upcoming: FlightRow[]; past: FlightRow[] }> {
  const db = await getAppDb();
  const upcoming = await db.getAllAsync<FlightRow>(
    'SELECT * FROM flights WHERE departure_date >= ? ORDER BY departure_date, created_at',
    [today],
  );
  const past = await db.getAllAsync<FlightRow>(
    'SELECT * FROM flights WHERE departure_date < ? ORDER BY departure_date DESC, created_at DESC',
    [today],
  );
  return { upcoming, past };
}

export async function getFlight(id: string): Promise<FlightRow | null> {
  const db = await getAppDb();
  return db.getFirstAsync<FlightRow>('SELECT * FROM flights WHERE id = ?', [id]);
}

export async function deleteFlight(id: string): Promise<void> {
  const db = await getAppDb();
  await db.runAsync('DELETE FROM flights WHERE id = ?', [id]);
}

/** The flight to follow in the In flight tab: the nearest upcoming one, today first. */
export async function nextFlight(today: string): Promise<FlightRow | null> {
  const db = await getAppDb();
  return db.getFirstAsync<FlightRow>(
    'SELECT * FROM flights WHERE departure_date >= ? ORDER BY departure_date, created_at LIMIT 1',
    [today],
  );
}
