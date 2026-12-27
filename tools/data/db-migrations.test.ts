import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { performance } from 'node:perf_hooks';
import { MIGRATIONS, migrateAppDatabase, type MigrationDatabase } from '../../apps/mobile/src/db/migrations.ts';

function adapter(database: DatabaseSync): MigrationDatabase {
  return {
    async execAsync(source: string) {
      database.exec(source);
    },
    async getFirstAsync<T>(source: string) {
      return (database.prepare(source).get() as T | undefined) ?? null;
    },
    async withTransactionAsync(task: () => Promise<void>) {
      database.exec('BEGIN IMMEDIATE');
      try {
        await task();
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

test('upgrades a version 1 database and keeps its recorded tracks', async () => {
  const database = new DatabaseSync(':memory:');
  try {
    database.exec(MIGRATIONS[0]!);
    database.exec(`PRAGMA user_version = 1;
      INSERT INTO tracks (id, started_at, ended_at) VALUES ('legacy-track', 100, 200);
      INSERT INTO track_points (track_id, t, lat, lon, source, phase)
      VALUES ('legacy-track', 100, 49.0, 2.0, 'gnss', 'cruise');`);

    await migrateAppDatabase(adapter(database));
    const version = database.prepare('PRAGMA user_version').get() as { user_version: number };
    const track = database.prepare('SELECT id, summary, simulated FROM tracks').get() as {
      id: string;
      summary: string | null;
      simulated: number;
    };
    assert.equal(version.user_version, MIGRATIONS.length);
    assert.deepEqual({ ...track }, { id: 'legacy-track', summary: null, simulated: 0 });
    assert.equal((database.prepare('SELECT COUNT(*) AS count FROM track_points').get() as { count: number }).count, 1);

    // Opening the same database again must not re-run ALTER TABLE or duplicate indexes.
    await migrateAppDatabase(adapter(database));
    assert.equal((database.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, MIGRATIONS.length);
  } finally {
    database.close();
  }
});

test('a new database reaches the latest version with its tables', async () => {
  const database = new DatabaseSync(':memory:');
  try {
    await migrateAppDatabase(adapter(database));
    assert.equal((database.prepare('PRAGMA user_version').get() as { user_version: number }).user_version, MIGRATIONS.length);
    const tables = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => (row as { name: string }).name);
    for (const table of ['flights', 'tracks', 'track_points', 'flight_status', 'track_battery_samples', 'packs']) assert.ok(tables.includes(table), table);
  } finally {
    database.close();
  }
});

test('an invalid or newer version is refused before anything changes', async () => {
  for (const version of [-1, 1.5, MIGRATIONS.length + 1]) {
    let transactions = 0;
    await assert.rejects(migrateAppDatabase({
      async execAsync() {},
      async getFirstAsync<T>() { return { user_version: version } as T; },
      async withTransactionAsync() { transactions++; },
    }));
    assert.equal(transactions, 0);
  }
});

test('v7 indexes improve measured flight-list scans and cover ended-track lookups', async (context) => {
  const database = new DatabaseSync(':memory:');
  try {
    for (let i = 0; i < 6; i++) {
      database.exec(MIGRATIONS[i]!);
      database.exec(`PRAGMA user_version = ${i + 1}`);
    }
    const insertFlight = database.prepare(
      "INSERT INTO flights (id, carrier, number, departure_date, dep_ident, dep_code, dep_name, dep_lat, dep_lon, arr_ident, arr_code, arr_name, arr_lat, arr_lon, source, created_at, updated_at) VALUES (?, ?, ?, ?, 'CDG', 'CDG', 'Paris', 49, 2, 'JFK', 'JFK', 'New York', 40, -74, ?, ?, ?)",
    );
    const insertTrack = database.prepare('INSERT INTO tracks (id, started_at, ended_at) VALUES (?, ?, ?)');
    database.exec('BEGIN');
    for (let i = 0; i < 60_000; i++) {
      const date = `2025-01-${String((i % 28) + 1).padStart(2, '0')}`;
      insertFlight.run(`flight-${i}`, 'AF', String(i % 999), date, i % 3 ? 'manual' : 'import:flightradar24', i, i);
      insertTrack.run(`track-${i}`, i, i % 4 ? i + 1 : null);
    }
    database.exec('COMMIT');

    const flightQuery = "SELECT id FROM flights WHERE departure_date < '2025-01-20' ORDER BY departure_date DESC, created_at DESC LIMIT 20";
    const plan = (query: string) => database
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .all()
      .map((row) => String((row as { detail: string }).detail));
    const oldPlan = plan(flightQuery);
    assert.ok(oldPlan.some((line) => line.includes('USE TEMP B-TREE')), oldPlan.join('\n'));
    const measure = () => {
      const query = database.prepare(flightQuery);
      for (let i = 0; i < 20; i++) query.all();
      const samples: number[] = [];
      for (let round = 0; round < 5; round++) {
        const start = performance.now();
        for (let i = 0; i < 100; i++) query.all();
        samples.push(performance.now() - start);
      }
      return samples.sort((left, right) => left - right)[Math.floor(samples.length / 2)]!;
    };
    const beforeMs = measure();

    await migrateAppDatabase(adapter(database));
    const newPlan = plan(flightQuery);
    assert.ok(newPlan.some((line) => line.includes('flights_by_date_created')), newPlan.join('\n'));
    assert.ok(!newPlan.some((line) => line.includes('USE TEMP B-TREE')), newPlan.join('\n'));
    const afterMs = measure();

    const endedTrackPlan = plan('SELECT id FROM tracks WHERE ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 20');
    assert.ok(endedTrackPlan.some((line) => line.includes('tracks_ended_by_started_at')), endedTrackPlan.join('\n'));
    assert.ok(!endedTrackPlan.some((line) => line.includes('USE TEMP B-TREE')), endedTrackPlan.join('\n'));
    const flightNumberPlan = plan("SELECT id FROM flights WHERE upper(coalesce(carrier, '') || coalesce(number, '')) = 'AF123' AND departure_date = '2025-01-01' ORDER BY created_at DESC LIMIT 1");
    assert.ok(flightNumberPlan.some((line) => line.includes('flights_by_number_date')), flightNumberPlan.join('\n'));
    context.diagnostic(`60,000 rows, 100 list queries: median v6 ${beforeMs.toFixed(2)} ms; v7 ${afterMs.toFixed(2)} ms`);
  } finally {
    database.close();
  }
});
