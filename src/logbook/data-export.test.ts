import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DATA_EXPORT_FORMAT_VERSION, settingsForDataExport, writeDataExport } from './data-export.ts';

async function* values<T>(items: readonly T[]): AsyncIterable<T> {
  for (const item of items) yield item;
}

test('data export is valid, versioned JSON with streamed tracks and points', async () => {
  const chunks: string[] = [];
  await writeDataExport(
    {
      exportedAt: '2026-12-22T12:00:00.000Z',
      flights: values([{ id: 'flight-1', seat: '2A' }]),
      tracks: values([
        { track: { id: 'track-1', ended_at: 20 }, points: values([{ t: 10, lat: 48.8 }, { t: 20, lat: 49.1 }]) },
        { track: { id: 'track-2', ended_at: null }, points: values([]) },
      ]),
      settings: { speedUnit: 'kt' },
    },
    async (chunk) => {
      chunks.push(chunk);
    },
  );

  const document = JSON.parse(chunks.join('')) as Record<string, unknown>;
  assert.equal(document.formatVersion, DATA_EXPORT_FORMAT_VERSION);
  assert.equal(document.exportedAt, '2026-12-22T12:00:00.000Z');
  assert.deepEqual(document.flights, [{ id: 'flight-1', seat: '2A' }]);
  assert.deepEqual(document.tracks, [
    { id: 'track-1', ended_at: 20, points: [{ t: 10, lat: 48.8 }, { t: 20, lat: 49.1 }] },
    { id: 'track-2', ended_at: null, points: [] },
  ]);
  assert.deepEqual(document.settings, { speedUnit: 'kt' });
});

test('data export only includes the settings allowlist', () => {
  assert.deepEqual(
    settingsForDataExport({ speedUnit: 'kt', recordRaw: true, apiKey: 'secret', instanceToken: 'secret', setSpeedUnit: () => undefined }),
    { speedUnit: 'kt', recordRaw: true },
  );
});

test('data export omits custom endpoints with credentials or query secrets', () => {
  assert.deepEqual(
    settingsForDataExport({
      dataBaseUrl: 'https://user:password@example.org/data',
      overpassUrl: 'https://example.org/api?token=secret',
      speedUnit: 'kt',
    }),
    { speedUnit: 'kt' },
  );
  assert.deepEqual(
    settingsForDataExport({ dataBaseUrl: 'https://data.example.org/releases///', overpassUrl: null }),
    { dataBaseUrl: 'https://data.example.org/releases', overpassUrl: null },
  );
});
