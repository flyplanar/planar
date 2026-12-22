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
