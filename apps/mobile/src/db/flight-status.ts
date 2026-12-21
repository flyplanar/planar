import type { FlightStatusReport } from '@planar/shared';
import { getAppDb } from './app-db';

/** Provider content is kept 7 days at most (AeroDataBox terms; the strictest of the providers). */
export const STATUS_MAX_AGE_MS = 7 * 86_400_000;

export async function getFlightStatus(flightId: string): Promise<FlightStatusReport | null> {
  const db = await getAppDb();
  const row = await db.getFirstAsync<{ json: string; fetched_at: number }>('SELECT json, fetched_at FROM flight_status WHERE flight_id = ?', [flightId]);
  if (!row) return null;
  if (Date.now() - row.fetched_at > STATUS_MAX_AGE_MS) {
    await db.runAsync('DELETE FROM flight_status WHERE flight_id = ?', [flightId]);
    return null;
  }
  try {
    return JSON.parse(row.json) as FlightStatusReport;
  } catch {
    return null;
  }
}

export async function saveFlightStatus(flightId: string, report: FlightStatusReport): Promise<void> {
  const db = await getAppDb();
  await db.runAsync('INSERT OR REPLACE INTO flight_status (flight_id, json, fetched_at) VALUES (?, ?, ?)', [
    flightId,
    JSON.stringify(report),
    report.fetchedAt,
  ]);
}

/** Drop statuses past the retention limit (called at launch). */
export async function purgeOldFlightStatuses(): Promise<void> {
  const db = await getAppDb();
  await db.runAsync('DELETE FROM flight_status WHERE fetched_at < ?', [Date.now() - STATUS_MAX_AGE_MS]);
}
