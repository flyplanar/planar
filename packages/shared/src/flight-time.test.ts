import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateBlockMinutes, formatDuration, isDateString, parseFlightNumber } from './flight-time.ts';

test('estimateBlockMinutes matches typical schedules', () => {
  assert.ok(Math.abs(estimateBlockMinutes(690_000) - 93) <= 5); // CDG–NCE ≈ 1 h 30
  assert.ok(Math.abs(estimateBlockMinutes(5_840_000) - 500) <= 15); // CDG–JFK ≈ 8 h 20
  assert.equal(estimateBlockMinutes(0), 0);
});

test('formatDuration', () => {
  assert.equal(formatDuration(93), '1 h 33');
  assert.equal(formatDuration(45), '45 min');
  assert.equal(formatDuration(485), '8 h 05');
});

test('isDateString validates calendar dates', () => {
  assert.ok(isDateString('2026-12-20'));
  assert.ok(isDateString('2028-02-29'));
  assert.ok(!isDateString('2026-02-30'));
  assert.ok(!isDateString('20/12/2026'));
});

test('parseFlightNumber', () => {
  assert.deepEqual(parseFlightNumber('AF 1234'), { carrier: 'AF', number: '1234' });
  assert.deepEqual(parseFlightNumber('u24567'), { carrier: 'U2', number: '4567' });
  assert.deepEqual(parseFlightNumber('BA-0007'), { carrier: 'BA', number: '7' });
  assert.deepEqual(parseFlightNumber('EZY 12'), { carrier: 'EZY', number: '12' });
  assert.equal(parseFlightNumber('12 345'), null);
  assert.equal(parseFlightNumber('hello'), null);
});
