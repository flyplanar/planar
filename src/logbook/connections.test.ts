import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkConnections } from './connections.ts';

const flight = (dep: string, arr: string, date: string, at: number | null = null, minutes: number | null = null) => ({
  id: `${dep}-${arr}`,
  sortAt: at ?? Date.parse(`${date}T12:00:00Z`),
  connection: null,
  leg: { departure_date: date, departure_at: at, duration_min: minutes, dep_ident: dep, arr_ident: arr },
});
const shape = (items: ReturnType<typeof flight>[]) => linkConnections(items).map((item) => [item.id, item.connection]);

test('links two flights of one day without times, and orders them', () => {
  const linked = [['MAD-VGO', { airport: 'MAD', minutes: null }], ['NCE-MAD', null]];
  assert.deepEqual(shape([flight('MAD', 'VGO', '2015-12-18'), flight('NCE', 'MAD', '2015-12-18')]), linked);
  assert.deepEqual(shape([flight('NCE', 'MAD', '2015-12-18'), flight('MAD', 'VGO', '2015-12-18')]), linked);
});

test('gives the time on the ground when it is known', () => {
  const first = Date.parse('2024-05-02T08:00:00Z');
  const next = first + 200 * 60_000;
  assert.deepEqual(shape([flight('MAD', 'VGO', '2024-05-02', next, 75), flight('NCE', 'MAD', '2024-05-02', first, 120)])[0], [
    'MAD-VGO',
    { airport: 'MAD', minutes: 80 },
  ]);
});

test('a return trip or a flight days later is not a connection', () => {
  assert.deepEqual(shape([flight('MAD', 'NCE', '2024-05-02'), flight('NCE', 'MAD', '2024-05-02')]).map(([, link]) => link), [null, null]);
  assert.deepEqual(shape([flight('MAD', 'VGO', '2024-05-09'), flight('NCE', 'MAD', '2024-05-02')]).map(([, link]) => link), [null, null]);
});

test('a real landing later than the next planned departure keeps the link, without a duration', () => {
  const first = Date.parse('2024-05-02T08:00:00Z');
  const late = { ...flight('NCE', 'MAD', '2024-05-02', first, 230), planned: flight('NCE', 'MAD', '2024-05-02', first, 120).leg };
  const next = flight('MAD', 'VGO', '2024-05-02', first + 200 * 60_000, 75);
  assert.deepEqual(linkConnections([{ ...next, planned: next.leg }, late])[0]!.connection, { airport: 'MAD', minutes: null });
});
