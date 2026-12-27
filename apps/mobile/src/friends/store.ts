/** Friends, what is shared with them and what they share, on this phone only. */
import type { FlightStatusReport } from '@planar/shared';
import { getAirportByCode, type AirportRow } from '@/db/airports';
import { getAppDb } from '@/db/app-db';
import { STATUS_MAX_AGE_MS } from '@/db/flight-status';
import { airportCode, NO_OUTCOME, type FlightRow } from '@/db/flights';
import { serialWrite } from '@/db/serial-write';
import { flightKeys, type SharedFlight, type Slot } from './protocol';

export type ShareState = 'invited' | 'joined' | 'expired' | 'lost';

export interface ShareRow {
  friend_id: string;
  space: string;
  relay: string;
  state: ShareState;
  /** SHA-256 of the friend's token, to put the share back should the relay lose it. */
  reader: string | null;
  invite_expires_at: number | null;
  history_revision: number;
  history_hash: string | null;
  upcoming_revision: number;
  upcoming_hash: string | null;
  confirmed_at: number;
}

export interface FollowRow {
  friend_id: string;
  space: string;
  relay: string;
  history_revision: number;
  upcoming_revision: number;
  /** Last time the relay confirmed that the share still exists. */
  confirmed_at: number;
}

export interface FriendRow {
  id: string;
  name: string;
  created_at: number;
  /** The friend ended it: their flights are already erased, only the name is left. */
  ended_at: number | null;
}

export interface Friend extends FriendRow {
  share: ShareRow | null;
  follow: FollowRow | null;
}

/** A flight of a friend, with the same fields as the user's own so that the same components show it. */
export interface FriendFlight extends FlightRow {
  friendId: string;
  key: string;
  slot: Slot;
}

export async function listFriends(): Promise<Friend[]> {
  const db = await getAppDb();
  const [friends, shares, follows] = await Promise.all([
    db.getAllAsync<FriendRow>('SELECT * FROM friends ORDER BY name COLLATE NOCASE, created_at'),
    db.getAllAsync<ShareRow>('SELECT * FROM friend_shares'),
    db.getAllAsync<FollowRow>('SELECT * FROM friend_follows'),
  ]);
  return friends.map((friend) => ({
    ...friend,
    share: shares.find((s) => s.friend_id === friend.id) ?? null,
    follow: follows.find((f) => f.friend_id === friend.id) ?? null,
  }));
}

export async function pendingClosings(): Promise<string[]> {
  const db = await getAppDb();
  return (await db.getAllAsync<{ space: string }>('SELECT space FROM friend_closings ORDER BY queued_at')).map((row) => row.space);
}

/** Nothing to exchange with any relay: the app then contacts none. */
export async function hasFriendWork(): Promise<boolean> {
  const db = await getAppDb();
  const row = await db.getFirstAsync<{ found: number }>(
    'SELECT EXISTS (SELECT 1 FROM friend_shares) OR EXISTS (SELECT 1 FROM friend_follows) OR EXISTS (SELECT 1 FROM friend_closings) AS found',
  );
  return !!row?.found;
}

const write = (task: (db: Awaited<ReturnType<typeof getAppDb>>) => Promise<void>): Promise<void> =>
  serialWrite(async () => {
    const db = await getAppDb();
    await db.withTransactionAsync(() => task(db));
  });

const NEW_FRIEND = 'INSERT OR IGNORE INTO friends (id, name, created_at) VALUES (?, ?, ?)';

export const insertShare = (friend: { id: string; name: string }, share: Pick<ShareRow, 'space' | 'relay' | 'invite_expires_at'>): Promise<void> =>
  write(async (db) => {
    await db.runAsync(NEW_FRIEND, [friend.id, friend.name, Date.now()]);
    await db.runAsync('UPDATE friends SET ended_at = NULL WHERE id = ?', [friend.id]);
    await db.runAsync(
      `INSERT OR REPLACE INTO friend_shares (friend_id, space, relay, state, invite_expires_at, confirmed_at) VALUES (?, ?, ?, 'invited', ?, ?)`,
      [friend.id, share.space, share.relay, share.invite_expires_at, Date.now()],
    );
  });

export const insertFollow = (friend: { id: string; name: string }, follow: Pick<FollowRow, 'space' | 'relay'>): Promise<void> =>
  write(async (db) => {
    await db.runAsync(NEW_FRIEND, [friend.id, friend.name, Date.now()]);
    await db.runAsync('UPDATE friends SET ended_at = NULL WHERE id = ?', [friend.id]);
    await db.runAsync('INSERT OR REPLACE INTO friend_follows (friend_id, space, relay, confirmed_at) VALUES (?, ?, ?, ?)', [
      friend.id, follow.space, follow.relay, Date.now(),
    ]);
  });

export async function updateShare(space: string, changes: Partial<Omit<ShareRow, 'friend_id' | 'space' | 'relay'>>): Promise<void> {
  const columns = Object.keys(changes) as (keyof typeof changes)[];
  if (!columns.length) return;
  await write(async (db) => {
    await db.runAsync(`UPDATE friend_shares SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE space = ?`, [...columns.map((c) => changes[c] ?? null), space]);
  });
}

export async function confirmFollow(space: string): Promise<void> {
  const db = await getAppDb();
  await serialWrite(() => db.runAsync('UPDATE friend_follows SET confirmed_at = ? WHERE space = ?', [Date.now(), space]));
}

/** Replaces one packet's flights. Does nothing when the friend was removed meanwhile. */
export const saveFriendFlights = (follow: FollowRow, slot: Slot, revision: number, flights: readonly SharedFlight[]): Promise<void> =>
  write(async (db) => {
    const column = slot === 'history' ? 'history_revision' : 'upcoming_revision';
    const changed = await db.runAsync(`UPDATE friend_follows SET ${column} = ? WHERE space = ? AND ${column} < ?`, [revision, follow.space, revision]);
    if (!changed.changes) return;
    await db.runAsync('DELETE FROM friend_flights WHERE friend_id = ? AND slot = ?', [follow.friend_id, slot]);
    const keys = flightKeys(flights);
    const statement = await db.prepareAsync(
      `INSERT INTO friend_flights (friend_id, slot, flight_key, departure_date, carrier, number, dep_ident, arr_ident, departure_at, duration_min)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    try {
      for (const [i, f] of flights.entries()) {
        await statement.executeAsync([follow.friend_id, slot, keys[i]!, f.date, f.carrier, f.number, f.from, f.to, f.departureAt, f.durationMin]);
      }
    } finally {
      await statement.finalizeAsync();
    }
    await db.runAsync(
      'DELETE FROM friend_flight_status WHERE friend_id = ? AND flight_key NOT IN (SELECT flight_key FROM friend_flights WHERE friend_id = ?)',
      [follow.friend_id, follow.friend_id],
    );
  });

/**
 * No news from the relay for too long: what the friend shared leaves this phone, but the friendship
 * stays. Going back one revision lets the last packets be read again if the share still exists.
 */
export const forgetStaleFlights = (friendId: string): Promise<void> =>
  write(async (db) => {
    const erased = await db.runAsync('DELETE FROM friend_flights WHERE friend_id = ?', [friendId]);
    if (!erased.changes) return;
    await db.runAsync('DELETE FROM friend_flight_status WHERE friend_id = ?', [friendId]);
    await db.runAsync(
      'UPDATE friend_follows SET history_revision = max(history_revision - 1, 0), upcoming_revision = max(upcoming_revision - 1, 0) WHERE friend_id = ?',
      [friendId],
    );
  });

const QUEUE = 'INSERT OR IGNORE INTO friend_closings (space, queued_at) VALUES (?, ?)';

export const queueClosing = (space: string): Promise<void> => write(async (db) => void (await db.runAsync(QUEUE, [space, Date.now()])));

/**
 * This phone lost the key of what a friend shares: their flights go. The user's own share stays, as
 * its key is probably lost too: the friend still reads it, and the user must be told.
 */
export const forgetFollow = (friendId: string): Promise<void> =>
  write(async (db) => {
    for (const table of ['friend_follows', 'friend_flights', 'friend_flight_status']) await db.runAsync(`DELETE FROM ${table} WHERE friend_id = ?`, [friendId]);
    await db.runAsync('UPDATE friends SET ended_at = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM friend_shares WHERE friend_id = ?)', [Date.now(), friendId, friendId]);
  });

/** Forgets one share, and queues its end on the relay. */
export const dropShare = (space: string): Promise<void> =>
  write(async (db) => {
    await db.runAsync(QUEUE, [space, Date.now()]);
    await db.runAsync('DELETE FROM friend_shares WHERE space = ?', [space]);
  });

/**
 * Ends both directions of a friendship: everything the friend shared leaves this phone now, and the
 * relay is told as soon as it answers. `ended`: the friend did it, so their name stays to say so.
 */
export const endFriendship = (friendId: string, ended = false): Promise<void> =>
  write(async (db) => {
    const now = Date.now();
    await db.runAsync(
      `INSERT OR IGNORE INTO friend_closings (space, queued_at)
       SELECT space, ? FROM friend_shares WHERE friend_id = ? UNION SELECT space, ? FROM friend_follows WHERE friend_id = ?`,
      [now, friendId, now, friendId],
    );
    if (!ended) return void (await db.runAsync('DELETE FROM friends WHERE id = ?', [friendId]));
    for (const table of ['friend_shares', 'friend_follows', 'friend_flights', 'friend_flight_status']) {
      await db.runAsync(`DELETE FROM ${table} WHERE friend_id = ?`, [friendId]);
    }
    await db.runAsync('UPDATE friends SET ended_at = ? WHERE id = ?', [now, friendId]);
  });

export async function closingDone(space: string): Promise<void> {
  const db = await getAppDb();
  await serialWrite(() => db.runAsync('DELETE FROM friend_closings WHERE space = ?', [space]));
}

export async function renameFriend(id: string, name: string): Promise<void> {
  const db = await getAppDb();
  await serialWrite(() => db.runAsync('UPDATE friends SET name = ? WHERE id = ?', [name, id]));
}

// The user's own flights, as friends receive them.

export async function isFlightPrivate(flightId: string): Promise<boolean> {
  const db = await getAppDb();
  return (await db.getFirstAsync('SELECT 1 FROM private_flights WHERE flight_id = ?', [flightId])) !== null;
}

export async function setFlightPrivate(flightId: string, on: boolean): Promise<void> {
  const db = await getAppDb();
  await serialWrite(() => db.runAsync(on ? 'INSERT OR IGNORE INTO private_flights (flight_id) VALUES (?)' : 'DELETE FROM private_flights WHERE flight_id = ?', [flightId]));
}

/** `before`: first date of the "upcoming" packet, earlier flights being history. */
export async function flightsToShare(before: string): Promise<Record<Slot, SharedFlight[]>> {
  const db = await getAppDb();
  // Named columns: a field added to flights later is not shared by accident.
  // A cancelled flight stays among the upcoming ones, whose status friends ask for, then disappears.
  const rows = await db.getAllAsync<Pick<FlightRow, 'departure_date' | 'carrier' | 'number' | 'dep_ident' | 'arr_ident' | 'departure_at' | 'duration_min'>>(
    `SELECT departure_date, carrier, number, dep_ident, arr_ident, departure_at, duration_min FROM flights
      WHERE id NOT IN (SELECT flight_id FROM private_flights) AND (cancelled_at IS NULL OR departure_date >= ?)`,
    [before],
  );
  const result: Record<Slot, SharedFlight[]> = { history: [], upcoming: [] };
  for (const row of rows) {
    result[row.departure_date < before ? 'history' : 'upcoming'].push({
      date: row.departure_date,
      carrier: row.carrier,
      number: row.number,
      from: row.dep_ident,
      to: row.arr_ident,
      departureAt: row.departure_at,
      durationMin: row.duration_min,
    });
  }
  return result;
}

// Friends' flights.

const airports = new Map<string, Promise<AirportRow | null>>();
function airport(ident: string): Promise<AirportRow | null> {
  let found = airports.get(ident);
  if (!found) {
    found = getAirportByCode(ident);
    airports.set(ident, found);
    found.catch(() => airports.delete(ident));
  }
  return found;
}

interface FriendFlightRow {
  friend_id: string;
  slot: Slot;
  flight_key: string;
  departure_date: string;
  carrier: string | null;
  number: string | null;
  dep_ident: string;
  arr_ident: string;
  departure_at: number | null;
  duration_min: number | null;
}

/** Flights of one friend or of all, soonest first. A flight to an airport this phone does not know is left out. */
export async function listFriendFlights(filter: { friendId?: string; from?: string } = {}): Promise<FriendFlight[]> {
  const db = await getAppDb();
  const rows = await db.getAllAsync<FriendFlightRow>(
    `SELECT * FROM friend_flights WHERE friend_id = coalesce(?, friend_id) AND departure_date >= ?
      ORDER BY departure_date, departure_at IS NULL, departure_at`,
    [filter.friendId ?? null, filter.from ?? ''],
  );
  const flights = await Promise.all(
    rows.map(async (row): Promise<FriendFlight | null> => {
      const [from, to] = await Promise.all([airport(row.dep_ident), airport(row.arr_ident)]);
      if (!from || !to) return null;
      return {
        id: `${row.friend_id}:${row.flight_key}`,
        friendId: row.friend_id,
        key: row.flight_key,
        slot: row.slot,
        carrier: row.carrier,
        number: row.number,
        departure_date: row.departure_date,
        dep_ident: from.ident,
        dep_code: airportCode(from),
        dep_name: from.name,
        dep_lat: from.lat,
        dep_lon: from.lon,
        arr_ident: to.ident,
        arr_code: airportCode(to),
        arr_name: to.name,
        arr_lat: to.lat,
        arr_lon: to.lon,
        departure_at: row.departure_at,
        duration_min: row.duration_min,
        seat: null,
        source: 'friend',
        created_at: 0,
        updated_at: 0,
        airline_name: null,
        aircraft_type: null,
        external_key: null,
        note: null,
        ...NO_OUTCOME,
      };
    }),
  );
  // For a moment, a flight that just moved to the history can be in both packets.
  const byId = new Map<string, FriendFlight>();
  for (const flight of flights) if (flight && (flight.slot === 'upcoming' || !byId.has(flight.id))) byId.set(flight.id, flight);
  return [...byId.values()];
}

export async function friendFlightStatuses(): Promise<Record<string, FlightStatusReport>> {
  const db = await getAppDb();
  const rows = await db.getAllAsync<{ id: string; json: string }>(
    `SELECT friend_id || ':' || flight_key AS id, json FROM friend_flight_status WHERE fetched_at >= ?`,
    [Date.now() - STATUS_MAX_AGE_MS],
  );
  return Object.fromEntries(rows.map(({ id, json }) => [id, JSON.parse(json) as FlightStatusReport]));
}

export async function saveFriendFlightStatus(flight: FriendFlight, report: FlightStatusReport): Promise<void> {
  const db = await getAppDb();
  // Only for a flight still shared: the answer may arrive after the friendship ended.
  await serialWrite(() =>
    db.runAsync(
      `INSERT OR REPLACE INTO friend_flight_status (friend_id, flight_key, json, fetched_at)
       SELECT friend_id, flight_key, ?, ? FROM friend_flights WHERE friend_id = ? AND flight_key = ? LIMIT 1`,
      [JSON.stringify(report), report.fetchedAt, flight.friendId, flight.key],
    ),
  );
}

export async function purgeFriendStatuses(): Promise<void> {
  const db = await getAppDb();
  await serialWrite(() => db.runAsync('DELETE FROM friend_flight_status WHERE fetched_at < ?', [Date.now() - STATUS_MAX_AGE_MS]));
}

/** Everything but the queue of shares to end, which holds no personal data and must still reach the relay. */
export const eraseFriends = (): Promise<void> =>
  write(async (db) => {
    const now = Date.now();
    await db.runAsync(
      'INSERT OR IGNORE INTO friend_closings (space, queued_at) SELECT space, ? FROM friend_shares UNION SELECT space, ? FROM friend_follows',
      [now, now],
    );
    await db.execAsync('DELETE FROM friends; DELETE FROM private_flights;');
  });
