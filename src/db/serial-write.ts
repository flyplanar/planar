/**
 * All writes that use a transaction, or that may meet one, go through one queue. expo-sqlite's
 * withTransactionAsync is not exclusive: two overlapping calls on the shared connection would
 * interleave inside one BEGIN…COMMIT, and a failing BEGIN runs a ROLLBACK that discards the other
 * caller's rows. The location task can fire while its previous batch is still being written, or
 * while a flight is being deleted or a backup restored.
 */
let writes: Promise<unknown> = Promise.resolve();

export function serialWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = writes.then(task);
  writes = run.catch(() => undefined);
  return run;
}
