import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Alert } from 'react-native';
import { showBackupOutcome, useBackupActivity, type BackupOutcome } from '@/backup/activity';
import { BackupOperationError, initialRestoreOfferAvailable, previewBackupRestore, restoreBackupData, runBackupSync, type BackupSyncResult } from '@/backup/sync';
import { hapticKnock } from '@/haptics';
import { syncReminders } from '@/notifications/reminders';
import { useSettings } from '@/settings/store';

const failure = (error: unknown): Exclude<BackupSyncResult, { kind: 'ok' }> =>
  error instanceof BackupOperationError && error.result.kind !== 'ok' ? error.result : { kind: 'error' };

async function backUp(): Promise<void> {
  showBackupOutcome(null);
  let result = await runBackupSync();
  // It joined an automatic run that had nothing to do: this one was asked for.
  if (result.kind === 'automatic-disabled') result = await runBackupSync();
  if (result.kind === 'ok') hapticKnock();
  showBackupOutcome({ task: 'backup', result });
}

async function restore(): Promise<void> {
  showBackupOutcome(null);
  try {
    const restored = await restoreBackupData();
    hapticKnock();
    showBackupOutcome({ task: 'restore', result: { kind: 'ok', restored } });
    // Restored flights may still be ahead: their reminders and the widget follow.
    await syncReminders();
  } catch (error) {
    showBackupOutcome({ task: 'restore', result: failure(error) });
  }
}

async function askRestore(t: TFunction): Promise<void> {
  showBackupOutcome(null);
  try {
    const { flights, tracks } = await previewBackupRestore();
    if (!flights && !tracks) {
      showBackupOutcome({ task: 'restore', result: { kind: 'ok', restored: { flights, tracks, skipped: 0, tracksSkippedWifi: false } } });
      return;
    }
    Alert.alert(t('instance.restoreTitle'), t('instance.restoreBody', { what: contents(t, flights, tracks) }), [
      { text: t('settings.cancel'), style: 'cancel' },
      { text: t('instance.restoreConfirm'), onPress: () => void restore() },
    ]);
  } catch (error) {
    showBackupOutcome({ task: 'restore', result: failure(error) });
  }
}

/** First exchange after connecting: save what is here (unless that was turned off), then offer what a new phone is missing. */
export async function startBackup(t: TFunction): Promise<void> {
  if (useSettings.getState().autoInstanceBackup) await backUp();
  if (await initialRestoreOfferAvailable()) await askRestore(t);
}

/** "3 flights and 1 track" */
function contents(t: TFunction, flights: number, tracks: number): string {
  const parts = [flights && t('instance.flights', { count: flights }), tracks && t('instance.tracks', { count: tracks })].filter(Boolean);
  return parts.length === 2 ? t('instance.and', { a: parts[0], b: parts[1] }) : String(parts[0] ?? '');
}

function describeOutcome(t: TFunction, language: string, { task, result }: BackupOutcome): { text: string; ok: boolean } | null {
  const problem = (key: string, values: Record<string, string> = {}) => ({ text: t(`instance.error.${key}`, values), ok: false });
  switch (result.kind) {
    case 'ok': {
      const { flights, tracks, tracksSkippedWifi } = 'restored' in result ? result.restored : result;
      const what = contents(t, flights, tracks);
      const left = 'restored' in result ? result.restored.skipped : result.refused;
      const lines = [
        what
          ? t(task === 'restore' ? 'instance.note.restored' : 'instance.note.backedUp', { what })
          : !left && !tracksSkippedWifi && t(task === 'restore' ? 'instance.note.nothingToRestore' : 'instance.note.upToDate'),
        left > 0 && t(task === 'restore' ? 'instance.note.skipped' : 'instance.note.refused', { count: left }),
        tracksSkippedWifi && t('instance.note.tracksOnWifi'),
      ];
      return { text: lines.filter(Boolean).join(' '), ok: !left };
    }
    case 'automatic-disabled':
    case 'disconnected':
      return null;
    case 'auth-required':
      return problem('auth');
    case 'quota-exceeded':
      return problem('quota');
    case 'rate-limited':
      return problem('busy', { time: new Intl.DateTimeFormat(language, { timeStyle: 'short' }).format(new Date(result.retryAt)) });
    case 'invalid-data':
      return problem('invalid');
    case 'error':
      return problem('failed');
    default:
      return problem(result.kind);
  }
}

/** State of the backup as one line of text, and the two things the user can start. */
export function useBackup(lastSyncedAt: number | null) {
  const { t, i18n } = useTranslation();
  const { running, outcome } = useBackupActivity();
  const automatic = useSettings((settings) => settings.autoInstanceBackup);
  const told = outcome ? describeOutcome(t, i18n.language, outcome) : null;
  const line = running
    ? { text: t(running === 'restore' ? 'instance.note.restoring' : 'instance.note.backingUp'), ok: true }
    : (told ?? {
        text: lastSyncedAt
          ? t('instance.lastBackup', { when: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(lastSyncedAt)) })
          : t(automatic ? 'instance.neverBackedUp' : 'instance.automaticOff'),
        ok: true,
      });
  return { running, line, backUp: () => void backUp(), askRestore: () => void askRestore(t) };
}
