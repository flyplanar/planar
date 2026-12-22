import { AppState } from 'react-native';

async function runForegroundBackup(): Promise<void> {
  const { runForegroundBackupSync } = await import('./sync');
  await runForegroundBackupSync();
}

let launchTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
  launchTimer = null;
  if (AppState.currentState === 'active') void runForegroundBackup().catch(() => undefined);
}, 3_000);

AppState.addEventListener('change', (state) => {
  if (state !== 'active') return;
  if (launchTimer) clearTimeout(launchTimer);
  launchTimer = setTimeout(() => {
    launchTimer = null;
    void runForegroundBackup().catch(() => undefined);
  }, 1_000);
});
