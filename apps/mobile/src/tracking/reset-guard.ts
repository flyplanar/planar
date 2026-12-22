let resetLocks = 0;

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
