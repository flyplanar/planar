import assert from 'node:assert/strict';
import test from 'node:test';
import { executeResetSteps, RESET_STEPS, type ResetScope, type ResetStep } from './reset-plan.ts';

test('reset step lists cover all three scopes and leave bundled reference databases alone', () => {
  assert.deepEqual(RESET_STEPS['offline-maps'], ['pack-files', 'pack-rows', 'pack-caches']);
  assert.deepEqual(RESET_STEPS['flights-and-tracks'], [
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
  ]);
  assert.deepEqual(RESET_STEPS.everything, [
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
    'settings',
  ]);
});

test('a failed reset step is reported and later steps still run', async () => {
  const ran: ResetStep[] = [];
  const scope: ResetScope = 'everything';
  const failures = await executeResetSteps(scope, async (step) => {
    ran.push(step);
    if (step === 'remote-watches') throw new Error('offline');
  });

  assert.deepEqual(ran, RESET_STEPS[scope]);
  assert.deepEqual(failures, [{ step: 'remote-watches', message: 'offline' }]);
});

test('reset scopes never include a remote backup deletion step', () => {
  for (const steps of Object.values(RESET_STEPS)) {
    assert.equal(steps.includes('backup-deletions' as ResetStep), false);
  }
});
