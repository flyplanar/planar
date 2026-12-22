import { getAppDb } from '@/db/app-db';
import { serialWrite } from '@/db/serial-write';
import type { BackupKind } from './pure';

export interface BackupRecordState {
  revision: string;
  fingerprint: string;
}

export interface BackupMeta {
  instance_url: string | null;
  user_id: string | null;
  last_attempt_at: number | null;
  last_synced_at: number | null;
  retry_after: number | null;
}

export interface PendingDeletion {
  kind: BackupKind;
  record_id: string;
  queued_at: number;
}

export async function getBackupRecordState(kind: BackupKind, id: string): Promise<BackupRecordState | null> {
  const db = await getAppDb();
  return db.getFirstAsync<BackupRecordState>(
    'SELECT revision, fingerprint FROM backup_record_state WHERE kind = ? AND record_id = ?',
    [kind, id],
  );
}

export async function setBackupRecordState(kind: BackupKind, id: string, revision: string, fingerprint: string): Promise<void> {
  const db = await getAppDb();
  await db.runAsync(
    `INSERT INTO backup_record_state (kind, record_id, revision, fingerprint) VALUES (?, ?, ?, ?)
     ON CONFLICT(kind, record_id) DO UPDATE SET revision = excluded.revision, fingerprint = excluded.fingerprint`,
    [kind, id, revision, fingerprint],
  );
}

export async function getPendingDeletions(): Promise<PendingDeletion[]> {
  const db = await getAppDb();
  return db.getAllAsync<PendingDeletion>('SELECT kind, record_id, queued_at FROM backup_deletion_queue ORDER BY queued_at');
}

export async function clearPendingDeletions(items: readonly PendingDeletion[]): Promise<void> {
  if (!items.length) return;
  const db = await getAppDb();
  await serialWrite(() => db.withTransactionAsync(async () => {
    for (const item of items) {
      await db.runAsync(
        'DELETE FROM backup_deletion_queue WHERE kind = ? AND record_id = ? AND queued_at = ?',
        [item.kind, item.record_id, item.queued_at],
      );
    }
  }));
}

export async function getBackupMeta(): Promise<BackupMeta> {
  const db = await getAppDb();
  const meta = await db.getFirstAsync<BackupMeta>(
    'SELECT instance_url, user_id, last_attempt_at, last_synced_at, retry_after FROM backup_meta WHERE id = 1',
  );
  if (!meta) throw new Error('Backup metadata is unavailable');
  return meta;
}

/** A different account or server starts a separate local revision and deletion history. */
export async function bindBackupIdentity(instanceUrl: string, userId: string): Promise<boolean> {
  const db = await getAppDb();
  let changed = false;
  await serialWrite(() => db.withTransactionAsync(async () => {
    const meta = await db.getFirstAsync<{ instance_url: string | null; user_id: string | null }>(
      'SELECT instance_url, user_id FROM backup_meta WHERE id = 1',
    );
    changed = meta?.instance_url !== instanceUrl || meta?.user_id !== userId;
    if (changed) {
      await db.execAsync('DELETE FROM backup_record_state; DELETE FROM backup_deletion_queue;');
      await db.runAsync(
        'UPDATE backup_meta SET instance_url = ?, user_id = ?, last_attempt_at = NULL, last_synced_at = NULL, retry_after = NULL WHERE id = 1',
        [instanceUrl, userId],
      );
    }
  }));
  return changed;
}

export async function setBackupLastSynced(at: number): Promise<void> {
  const db = await getAppDb();
  await db.runAsync('UPDATE backup_meta SET last_synced_at = ?, retry_after = NULL WHERE id = 1', [at]);
}

export async function markBackupAttempt(at: number): Promise<void> {
  const db = await getAppDb();
  await db.runAsync('UPDATE backup_meta SET last_attempt_at = ? WHERE id = 1', [at]);
}

export async function setBackupRetryAfter(at: number): Promise<void> {
  const db = await getAppDb();
  await db.runAsync('UPDATE backup_meta SET retry_after = ? WHERE id = 1', [at]);
}

export async function countLocalFlightsAndTracks(): Promise<{ flights: number; tracks: number }> {
  const db = await getAppDb();
  const [flights, tracks] = await Promise.all([
    db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM flights'),
    db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM tracks WHERE ended_at IS NOT NULL AND simulated = 0'),
  ]);
  return { flights: flights?.count ?? 0, tracks: tracks?.count ?? 0 };
}

export async function getLocalTrackIds(): Promise<Set<string>> {
  const db = await getAppDb();
  const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM tracks');
  return new Set(rows.map(({ id }) => id));
}
