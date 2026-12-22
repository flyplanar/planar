/**
 * Keeps the last JavaScript error that closed the app, on the device only. The system crash report
 * does not contain its message, so testers can share this one instead (see use-crash-notice.ts).
 */
import Constants from 'expo-constants';
import { Storage } from 'expo-sqlite/kv-store';

const KEY = 'crash.last';

export function recordError(error: unknown, origin: string): void {
  try {
    const e = error instanceof Error ? error : new Error(String(error));
    const version = `${Constants.expoConfig?.version ?? '?'} (${Constants.platform?.ios?.buildNumber ?? '?'})`;
    // Synchronous: the process is about to end.
    Storage.setItemSync(KEY, [`Planar ${version} · ${new Date().toISOString()} · ${origin}`, `${e.name}: ${e.message}`, e.stack ?? ''].join('\n').slice(0, 8000));
  } catch {
    // Nothing more can be done while crashing.
  }
}

/** The stored report, once: reading it clears it. */
export function takeLastCrash(): string | null {
  try {
    const report = Storage.getItemSync(KEY);
    if (report) Storage.removeItemSync(KEY);
    return report;
  } catch {
    return null;
  }
}

interface GlobalErrorUtils {
  getGlobalHandler(): (error: unknown, isFatal?: boolean) => void;
  setGlobalHandler(handler: (error: unknown, isFatal?: boolean) => void): void;
}

/** Record fatal errors, then let React Native handle them as usual. Call before anything else runs. */
export function installCrashRecorder(): void {
  const utils = (globalThis as { ErrorUtils?: GlobalErrorUtils }).ErrorUtils;
  if (!utils) return;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((error, isFatal) => {
    if (isFatal) recordError(error, 'fatal');
    previous(error, isFatal);
  });
}
