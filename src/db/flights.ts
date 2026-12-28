import type { AirportRow } from './airports';
import { getAppDb } from './app-db';
import { serialWrite } from './serial-write';
import { airlineByCode } from './airlines';
import { importedFlightKey, type FlightStatusReport, parseFlightNumber, type FlightRecord, type ImportedFlightLog } from '@planar/shared';

/** Where the flight leaves from and lands, as last announced. */
export interface FlightPlaces {
  dep_terminal: string | null;
  dep_gate: string | null;
  dep_desk: string | null;
  arr_terminal: string | null;
  arr_gate: string | null;
  arr_belt: string | null;
}

/** What a provider said of the flight once it was over, or that it was cancelled. */
export interface FlightOutcome extends FlightRecord, FlightPlaces {
  /** When the cancellation was learnt (ms); such a flight is not in the logbook. */
  cancelled_at: number | null;
  registration: string | null;
  /** Provider of the real times ("aerodatabox"…). */
  record_source: string | null;
}

export const NO_OUTCOME: FlightOutcome = {
  cancelled_at: null,
  registration: null,
  dep_scheduled_at: null,
  dep_actual_at: null,
  arr_scheduled_at: null,
  arr_actual_at: null,
  record_source: null,
  dep_terminal: null,
  dep_gate: null,
  dep_desk: null,
  arr_terminal: null,
  arr_gate: null,
  arr_belt: null,
};

const PLACES = ['dep_terminal', 'dep_gate', 'dep_desk', 'arr_terminal', 'arr_gate', 'arr_belt'] as const satisfies readonly (keyof FlightPlaces)[];

export const flightPlacesOf = ({ departure, arrival }: FlightStatusReport): FlightPlaces => ({
  dep_terminal: departure.terminal ?? null,
  dep_gate: departure.gate ?? null,
  dep_desk: departure.checkInDesk ?? null,
  arr_terminal: arrival.terminal ?? null,
  arr_gate: arrival.gate ?? null,
  arr_belt: arrival.baggageBelt ?? null,
});

export interface FlightRow extends FlightOutcome {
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
  airline_name: string | null;
  aircraft_type: string | null;
  duration_min: number | null;
  departure_at: number | null;
  external_key: string | null;
  /** What the user wrote about the trip. */
  note: string | null;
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

/** Airline behind a carrier code; subsidiaries count as their brand ("U2 1744" is easyJet Europe's "EC 1744"). */
export async function carrierIdentity(carrier: string | null | undefined): Promise<string | null> {
  const code = carrier?.trim().toUpperCase();
  if (!code) return null;
  const airline = await airlineByCode(code);
  return airline?.brand ?? airline?.icao ?? code;
}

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
  notifyChange();
}

/** Add a row from a local diary file; legs already in the app (same day, route and number) are ignored. */
export async function importLoggedFlight(flight: ImportedFlightLog, departure: AirportRow, arrival: AirportRow): Promise<boolean> {
  const db = await getAppDb();
  const parsed = parseFlightNumber(flight.flightNumber ?? '');
  const carrier = parsed?.carrier ?? null;
  const number = parsed?.number ?? flight.flightNumber?.trim().toUpperCase() ?? null;
  const key = importedFlightKey(flight, departure.ident, arrival.ident);
  // The same leg may have different stored carrier alphabets in this app and in a diary export
  // ("U2 6806" and Flighty's "EZY 6806"). Normalize each carrier through the offline catalogue.
  const sameRoute = await db.getAllAsync<{ carrier: string | null; number: string | null }>(
    `SELECT carrier, number FROM flights
      WHERE departure_date = ? AND dep_ident = ? AND arr_ident = ?`,
    [flight.departureDate, departure.ident, arrival.ident],
  );
  const importedCarrier = await carrierIdentity(carrier);
  const duplicate = await Promise.all(sameRoute.map(async (candidate) => {
    const candidateNumber = candidate.number?.trim().toUpperCase() ?? null;
    if (number && candidateNumber && number !== candidateNumber) return false;
    if (!number || !candidateNumber) return true;
    const candidateCarrier = await carrierIdentity(candidate.carrier);
    return !importedCarrier || !candidateCarrier || importedCarrier === candidateCarrier;
  }));
  if (duplicate.some(Boolean)) return false;
  const result = await db.runAsync(
    `INSERT OR IGNORE INTO flights (id, carrier, number, departure_date,
       dep_ident, dep_code, dep_name, dep_lat, dep_lon,
       arr_ident, arr_code, arr_name, arr_lat, arr_lon, seat, source, created_at, updated_at,
       airline_name, aircraft_type, duration_min, departure_at, external_key)
     VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      carrier, number, flight.departureDate,
      departure.ident, airportCode(departure), departure.name, departure.lat, departure.lon,
      arrival.ident, airportCode(arrival), arrival.name, arrival.lat, arrival.lon,
      flight.seat, `import:${flight.source}`, Date.now(), Date.now(), flight.airline,
      flight.aircraftType, flight.durationMinutes, flight.departureAt, key,
    ],
  );
  if (result.changes > 0) notifyChange();
  return result.changes > 0;
}

export async function listImportedFlights(): Promise<FlightRow[]> {
  const db = await getAppDb();
  return db.getAllAsync<FlightRow>("SELECT * FROM flights WHERE source LIKE 'import:%' ORDER BY departure_date, created_at");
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

/** Finds a planned flight from the number and local departure date in a watch notification. */
export async function findFlightByNumberDate(number: string, date: string): Promise<FlightRow | null> {
  const db = await getAppDb();
  const normalized = number.replace(/\s+/g, '').toUpperCase();
  return db.getFirstAsync<FlightRow>(
    `SELECT * FROM flights
      WHERE upper(coalesce(carrier, '') || coalesce(number, '')) = ? AND departure_date = ?
      ORDER BY created_at DESC LIMIT 1`,
    [normalized, date],
  );
}

export async function deleteFlight(id: string): Promise<void> {
  const db = await getAppDb();
  let photos: string[] = [];
  await serialWrite(() => db.withTransactionAsync(async () => {
    const flight = await db.getFirstAsync<{ id: string }>('SELECT id FROM flights WHERE id = ?', [id]);
    if (!flight) return;
    photos = (await db.getAllAsync<{ file: string }>('SELECT file FROM flight_photos WHERE flight_id = ?', [id])).map(({ file }) => file);
    await db.runAsync(
      `INSERT INTO backup_deletion_queue (kind, record_id, queued_at) VALUES ('flight', ?, ?)
       ON CONFLICT(kind, record_id) DO UPDATE SET queued_at = MAX(excluded.queued_at, backup_deletion_queue.queued_at + 1)`,
      [id, Date.now()],
    );
    await db.runAsync("DELETE FROM backup_record_state WHERE kind = 'flight' AND record_id = ?", [id]);
    await db.runAsync('DELETE FROM flights WHERE id = ?', [id]);
    // The path fetched for this flight goes with it; one the user recorded stays in the logbook.
    const path = `flown-${id}`;
    if (!(await db.getFirstAsync('SELECT 1 FROM tracks WHERE id = ?', [path]))) return;
    await db.runAsync(
      `INSERT INTO backup_deletion_queue (kind, record_id, queued_at) VALUES ('track', ?, ?)
       ON CONFLICT(kind, record_id) DO UPDATE SET queued_at = MAX(excluded.queued_at, backup_deletion_queue.queued_at + 1)`,
      [path, Date.now()],
    );
    await db.runAsync("DELETE FROM backup_record_state WHERE kind = 'track' AND record_id = ?", [path]);
    await db.runAsync('DELETE FROM tracks WHERE id = ?', [path]);
  }));
  if (photos.length) void import('@/flights/photos').then(({ deletePhotoFiles }) => deletePhotoFiles(photos)).catch(() => undefined);
  notifyChange();
}

/** Local flight rows in bounded, stable-ID pages for backup. */
export async function listFlightsForBackup(after: string | null, limit = 200): Promise<FlightRow[]> {
  const db = await getAppDb();
  if (after === null) return db.getAllAsync<FlightRow>('SELECT * FROM flights ORDER BY id LIMIT ?', [limit]);
  return db.getAllAsync<FlightRow>('SELECT * FROM flights WHERE id > ? ORDER BY id LIMIT ?', [after, limit]);
}

export async function listFlightIdentities(): Promise<{ id: string; external_key: string | null }[]> {
  const db = await getAppDb();
  return db.getAllAsync('SELECT id, external_key FROM flights');
}

/** Insert validated server rows without replacing any local flight. */
export async function insertRestoredFlights(rows: readonly Record<string, unknown>[]): Promise<FlightRow[]> {
  if (!rows.length) return [];
  const db = await getAppDb();
  const columns = [
    'id', 'carrier', 'number', 'departure_date', 'dep_ident', 'dep_code', 'dep_name', 'dep_lat', 'dep_lon',
    'arr_ident', 'arr_code', 'arr_name', 'arr_lat', 'arr_lon', 'seat', 'source', 'created_at', 'updated_at',
    'airline_name', 'aircraft_type', 'duration_min', 'departure_at', 'external_key',
    'cancelled_at', 'registration', 'dep_scheduled_at', 'dep_actual_at', 'arr_scheduled_at', 'arr_actual_at', 'record_source',
    ...PLACES, 'note',
  ] as const;
  const inserted: FlightRow[] = [];
  await serialWrite(() => db.withTransactionAsync(async () => {
    const statement = await db.prepareAsync(
      `INSERT OR IGNORE INTO flights (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
    );
    try {
      for (const row of rows) {
        const result = await statement.executeAsync(columns.map((column) => (row[column] ?? null) as string | number | null));
        if (result.changes > 0) inserted.push(row as unknown as FlightRow);
      }
    } finally {
      await statement.finalizeAsync();
    }
  }));
  if (inserted.length) notifyChange();
  return inserted;
}

/** The flight to follow in the In flight tab: the nearest upcoming one, today first. */
export async function nextFlight(today: string): Promise<FlightRow | null> {
  const db = await getAppDb();
  return db.getFirstAsync<FlightRow>(
    'SELECT * FROM flights WHERE departure_date >= ? AND cancelled_at IS NULL ORDER BY departure_date, created_at LIMIT 1',
    [today],
  );
}

/** `at` null: the flight operates after all. */
export async function setFlightCancelled(id: string, at: number | null): Promise<void> {
  const db = await getAppDb();
  await serialWrite(() => db.runAsync('UPDATE flights SET cancelled_at = ?, updated_at = ? WHERE id = ?', [at, Date.now(), id]));
  notifyChange();
}

/** Real times and aircraft of a finished flight. What the user or a diary gave for the type is kept. */
export async function saveFlightRecord(id: string, record: Omit<FlightOutcome, 'cancelled_at' | keyof FlightPlaces> & { aircraft_type: string | null }): Promise<void> {
  const db = await getAppDb();
  await serialWrite(() =>
    db.runAsync(
      `UPDATE flights SET dep_scheduled_at = ?, dep_actual_at = ?, arr_scheduled_at = ?, arr_actual_at = ?,
              registration = coalesce(?, registration), record_source = ?, aircraft_type = coalesce(aircraft_type, ?), updated_at = ?
        WHERE id = ?`,
      [record.dep_scheduled_at, record.dep_actual_at, record.arr_scheduled_at, record.arr_actual_at, record.registration, record.record_source, record.aircraft_type, Date.now(), id],
    ),
  );
  notifyChange();
}

/** Keeps the places announced for a flight. One that a provider stops giving stays: they often drop it after landing. */
export async function saveFlightPlaces(id: string, places: FlightPlaces): Promise<void> {
  const known = PLACES.filter((place) => places[place] !== null);
  if (!known.length) return;
  const db = await getAppDb();
  const values = known.map((place) => places[place]);
  const { changes } = await serialWrite(() =>
    db.runAsync(
      `UPDATE flights SET ${known.map((place) => `${place} = ?`).join(', ')}, updated_at = ?
        WHERE id = ? AND (${known.map((place) => `${place} IS NOT ?`).join(' OR ')})`,
      [...values, Date.now(), id, ...values],
    ),
  );
  if (changes) notifyChange();
}

export async function saveFlightNote(id: string, text: string): Promise<void> {
  const db = await getAppDb();
  const note = text.trim() || null;
  const { changes } = await serialWrite(() => db.runAsync('UPDATE flights SET note = ?, updated_at = ? WHERE id = ? AND note IS NOT ?', [note, Date.now(), id, note]));
  if (changes) notifyChange();
}

/** Earlier flights on the aircraft with this registration, the last one first. */
export async function earlierFlightsOn(registration: string, flight: Pick<FlightRow, 'id' | 'departure_date' | 'departure_at'>): Promise<FlightRow[]> {
  const db = await getAppDb();
  const rows = await db.getAllAsync<FlightRow>(
    `SELECT * FROM flights
      WHERE replace(upper(registration), '-', '') = ? AND id <> ? AND cancelled_at IS NULL AND departure_date <= ?
      ORDER BY departure_date DESC, coalesce(departure_at, dep_scheduled_at) DESC`,
    [registration.toUpperCase().replaceAll('-', ''), flight.id, flight.departure_date],
  );
  // On the same day, only a flight known to have left before.
  const at = flight.departure_at;
  return rows.filter((row) => {
    const other = row.departure_at ?? row.dep_scheduled_at;
    return row.departure_date < flight.departure_date || (at !== null && other !== null && other < at);
  });
}

/** The instance and the friends who follow these flights are brought up to date. */
function notifyChange(): void {
  void import('@/friends/sync').then(({ requestFriendsSync }) => requestFriendsSync()).catch(() => undefined);
  void import('@/backup/sync').then(({ requestAutomaticBackupSync }) => requestAutomaticBackupSync()).catch(() => undefined);
}
