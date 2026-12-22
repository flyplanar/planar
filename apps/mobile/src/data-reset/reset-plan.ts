export type ResetScope = 'offline-maps' | 'flights-and-tracks' | 'everything';

export type ResetStep =
  | 'pack-files'
  | 'pack-rows'
  | 'pack-caches'
  | 'remote-watches'
  | 'friends'
  | 'notifications'
  | 'live-activity'
  | 'widget'
  | 'raw-recordings'
  | 'raw-share-cache'
  | 'share-exports'
  | 'share-cache'
  | 'flight-pack-files'
  | 'flight-pack-rows'
  | 'flights-and-tracks-db'
  | 'tracking-memory'
  | 'credentials'
  | 'settings'
  | 'crash-report'
  | 'memory-caches';

export const RESET_STEPS: Readonly<Record<ResetScope, readonly ResetStep[]>> = {
  'offline-maps': ['pack-files', 'pack-rows', 'pack-caches'],
  'flights-and-tracks': [
    'remote-watches',
    'notifications',
    'live-activity',
    'widget',
    'raw-recordings',
    'raw-share-cache',
    'share-exports',
    'flight-pack-files',
    'flight-pack-rows',
    'flights-and-tracks-db',
    'tracking-memory',
    'memory-caches',
  ],
  everything: [
    'remote-watches',
    'friends',
    'notifications',
    'live-activity',
    'widget',
    'pack-files',
    'pack-rows',
    'raw-recordings',
    'raw-share-cache',
    'share-exports',
    'share-cache',
    'flights-and-tracks-db',
    'tracking-memory',
    'credentials',
    'crash-report',
    'memory-caches',
    // Last: it brings the introduction back on screen.
    'settings',
  ],
};

export interface ResetFailure {
  step: ResetStep;
  message: string;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Execute every stage even when an earlier stage fails; callers can present the failures. */
export async function executeResetSteps(
  scope: ResetScope,
  runStep: (step: ResetStep) => Promise<void>,
): Promise<ResetFailure[]> {
  const failures: ResetFailure[] = [];
  for (const step of RESET_STEPS[scope]) {
    try {
      await runStep(step);
    } catch (error) {
      failures.push({ step, message: messageOf(error) });
    }
  }
  return failures;
}
