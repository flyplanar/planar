import assert from 'node:assert/strict';
import test from 'node:test';
import { acquireAppOperationLock, acquireDataResetLock, interruptBackup, interruptible, isDataResetInProgress, OperationInterruptedError } from './reset-guard.ts';

test('tracking start stays blocked until every overlapping reset releases its lock', () => {
  const releaseFirst = acquireDataResetLock();
  const releaseSecond = acquireDataResetLock();

  assert.equal(isDataResetInProgress(), true);
  releaseFirst();
  assert.equal(isDataResetInProgress(), true);
  releaseFirst();
  assert.equal(isDataResetInProgress(), true);
  releaseSecond();
  assert.equal(isDataResetInProgress(), false);
});

test('backup, tracking start and reset operations serialize through one lock', async () => {
  const releaseFirst = await acquireAppOperationLock();
  let secondAcquired = false;
  const secondPromise = acquireAppOperationLock().then((release) => {
    secondAcquired = true;
    return release;
  });
  await Promise.resolve();
  assert.equal(secondAcquired, false);
  releaseFirst();
  const releaseSecond = await secondPromise;
  assert.equal(secondAcquired, true);
  releaseSecond();
});

test('starting to track gives up the backup request under way, and only that one', async () => {
  const waiting = assert.rejects(interruptible(new Promise(() => {})), OperationInterruptedError);
  interruptBackup();
  await waiting;
  assert.equal(await interruptible(Promise.resolve('next')), 'next');
});
