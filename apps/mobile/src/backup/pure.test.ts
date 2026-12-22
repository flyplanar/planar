import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalJson, classifyApiStatus, deletionBatch, mapRemoteFlightIds, needsUpload, parseFlightPage, parseManifest, parseTrackBackup, retryAfterTimestamp, selectRestorableFlights, shouldSendTrack, shouldSkipForegroundSync, stableTrackFingerprint } from './pure.ts';

const row = (id: string, external_key: string | null) => ({ id, external_key });

test('canonical revision input sorts nested keys and retains array order', () => {
  assert.equal(canonicalJson({ z: 1, a: { y: 2, x: 3 }, list: [2, 1] }), '{"a":{"x":3,"y":2},"list":[2,1],"z":1}');
});

test('upload plan includes missing and changed records and removes a server trash entry', () => {
  assert.equal(needsUpload('r1', undefined), true);
  assert.equal(needsUpload('r1', { id: 'a', revision: 'r1', deleted: false }), false);
  assert.equal(needsUpload('r2', { id: 'a', revision: 'r1', deleted: false }), true);
  assert.equal(needsUpload('r1', { id: 'a', revision: 'r1', deleted: true }), true);
  assert.equal(shouldSendTrack('r1', { id: 'a', revision: 'r1', deleted: true }, true), false);
});

test('foreground synchronization is suppressed within its cooldown window', () => {
  assert.equal(shouldSkipForegroundSync(20_000, 30_000, 15_000), true);
  assert.equal(shouldSkipForegroundSync(20_000, 35_000, 15_000), false);
  assert.equal(shouldSkipForegroundSync(null, 30_000, 15_000), false);
});

test('track fingerprint changes only for its mutable summary and flight link metadata', () => {
  const base = { flight_id: 'f1', ended_at: 20, summary: '{"distance":1}' };
  assert.equal(stableTrackFingerprint(base), stableTrackFingerprint({ ...base }));
  assert.notEqual(stableTrackFingerprint(base), stableTrackFingerprint({ ...base, flight_id: 'f2' }));
  assert.notEqual(stableTrackFingerprint(base), stableTrackFingerprint({ ...base, summary: '{"distance":2}' }));
});

test('trash and usage in manifest are validated', () => {
  assert.deepEqual(parseManifest({ flights: [{ id: 'a', revision: 'r', deleted: true }], tracks: [], usage: { bytes: 42, quotaBytes: null } }).flights[0]?.deleted, true);
  assert.throws(() => parseManifest({ flights: [{ id: 'a', revision: 'r', deleted: 'yes' }], tracks: [], usage: { bytes: 0, quotaBytes: null } }));
  assert.throws(() => parseManifest({ flights: [{ id: 'a', revision: 'r', deleted: false }, { id: 'a', revision: 's', deleted: false }], tracks: [], usage: { bytes: 0, quotaBytes: null } }));
});

test('flight restore validates server rows and fills nullable fields from older app versions', () => {
  const data = {
    id: 'f1', carrier: 'AF', number: '6', departure_date: '2026-12-22', dep_ident: 'LFPG', dep_code: 'CDG', dep_name: 'Paris',
    dep_lat: 49, dep_lon: 2, arr_ident: 'KJFK', arr_code: 'JFK', arr_name: 'New York', arr_lat: 40, arr_lon: -73,
    seat: null, source: 'manual', created_at: 1, updated_at: 2,
  };
  const page = parseFlightPage({ items: [{ id: 'f1', revision: 'r1', data }], next: null });
  assert.equal(page.items[0]?.data.external_key, null);
  assert.throws(() => parseFlightPage({ items: [{ id: 'f1', revision: 'r1', data: { ...data, dep_lat: 91 } }], next: null }));
  assert.throws(() => parseFlightPage({ items: [{ id: 'f1', revision: 'r1', data }], next: '' }));
});

test('restore deduplicates by local id and external key, including duplicates in the remote page', () => {
  const remote = [row('existing-id', null), row('new-id', 'same-key'), row('newer-id', 'same-key'), row('other-id', null)];
  assert.deepEqual(selectRestorableFlights(remote, [row('existing-id', null), row('local-id', 'same-key')]), [row('other-id', null)]);
});

test('restored tracks can map a remote flight id to the local external-key match', () => {
  const mapped = mapRemoteFlightIds(
    [row('remote-id', 'same-key'), row('duplicate-id', 'same-key'), row('new-id', null)],
    [row('local-id', 'same-key')],
  );
  assert.deepEqual([...mapped], [['remote-id', 'local-id'], ['duplicate-id', 'local-id'], ['new-id', 'new-id']]);
});

test('track response validation rejects mismatched point arrays and non-increasing timestamps', () => {
  const valid = {
    id: 'track', revision: 'rev',
    track: { flight_id: null, started_at: 1, ended_at: 3, summary: null, simulated: 0 },
    points: { t: [1, 2], lat: [1, 2], lon: [3, 4], alt_gnss_m: [null, 1], ground_speed_mps: [null, null], track_deg: [null, null], vertical_speed_mps: [null, null], pressure_hpa: [null, null], h_accuracy_m: [null, null], source: ['gnss', 'imported'], phase: ['unknown', 'cruise'] },
    battery: [],
  };
  assert.equal(parseTrackBackup(valid, 'track').points.t.length, 2);
  assert.throws(() => parseTrackBackup({ ...valid, points: { ...valid.points, lat: [1] } }, 'track'));
  assert.throws(() => parseTrackBackup({ ...valid, points: { ...valid.points, t: [2, 2] } }, 'track'));
  assert.throws(() => parseTrackBackup({ ...valid, points: { ...valid.points, source: [null, 'imported'] } }, 'track'));
  assert.throws(() => parseTrackBackup({ ...valid, track: { ...valid.track, summary: '{' } }, 'track'));
});

test('401 and 413 stop immediately, and 429 respects Retry-After', () => {
  assert.equal(classifyApiStatus(401), 'auth-required');
  assert.equal(classifyApiStatus(413), 'payload-too-large');
  assert.equal(classifyApiStatus(429), 'rate-limited');
  assert.equal(retryAfterTimestamp('12', 1_000), 13_000);
  assert.equal(retryAfterTimestamp(null, 1_000), 61_000);
});

test('queued user deletions are grouped for the next sync and carry no reset action', () => {
  assert.deepEqual(deletionBatch([
    { kind: 'flight', record_id: 'f1', queued_at: 1 },
    { kind: 'track', record_id: 't1', queued_at: 2 },
    { kind: 'flight', record_id: 'f2', queued_at: 3 },
  ]), { flights: ['f1', 'f2'], tracks: ['t1'] });
});
