import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_PINNED, moveStat, placeOf, STAT_IDS, statsAt } from './stats-list.ts';

test('five stats are pinned at first and the others go to their own page', () => {
  assert.equal(statsAt({}, 'pinned').length, MAX_PINNED);
  assert.equal(statsAt({}, 'more').length, STAT_IDS.length - MAX_PINNED);
  assert.equal(new Set(STAT_IDS).size, STAT_IDS.length);
});

test('a sixth stat cannot be pinned until one makes room', () => {
  assert.equal(placeOf(moveStat({}, 'seat', 'pinned'), 'seat'), 'more');
  const places = moveStat(moveStat({}, 'airports', 'off'), 'seat', 'pinned');
  assert.deepEqual(statsAt(places, 'pinned'), ['flights', 'distance', 'airborne', 'countries', 'seat']);
  assert.deepEqual(statsAt(places, 'off'), ['airports']);
});
