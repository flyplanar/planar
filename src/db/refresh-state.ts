/** When this phone last asked about each flight: requests are the user's quota, also across launches. */
import { getAppDb } from './app-db';
import { serialWrite } from './serial-write';

/** Last request about a flight (the user's or a friend's), answered or not. */
export async function lastStatusAttempt(flightId: string): Promise<number> {
  const db = await getAppDb();
  return (await db.getFirstAsync<{ at: number }>('SELECT at FROM status_attempts WHERE flight_id = ?', [flightId]))?.at ?? 0;
}

export async function noteStatusAttempt(flightId: string): Promise<void> {
  const db = await getAppDb();
  await serialWrite(() => db.runAsync('INSERT OR REPLACE INTO status_attempts (flight_id, at) VALUES (?, ?)', [flightId, Date.now()]));
}

/** Attempts older than the longest refresh interval no longer matter. */
export async function purgeStatusAttempts(): Promise<void> {
  const db = await getAppDb();
  await serialWrite(() => db.runAsync('DELETE FROM status_attempts WHERE at < ?', [Date.now() - 8 * 86_400_000]));
}

export interface HistoryState {
  tries: number;
  next_at: number | null;
}

export async function historyState(flightId: string): Promise<HistoryState | null> {
  const db = await getAppDb();
  return db.getFirstAsync<HistoryState>('SELECT tries, next_at FROM flight_history_state WHERE flight_id = ?', [flightId]);
}

export async function setHistoryState(flightId: string, state: HistoryState): Promise<void> {
  const db = await getAppDb();
  // From the flight's row: it may have been deleted while its provider was answering.
  await serialWrite(() =>
    db.runAsync('INSERT OR REPLACE INTO flight_history_state (flight_id, tries, next_at) SELECT id, ?, ? FROM flights WHERE id = ?', [state.tries, state.next_at, flightId]),
  );
}

/** A new key may know flights the others did not: those still without real times are asked about again. */
export async function retryUnknownHistory(): Promise<void> {
  const db = await getAppDb();
  await serialWrite(() =>
    db.runAsync('DELETE FROM flight_history_state WHERE flight_id IN (SELECT id FROM flights WHERE dep_actual_at IS NULL AND arr_actual_at IS NULL)'),
  );
}
