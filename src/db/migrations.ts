/** App database schema, keyed by SQLite's persistent PRAGMA user_version. */
export const DB_NAME = 'planar.db';

/** Each entry migrates from version i to i + 1. Never edit a shipped migration: append. */
export const MIGRATIONS: readonly string[] = [
  `CREATE TABLE tracks (
     id TEXT PRIMARY KEY NOT NULL,
     flight_id TEXT,
     started_at INTEGER NOT NULL,
     ended_at INTEGER
   );
   CREATE TABLE track_points (
     track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
     t INTEGER NOT NULL,
     lat REAL NOT NULL,
     lon REAL NOT NULL,
     alt_gnss_m REAL,
     ground_speed_mps REAL,
     track_deg REAL,
     vertical_speed_mps REAL,
     pressure_hpa REAL,
     h_accuracy_m REAL,
     source TEXT NOT NULL,
     phase TEXT NOT NULL,
     PRIMARY KEY (track_id, t)
   ) WITHOUT ROWID;`,
  // v2 (J1c): manually added flights and their offline map packs. Airport coordinates are
  // copied into the flight so its route stays drawable whatever the airport database becomes.
  `CREATE TABLE flights (
     id TEXT PRIMARY KEY NOT NULL,
     carrier TEXT,
     number TEXT,
     departure_date TEXT NOT NULL,
     dep_ident TEXT NOT NULL,
     dep_code TEXT NOT NULL,
     dep_name TEXT NOT NULL,
     dep_lat REAL NOT NULL,
     dep_lon REAL NOT NULL,
     arr_ident TEXT NOT NULL,
     arr_code TEXT NOT NULL,
     arr_name TEXT NOT NULL,
     arr_lat REAL NOT NULL,
     arr_lon REAL NOT NULL,
     seat TEXT,
     source TEXT NOT NULL DEFAULT 'manual',
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX flights_by_date ON flights (departure_date);
   CREATE TABLE packs (
     id TEXT PRIMARY KEY NOT NULL,
     flight_id TEXT REFERENCES flights(id) ON DELETE CASCADE,
     kind TEXT NOT NULL,
     file TEXT NOT NULL,
     bytes INTEGER NOT NULL,
     level TEXT,
     data_tag TEXT NOT NULL,
     created_at INTEGER NOT NULL
   );
   CREATE INDEX packs_by_flight ON packs (flight_id);`,
  // v3 (J5): cached summary of an ended track and whether it came from the simulator.
  `ALTER TABLE tracks ADD COLUMN summary TEXT;
   ALTER TABLE tracks ADD COLUMN simulated INTEGER NOT NULL DEFAULT 0;`,
  // v4 (J3): last flight status fetched from the user's provider.
  `CREATE TABLE flight_status (
     flight_id TEXT PRIMARY KEY REFERENCES flights(id) ON DELETE CASCADE,
     json TEXT NOT NULL,
     fetched_at INTEGER NOT NULL
   );`,
  // v5 (J2): coarse battery snapshots for the local per-track drain estimate.
  `CREATE TABLE track_battery_samples (
     track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
     t INTEGER NOT NULL,
     level REAL NOT NULL,
     charging INTEGER NOT NULL,
     PRIMARY KEY (track_id, t)
   ) WITHOUT ROWID;`,
  // v6 (J5): user-imported flight diary fields, kept with the manual flight rows without geometry.
  `ALTER TABLE flights ADD COLUMN airline_name TEXT;
   ALTER TABLE flights ADD COLUMN aircraft_type TEXT;
   ALTER TABLE flights ADD COLUMN duration_min INTEGER;
   ALTER TABLE flights ADD COLUMN departure_at INTEGER;
   ALTER TABLE flights ADD COLUMN external_key TEXT;
   CREATE UNIQUE INDEX flights_external_key ON flights (external_key) WHERE external_key IS NOT NULL;`,
  // v7 (J6): indexes for logbook lists and notification lookup.
  `DROP INDEX flights_by_date;
   CREATE INDEX flights_by_date_created ON flights (departure_date, created_at);
   CREATE INDEX flights_by_source_date ON flights (source COLLATE NOCASE, departure_date, created_at);
   CREATE INDEX flights_by_number_date ON flights (
     upper(coalesce(carrier, '') || coalesce(number, '')), departure_date, created_at DESC
   );
   CREATE INDEX tracks_ended_by_started_at ON tracks (started_at DESC) WHERE ended_at IS NOT NULL;`,
  // v8: revisions, instance identity and durable user-requested backup deletions.
  `CREATE TABLE backup_record_state (
     kind TEXT NOT NULL CHECK (kind IN ('flight', 'track')),
     record_id TEXT NOT NULL,
     revision TEXT NOT NULL,
     fingerprint TEXT NOT NULL,
     PRIMARY KEY (kind, record_id)
   ) WITHOUT ROWID;
   CREATE TABLE backup_deletion_queue (
     kind TEXT NOT NULL CHECK (kind IN ('flight', 'track')),
     record_id TEXT NOT NULL,
     queued_at INTEGER NOT NULL,
     PRIMARY KEY (kind, record_id)
   ) WITHOUT ROWID;
   CREATE TABLE backup_meta (
     id INTEGER PRIMARY KEY CHECK (id = 1),
     instance_url TEXT,
     user_id TEXT,
     last_attempt_at INTEGER,
     last_synced_at INTEGER,
     retry_after INTEGER
   );
   INSERT INTO backup_meta (id) VALUES (1);`,
  // v9: flights shared with friends. A friend's flights live apart from the user's own, so that no
  // backup, export, widget, reminder or statistic can pick them up. Tokens and keys are in the
  // secure store, under the space they open.
  `CREATE TABLE friends (
     id TEXT PRIMARY KEY NOT NULL,
     name TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     ended_at INTEGER
   );
   CREATE TABLE friend_shares (
     friend_id TEXT PRIMARY KEY NOT NULL REFERENCES friends(id) ON DELETE CASCADE,
     space TEXT NOT NULL UNIQUE,
     relay TEXT NOT NULL,
     state TEXT NOT NULL CHECK (state IN ('invited', 'joined', 'expired', 'lost')),
     reader TEXT,
     invite_expires_at INTEGER,
     history_revision INTEGER NOT NULL DEFAULT 0,
     history_hash TEXT,
     upcoming_revision INTEGER NOT NULL DEFAULT 0,
     upcoming_hash TEXT,
     confirmed_at INTEGER NOT NULL
   );
   CREATE TABLE friend_follows (
     friend_id TEXT PRIMARY KEY NOT NULL REFERENCES friends(id) ON DELETE CASCADE,
     space TEXT NOT NULL UNIQUE,
     relay TEXT NOT NULL,
     history_revision INTEGER NOT NULL DEFAULT 0,
     upcoming_revision INTEGER NOT NULL DEFAULT 0,
     confirmed_at INTEGER NOT NULL
   );
   CREATE TABLE friend_flights (
     friend_id TEXT NOT NULL REFERENCES friends(id) ON DELETE CASCADE,
     slot TEXT NOT NULL CHECK (slot IN ('history', 'upcoming')),
     flight_key TEXT NOT NULL,
     departure_date TEXT NOT NULL,
     carrier TEXT,
     number TEXT,
     dep_ident TEXT NOT NULL,
     arr_ident TEXT NOT NULL,
     departure_at INTEGER,
     duration_min INTEGER,
     PRIMARY KEY (friend_id, slot, flight_key)
   ) WITHOUT ROWID;
   CREATE TABLE friend_flight_status (
     friend_id TEXT NOT NULL REFERENCES friends(id) ON DELETE CASCADE,
     flight_key TEXT NOT NULL,
     json TEXT NOT NULL,
     fetched_at INTEGER NOT NULL,
     PRIMARY KEY (friend_id, flight_key)
   ) WITHOUT ROWID;
   -- Spaces to end on the relay as soon as it answers.
   CREATE TABLE friend_closings (space TEXT PRIMARY KEY NOT NULL, queued_at INTEGER NOT NULL) WITHOUT ROWID;
   -- Not tied to the flight's row: a flight restored from an instance stays private.
   CREATE TABLE private_flights (flight_id TEXT PRIMARY KEY NOT NULL) WITHOUT ROWID;`,
  // v10: what really happened to a flight. A cancelled one stays out of the logbook; a finished one
  // keeps its real times, saved with it (and so on the instance) rather than in the 7-day status.
  // The two other tables only pace the requests of this phone.
  `ALTER TABLE flights ADD COLUMN cancelled_at INTEGER;
   ALTER TABLE flights ADD COLUMN registration TEXT;
   ALTER TABLE flights ADD COLUMN dep_scheduled_at INTEGER;
   ALTER TABLE flights ADD COLUMN dep_actual_at INTEGER;
   ALTER TABLE flights ADD COLUMN arr_scheduled_at INTEGER;
   ALTER TABLE flights ADD COLUMN arr_actual_at INTEGER;
   ALTER TABLE flights ADD COLUMN record_source TEXT;
   CREATE TABLE status_attempts (flight_id TEXT PRIMARY KEY NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID;
   -- next_at NULL: nothing more to ask about this flight.
   CREATE TABLE flight_history_state (
     flight_id TEXT PRIMARY KEY NOT NULL REFERENCES flights(id) ON DELETE CASCADE,
     tries INTEGER NOT NULL,
     next_at INTEGER
   ) WITHOUT ROWID;`,
  // Ask again about past flights read wrong: those left without times when their provider never closed them,
  // and the arrivals taken to the minute from the timetable, without any other real time.
  `UPDATE flights SET arr_actual_at = NULL
     WHERE dep_actual_at IS NULL AND arr_actual_at = arr_scheduled_at AND record_source = 'aerodatabox';
   DELETE FROM flight_history_state
     WHERE flight_id IN (SELECT id FROM flights WHERE dep_actual_at IS NULL AND arr_actual_at IS NULL);`,
  // v12: where a flight left from and landed, kept like its times, and what the user keeps of the trip.
  // The statuses still stored give the places of the last days. Photos are files of this phone only.
  `ALTER TABLE flights ADD COLUMN dep_terminal TEXT;
   ALTER TABLE flights ADD COLUMN dep_gate TEXT;
   ALTER TABLE flights ADD COLUMN dep_desk TEXT;
   ALTER TABLE flights ADD COLUMN arr_terminal TEXT;
   ALTER TABLE flights ADD COLUMN arr_gate TEXT;
   ALTER TABLE flights ADD COLUMN arr_belt TEXT;
   ALTER TABLE flights ADD COLUMN note TEXT;
   UPDATE flights SET (dep_terminal, dep_gate, dep_desk, arr_terminal, arr_gate, arr_belt) = (
     SELECT json_extract(json, '$.departure.terminal'), json_extract(json, '$.departure.gate'), json_extract(json, '$.departure.checkInDesk'),
            json_extract(json, '$.arrival.terminal'), json_extract(json, '$.arrival.gate'), json_extract(json, '$.arrival.baggageBelt')
       FROM flight_status WHERE flight_id = flights.id)
     WHERE id IN (SELECT flight_id FROM flight_status);
   CREATE TABLE flight_photos (
     file TEXT PRIMARY KEY NOT NULL,
     flight_id TEXT NOT NULL REFERENCES flights(id) ON DELETE CASCADE,
     width INTEGER NOT NULL,
     height INTEGER NOT NULL,
     added_at INTEGER NOT NULL
   ) WITHOUT ROWID;
   CREATE INDEX flight_photos_flight ON flight_photos(flight_id, added_at);`,
];

export interface MigrationDatabase {
  execAsync(source: string): Promise<void>;
  getFirstAsync<T>(source: string): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

export async function migrateAppDatabase(db: MigrationDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  if (!Number.isInteger(version) || version < 0) throw new Error('database has an invalid schema version');
  if (version > MIGRATIONS.length) {
    throw new Error(`database version ${version} is newer than this app (${MIGRATIONS.length})`);
  }
  while (version < MIGRATIONS.length) {
    const nextVersion = version + 1;
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]!);
      await db.execAsync(`PRAGMA user_version = ${nextVersion}`);
    });
    version = nextVersion;
  }
}
