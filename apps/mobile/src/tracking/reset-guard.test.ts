import assert from 'node:assert/strict';
import test from 'node:test';
import { acquireAppOperationLock, acquireDataResetLock, isDataResetInProgress } from './reset-guard.ts';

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
