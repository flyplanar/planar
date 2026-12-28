let resetLocks = 0;
let operationTail: Promise<void> = Promise.resolve();

/** Serializes backup work with tracking start and destructive local resets. */
export async function acquireAppOperationLock(): Promise<() => void> {
  let releaseCurrent!: () => void;
  const current = new Promise<void>((resolve) => {
    releaseCurrent = resolve;
  });
  const previous = operationTail;
  operationTail = previous.then(() => current);
  await previous;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    releaseCurrent();
  };
}

/** A backup request was given up because something more important needs the lock. */
export class OperationInterruptedError extends Error {
  override name = 'OperationInterruptedError';
}

const interruptions = new Set<(error: Error) => void>();

/** Waits for a request, unless the backup is interrupted. An interrupted request may still end by itself, unheard. */
export function interruptible<T>(work: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    interruptions.add(reject);
    const settle = () => interruptions.delete(reject);
    work.then((value) => { settle(); resolve(value); }, (error: unknown) => { settle(); reject(error as Error); });
  });
}

/** Recording a flight cannot wait for a slow upload: the backup resumes later where it stopped. */
export function interruptBackup(): void {
  for (const reject of [...interruptions]) reject(new OperationInterruptedError('Interrupted by tracking'));
  interruptions.clear();
}

/** Synchronous app-wide barrier that prevents a new track while a data reset is active. */
export function acquireDataResetLock(): () => void {
  resetLocks++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    resetLocks = Math.max(0, resetLocks - 1);
  };
}

export const isDataResetInProgress = () => resetLocks > 0;
