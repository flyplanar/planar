import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addUsage, applyQuota, currentUsage, quotaFromHeaders, requestCost, usageCap } from './api-usage.ts';

const now = Date.UTC(2026, 11, 27);

test('price of each request', () => {
  const fa = 'https://aeroapi.flightaware.com/aeroapi';
  assert.equal(requestCost('flightaware', `${fa}/flights/AFR6?start=1`), 0.005);
  assert.equal(requestCost('flightaware', `${fa}/flights/AFR6-1-2-3/track`), 0.012);
  assert.equal(requestCost('flightaware', `${fa}/history/flights/AFR6-1-2-3/track`), 0.06);
  assert.equal(requestCost('flightaware', `${fa}/history/flights/AFR6?x`), 0.02);
  assert.equal(requestCost('flightaware', `${fa}/schedules/a/b?x`), 0.02);
  assert.equal(requestCost('aerodatabox', 'https://x/flights/number/AF6/2026-12-27'), 2);
});

test('the count starts again each month, or when the provider says', () => {
  const usage = addUsage(addUsage(undefined, 0.005, now), 0.012, now);
  assert.deepEqual([usage.used, usage.requests], [0.017, 2]);
  assert.equal(currentUsage(usage, Date.UTC(2027, 0, 1)).used, 0);
  const quota = applyQuota(usage, { limit: 400, remaining: 150, resetAt: now + 10 * 86_400_000 }, now);
  assert.equal(quota.used, 250);
  assert.equal(currentUsage(quota, Date.UTC(2027, 0, 1)).used, 250);
  assert.equal(currentUsage(quota, now + 11 * 86_400_000).used, 0);
});

test('a request that never left is given back', () => {
  assert.equal(addUsage(addUsage(undefined, 2, now), -2, now).requests, 0);
});

test('quota in the answers of RapidAPI', () => {
  const headers = new Map([
    ['x-ratelimit-requests-limit', '1000'],
    ['x-ratelimit-requests-remaining', '900'],
    ['x-ratelimit-api-units-limit', '400'],
    ['x-ratelimit-api-units-remaining', '12'],
    ['x-ratelimit-api-units-reset', '60'],
  ]);
  assert.deepEqual(quotaFromHeaders(headers, now), { limit: 400, remaining: 12, resetAt: now + 60_000 });
  assert.equal(quotaFromHeaders(new Map([['x-ratelimit-requests-remaining', '9']]), now), null);
});

test('the limit is the user’s, within the plan', () => {
  const plan = applyQuota(undefined, { limit: 5000, remaining: 5000, resetAt: null }, now);
  assert.equal(usageCap('flightaware', undefined, undefined), 5);
  assert.equal(usageCap('aerodatabox', undefined, plan), 5000);
  assert.equal(usageCap('aerodatabox', 400, plan), 400);
  assert.equal(usageCap('aerodatabox', 50_000, plan), 5000);
});
