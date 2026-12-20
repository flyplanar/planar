import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from './csv.ts';

test('parseCsv handles quotes, escaped quotes, commas and CRLF', () => {
  const rows = parseCsv('id,name,city\r\n1,"Nice-Côte d\'Azur, ""NCE""",Nice\r\n2,Orly,\n');
  assert.deepEqual(rows, [
    { id: '1', name: 'Nice-Côte d\'Azur, "NCE"', city: 'Nice' },
    { id: '2', name: 'Orly', city: '' },
  ]);
});

test('parseCsv returns nothing for an empty input', () => {
  assert.deepEqual(parseCsv(''), []);
});
