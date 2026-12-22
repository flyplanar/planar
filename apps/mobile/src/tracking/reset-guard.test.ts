import assert from 'node:assert/strict';
import test from 'node:test';
import { acquireDataResetLock, isDataResetInProgress } from './reset-guard.ts';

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
