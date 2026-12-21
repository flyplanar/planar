import assert from 'node:assert/strict';
import test from 'node:test';
import { CALLSIGN_MISS_RETRY_MS, createFlightCallsignTracker } from './adsb-callsign-tracker.ts';
import type { IncomingAircraft } from './adsb-position.ts';

const CACHE_MS = 90_000;
const REFRESH_MS = 90_000;

function aircraft(callsign: string, positionAgeSeconds: number, fetchedAt: number): IncomingAircraft {
  return {
    registration: null,
    callsign,
    type: 'A320',
    latitude: 48.7,
    longitude: 2.4,
    altitudeFt: 35_000,
    groundSpeedKt: 450,
    trackDeg: 180,
    positionAgeSeconds,
    fetchedAt,
  };
}

/**
 * Fake adsb.lol behind the same 90-second response cache as the app. `seenPos` gives the
 * position age adsb.lol reports for each callsign; a missing entry means no position.
 */
function fakeAdsb(seenPos: Record<string, number | undefined>) {
  let clock = 1_000_000;
  const requests: string[] = [];
  const cache = new Map<string, { expiresAt: number; value: IncomingAircraft | null }>();
  let failing = false;
  const tracker = createFlightCallsignTracker({
    now: () => clock,
    async load(callsign) {
      const cached = cache.get(callsign);
      if (cached && cached.expiresAt > clock) return cached.value;
      requests.push(callsign);
      if (failing) throw new Error('ADS-B request limit reached');
      const age = seenPos[callsign];
      const value = age === undefined ? null : aircraft(callsign, age, clock);
      cache.set(callsign, { value, expiresAt: clock + CACHE_MS });
      return value;
    },
  });
  return {
    tracker,
    requests,
    seenPos,
    advance(ms: number) {
      clock += ms;
    },
    fail(value: boolean) {
      failing = value;
    },
  };
}

const candidates = (...callsigns: string[]) => async () => callsigns;

test('callsign tracker keeps its match across consecutive refreshes served from the cache', async () => {
  const adsb = fakeAdsb({ EZY12: 30 });
  const first = await adsb.tracker.lookup('U212', candidates('EZS12', 'EZY12'));
  assert.equal(first?.callsign, 'EZY12');
  assert.deepEqual(adsb.requests, ['EZS12', 'EZY12']);

  // The next tick lands just before the cache expires: the copy is now 30 + 90 s old.
  adsb.advance(REFRESH_MS - 1);
  const second = await adsb.tracker.lookup('U212', candidates('EZS12', 'EZY12'));
  assert.equal(second, first);
  assert.deepEqual(adsb.requests, ['EZS12', 'EZY12']);

  // Once the cache expires only the matched callsign is asked again.
  adsb.advance(REFRESH_MS);
  const third = await adsb.tracker.lookup('U212', candidates('EZS12', 'EZY12'));
  assert.equal(third?.callsign, 'EZY12');
  assert.deepEqual(adsb.requests, ['EZS12', 'EZY12', 'EZY12']);
});

test('callsign tracker keeps a matched aircraft whose position became old', async () => {
  const adsb = fakeAdsb({ AFR6: 10 });
  assert.equal((await adsb.tracker.lookup('AF6', candidates('AFR6')))?.callsign, 'AFR6');
  adsb.seenPos.AFR6 = 240;
  adsb.advance(CACHE_MS);
  const later = await adsb.tracker.lookup('AF6', candidates('AFR6'));
  assert.equal(later?.positionAgeSeconds, 240);
  assert.deepEqual(adsb.requests, ['AFR6', 'AFR6']);
});

test('callsign tracker records a miss only when adsb.lol has no position for any alias', async () => {
  const adsb = fakeAdsb({});
  assert.equal(await adsb.tracker.lookup('BA117', candidates('BAW117', 'SHT117')), null);
  assert.deepEqual(adsb.requests, ['BAW117', 'SHT117']);

  adsb.advance(REFRESH_MS * 2);
  assert.equal(await adsb.tracker.lookup('BA117', candidates('BAW117', 'SHT117')), null);
  assert.equal(adsb.requests.length, 2, 'aliases are not cycled again during the retry delay');

  adsb.seenPos.SHT117 = 5;
  adsb.advance(CALLSIGN_MISS_RETRY_MS);
  assert.equal((await adsb.tracker.lookup('BA117', candidates('BAW117', 'SHT117')))?.callsign, 'SHT117');
});

test('callsign tracker moves to another alias when adsb.lol drops the matched one', async () => {
  const adsb = fakeAdsb({ EZY12: 3 });
  await adsb.tracker.lookup('U212', candidates('EZS12', 'EZY12'));
  delete adsb.seenPos.EZY12;
  adsb.seenPos.EZS12 = 4;
  adsb.advance(CACHE_MS);
  const moved = await adsb.tracker.lookup('U212', candidates('EZS12', 'EZY12'));
  assert.equal(moved?.callsign, 'EZS12');
  assert.deepEqual(adsb.requests, ['EZS12', 'EZY12', 'EZY12', 'EZS12']);
});

test('callsign tracker prefers an alias with a recent position and keeps a failed request harmless', async () => {
  const adsb = fakeAdsb({ AAA1: 600, BBB1: 20 });
  assert.equal((await adsb.tracker.lookup('XX1', candidates('AAA1', 'BBB1')))?.callsign, 'BBB1');

  adsb.advance(CACHE_MS);
  adsb.fail(true);
  await assert.rejects(() => adsb.tracker.lookup('XX1', candidates('AAA1', 'BBB1')), /limit/);
  adsb.fail(false);
  assert.equal((await adsb.tracker.lookup('XX1', candidates('AAA1', 'BBB1')))?.callsign, 'BBB1');
  assert.deepEqual(adsb.requests, ['AAA1', 'BBB1', 'BBB1', 'BBB1']);
});

test('callsign tracker uses an old position when no alias has a recent one', async () => {
  const adsb = fakeAdsb({ AAA1: 600 });
  assert.equal((await adsb.tracker.lookup('XX1', candidates('AAA1', 'BBB1')))?.callsign, 'AAA1');
  adsb.advance(1_000);
  await adsb.tracker.lookup('XX1', candidates('AAA1', 'BBB1'));
  assert.deepEqual(adsb.requests, ['AAA1', 'BBB1']);
});
