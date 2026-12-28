import { create } from 'zustand';
import type { BackupSyncResult, RestoreResult } from './sync';

export type BackupOutcome =
  | { task: 'backup'; result: BackupSyncResult }
  | { task: 'restore'; result: { kind: 'ok'; restored: RestoreResult } | Exclude<BackupSyncResult, { kind: 'ok' }> };

interface BackupActivity {
  /** What is exchanging data with the instance right now. */
  running: 'backup' | 'restore' | null;
  /** Goes up each time an exchange ends, so screens read the instance again. */
  runs: number;
  /** What to tell the user: every result they asked for, only the problems of automatic backups. */
  outcome: BackupOutcome | null;
}

/** What the instance screen shows of the backup, whoever started it. */
export const useBackupActivity = create<BackupActivity>()(() => ({ running: null, runs: 0, outcome: null }));

export function backupStarted(running: 'backup' | 'restore'): () => void {
  useBackupActivity.setState({ running });
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    useBackupActivity.setState(({ runs }) => ({ running: null, runs: runs + 1 }));
  };
}

/** A refused phone counts as a run: the screen must read the instance again to offer a new sign-in. */
export const showBackupOutcome = (outcome: BackupOutcome | null) =>
  useBackupActivity.setState(({ runs }) => ({ outcome, runs: outcome?.result.kind === 'auth-required' ? runs + 1 : runs }));

/** An automatic backup stays quiet, unless it needs the user. */
export function noteAutomaticResult(result: BackupSyncResult): void {
  if (result.kind === 'auth-required' || result.kind === 'quota-exceeded' || (result.kind === 'ok' && result.refused > 0)) {
    showBackupOutcome({ task: 'backup', result });
  } else if (result.kind === 'ok') {
    showBackupOutcome(null);
  }
}
