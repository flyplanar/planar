/**
 * The app's own database (flights, tracks…). Migrations are forward-only and keyed on
 * PRAGMA user_version. Accessed through a module-level promise so the background location
 * task can use it outside React.
 */
import * as SQLite from 'expo-sqlite';

const DB_NAME = 'planar.db';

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
  // v3 (J5): cached summary of an ended track (JSON of @planar/stats TrackSummary), and whether
  // it came from the simulator.
  `ALTER TABLE tracks ADD COLUMN summary TEXT;
   ALTER TABLE tracks ADD COLUMN simulated INTEGER NOT NULL DEFAULT 0;`,
  // v4 (J3): last flight status fetched from the user's provider (JSON of FlightStatusReport).
  `CREATE TABLE flight_status (
     flight_id TEXT PRIMARY KEY REFERENCES flights(id) ON DELETE CASCADE,
     json TEXT NOT NULL,
     fetched_at INTEGER NOT NULL
   );`,
];

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  if (version > MIGRATIONS.length) {
    throw new Error(`database version ${version} is newer than this app (${MIGRATIONS.length})`);
  }
  while (version < MIGRATIONS.length) {
    const sql = MIGRATIONS[version]!;
    await db.withTransactionAsync(async () => {
      await db.execAsync(sql);
      await db.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
    version++;
  }
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | undefined;

export function getAppDb(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync(DB_NAME);
    await migrate(db);
    return db;
  })().catch((e: unknown) => {
    dbPromise = undefined;
    throw e;
  });
  return dbPromise;
}
