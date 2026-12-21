/** App database. The shared open promise is safe for the background location task too. */
import * as SQLite from 'expo-sqlite';
import { DB_NAME, migrateAppDatabase } from './migrations';

let dbPromise: Promise<SQLite.SQLiteDatabase> | undefined;

export function getAppDb(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync(DB_NAME);
    await migrateAppDatabase(db);
    return db;
  })().catch((e: unknown) => {
    dbPromise = undefined;
    throw e;
  });
  return dbPromise;
}
