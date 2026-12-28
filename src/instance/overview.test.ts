import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readBackupContents, readInstanceInfo, savedShare, typicalMs } from './overview.ts';

test('reads what an instance says about itself', () => {
  const body = { name: ' Maison ', version: '1.0.0', api: 1, setupRequired: false, features: { status: true, watches: true, backup: true } };
  assert.deepEqual(readInstanceInfo(body), { name: 'Maison', version: '1.0.0', backup: true });
  assert.deepEqual(readInstanceInfo({ api: 1 }), { name: null, version: null, backup: false });
  for (const other of [null, 'ok', [], { status: 'ok' }]) assert.equal(readInstanceInfo(other), null);
});

test('leaves out the records in the trash of the instance', () => {
  const contents = readBackupContents({
    flights: [{ id: 'a', revision: '1', deleted: false }, { id: 'b', revision: '1', deleted: true }, { id: 3 }],
    tracks: [{ id: 't', revision: '1', deleted: false }],
    usage: { bytes: 1024, quotaBytes: null },
  });
  assert.deepEqual([...contents!.flights], ['a']);
  assert.deepEqual([...contents!.tracks], ['t']);
  assert.equal(contents!.quotaBytes, null);
  assert.equal(readBackupContents({ flights: [], tracks: [] }), null);
  assert.equal(readBackupContents({ flights: [], tracks: [], usage: { bytes: -1 } }), null);
});

test('share of what is saved', () => {
  assert.deepEqual(savedShare(['a', 'b', 'c', 'd'], new Set(['a', 'z'])), { saved: 1, total: 4, share: 0.25 });
  assert.deepEqual(savedShare([], new Set(['a'])), { saved: 0, total: 0, share: 0 });
});

test('one slow answer does not change the typical response time', () => {
  assert.equal(typicalMs([]), null);
  assert.equal(typicalMs([20, 22, 900]), 22);
  assert.equal(typicalMs([20, 30]), 25);
});
