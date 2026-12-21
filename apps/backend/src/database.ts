import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { FlightStatusReport } from '@planar/shared';

/** Longest time provider data may be kept (AeroDataBox licence): a retention limit, not a freshness TTL. */
export const CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface FlightQuery {
  number: string;
  date: string;
  from: string;
  to: string;
}

export interface CacheEntry {
  /** Null records a "flight not found" answer (negative cache). */
  report: FlightStatusReport | null;
  cachedAt: number;
}

export interface WatchRecord extends FlightQuery {
  id: string;
  expoPushToken: string;
  locale: 'en' | 'fr';
  /** Ascending times: J-1, H-3, H-1 (when still ahead at creation) and the arrival checkpoint last. */
  checkpoints: number[];
  nextCheckIndex: number;
  nextCheckAt: number;
  /** Latest provider report and when it was fetched from the provider. */
  snapshot: FlightStatusReport | null;
  snapshotAt: number | null;
  /** Report the user was last told about (or the baseline), and when it was fetched. */
  notified: FlightStatusReport | null;
  notifiedAt: number | null;
  /** Consecutive provider failures, reset by a successful check. */
  failureCount: number;
  /** Checks already spent after the arrival checkpoint. */
  followUps: number;
  /** The watch is removed at this time whatever happens. */
  expiresAt: number;
  createdAt: number;
}

export interface WatchProgress {
  nextCheckIndex: number;
  nextCheckAt: number;
  snapshot: FlightStatusReport | null;
  snapshotAt: number | null;
  notified: FlightStatusReport | null;
  notifiedAt: number | null;
  failureCount: number;
  followUps: number;
}

type Row = Record<string, unknown>;

const json = (value: unknown) => (value ? JSON.stringify(value) : null);
const parseReport = (value: unknown) => (value ? (JSON.parse(String(value)) as FlightStatusReport) : null);
const optionalNumber = (value: unknown) => (value === null || value === undefined ? null : Number(value));

export class BackendDatabase {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS status_cache (
        cache_key TEXT PRIMARY KEY,
        response_json TEXT,
        cached_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS status_cache_cached_at ON status_cache(cached_at);
      CREATE TABLE IF NOT EXISTS watches (
        id TEXT PRIMARY KEY,
        number TEXT NOT NULL,
        date TEXT NOT NULL,
        from_code TEXT NOT NULL,
        to_code TEXT NOT NULL,
        expo_push_token TEXT NOT NULL,
        locale TEXT NOT NULL CHECK(locale IN ('en', 'fr')),
        checkpoints_json TEXT NOT NULL,
        next_check_index INTEGER NOT NULL,
        next_check_at INTEGER NOT NULL,
        snapshot_json TEXT,
        snapshot_at INTEGER,
        notified_json TEXT,
        notified_at INTEGER,
        failure_count INTEGER NOT NULL DEFAULT 0,
        follow_ups INTEGER NOT NULL DEFAULT 0,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS watches_identity
        ON watches(number, date, from_code, to_code, expo_push_token);
      CREATE INDEX IF NOT EXISTS watches_next_check_at ON watches(next_check_at);
      CREATE INDEX IF NOT EXISTS watches_push_token ON watches(expo_push_token);
      CREATE INDEX IF NOT EXISTS watches_expires_at ON watches(expires_at);
    `);
  }

  /** The cached answer for a key, or null when absent or past the retention limit. */
  getCacheEntry(key: string, now: number): CacheEntry | null {
    const row = this.db.prepare('SELECT response_json, cached_at FROM status_cache WHERE cache_key = ?').get(key) as Row | undefined;
    if (!row) return null;
    const cachedAt = Number(row.cached_at);
    if (now - cachedAt > CACHE_MAX_AGE_MS) {
      this.db.prepare('DELETE FROM status_cache WHERE cache_key = ?').run(key);
      return null;
    }
    return { report: parseReport(row.response_json), cachedAt };
  }

  setCacheEntry(key: string, report: FlightStatusReport | null, now: number): void {
    this.db.prepare(`INSERT INTO status_cache(cache_key, response_json, cached_at) VALUES (?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET response_json = excluded.response_json, cached_at = excluded.cached_at`).run(
      key,
      json(report),
      now,
    );
  }

  /** Drops provider data past the retention limit and watches past their expiry. */
  purgeExpired(now: number): void {
    const oldest = now - CACHE_MAX_AGE_MS;
    this.db.prepare('DELETE FROM status_cache WHERE cached_at < ?').run(oldest);
    this.db.prepare('UPDATE watches SET snapshot_json = NULL, snapshot_at = NULL WHERE snapshot_at < ?').run(oldest);
    this.db.prepare('UPDATE watches SET notified_json = NULL, notified_at = NULL WHERE notified_at < ?').run(oldest);
    this.db.prepare('DELETE FROM watches WHERE expires_at <= ?').run(now);
  }

  /** Inserts the watch unless the same flight is already watched by the same token. */
  insertWatch(watch: WatchRecord): boolean {
    return this.db.prepare(`INSERT INTO watches(
      id, number, date, from_code, to_code, expo_push_token, locale, checkpoints_json,
      next_check_index, next_check_at, snapshot_json, snapshot_at, notified_json, notified_at,
      failure_count, follow_ups, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(number, date, from_code, to_code, expo_push_token) DO NOTHING`).run(
      watch.id,
      watch.number,
      watch.date,
      watch.from,
      watch.to,
      watch.expoPushToken,
      watch.locale,
      JSON.stringify(watch.checkpoints),
      watch.nextCheckIndex,
      watch.nextCheckAt,
      json(watch.snapshot),
      watch.snapshotAt,
      json(watch.notified),
      watch.notifiedAt,
      watch.failureCount,
      watch.followUps,
      watch.expiresAt,
      watch.createdAt,
    ).changes > 0;
  }

  findWatch(query: FlightQuery, expoPushToken: string): WatchRecord | null {
    const row = this.db.prepare(`SELECT * FROM watches
      WHERE number = ? AND date = ? AND from_code = ? AND to_code = ? AND expo_push_token = ?`).get(
      query.number,
      query.date,
      query.from,
      query.to,
      expoPushToken,
    ) as Row | undefined;
    return row ? this.toWatch(row) : null;
  }

  countWatches(): number {
    return Number((this.db.prepare('SELECT COUNT(*) AS n FROM watches').get() as Row).n);
  }

  countWatchesForToken(expoPushToken: string): number {
    return Number((this.db.prepare('SELECT COUNT(*) AS n FROM watches WHERE expo_push_token = ?').get(expoPushToken) as Row).n);
  }

  getWatch(id: string): WatchRecord | null {
    const row = this.db.prepare('SELECT * FROM watches WHERE id = ?').get(id) as Row | undefined;
    return row ? this.toWatch(row) : null;
  }

  listDueWatches(now: number, limit = 100): WatchRecord[] {
    const rows = this.db.prepare('SELECT * FROM watches WHERE next_check_at <= ? ORDER BY next_check_at LIMIT ?').all(now, limit) as Row[];
    return rows.map((row) => this.toWatch(row));
  }

  updateWatch(id: string, progress: WatchProgress): void {
    this.db.prepare(`UPDATE watches SET next_check_index = ?, next_check_at = ?, snapshot_json = ?, snapshot_at = ?,
      notified_json = ?, notified_at = ?, failure_count = ?, follow_ups = ? WHERE id = ?`).run(
      progress.nextCheckIndex,
      progress.nextCheckAt,
      json(progress.snapshot),
      progress.snapshot ? progress.snapshotAt : null,
      json(progress.notified),
      progress.notified ? progress.notifiedAt : null,
      progress.failureCount,
      progress.followUps,
      id,
    );
  }

  deleteWatch(id: string): boolean {
    return this.db.prepare('DELETE FROM watches WHERE id = ?').run(id).changes > 0;
  }

  deleteWatchesForToken(expoPushToken: string): number {
    return Number(this.db.prepare('DELETE FROM watches WHERE expo_push_token = ?').run(expoPushToken).changes);
  }

  close(): void {
    if (this.db.isOpen) this.db.close();
  }

  private toWatch(row: Row): WatchRecord {
    return {
      id: String(row.id),
      number: String(row.number),
      date: String(row.date),
      from: String(row.from_code),
      to: String(row.to_code),
      expoPushToken: String(row.expo_push_token),
      locale: row.locale === 'fr' ? 'fr' : 'en',
      checkpoints: JSON.parse(String(row.checkpoints_json)) as number[],
      nextCheckIndex: Number(row.next_check_index),
      nextCheckAt: Number(row.next_check_at),
      snapshot: parseReport(row.snapshot_json),
      snapshotAt: optionalNumber(row.snapshot_at),
      notified: parseReport(row.notified_json),
      notifiedAt: optionalNumber(row.notified_at),
      failureCount: Number(row.failure_count),
      followUps: Number(row.follow_ups),
      expiresAt: Number(row.expires_at),
      createdAt: Number(row.created_at),
    };
  }
}
