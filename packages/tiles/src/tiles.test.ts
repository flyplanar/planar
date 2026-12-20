import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  buildArchive,
  coalesceRanges,
  Compression,
  concat,
  decodeHeader,
  deserializeDirectory,
  encodeHeader,
  findEntry,
  PMTilesReader,
  serializeDirectory,
  TileType,
  tileIdToZxy,
  zoomBase,
  zxyToTileId,
  type Codec,
  type TileRun,
} from './index.ts';

const gzip: Codec = {
  compression: Compression.Gzip,
  compress: (d) => new Uint8Array(gzipSync(d)),
  decompress: (d) => new Uint8Array(gunzipSync(d)),
};

const INFO = {
  tileCompression: Compression.Gzip,
  tileType: TileType.Mvt,
  minZoom: 0,
  maxZoom: 5,
  minLon: -180,
  minLat: -85.0511287,
  maxLon: 180,
  maxLat: 85.0511287,
  centerZoom: 0,
  centerLon: 0,
  centerLat: 0,
} as const;

test('tile ids match the PMTiles spec examples', () => {
  assert.equal(zxyToTileId(0, 0, 0), 0);
  assert.equal(zxyToTileId(1, 0, 0), 1);
  assert.equal(zxyToTileId(1, 0, 1), 2);
  assert.equal(zxyToTileId(1, 1, 1), 3);
  assert.equal(zxyToTileId(1, 1, 0), 4);
  assert.equal(zxyToTileId(2, 0, 0), 5);
  assert.equal(zoomBase(6), 1365);
});

test('tile id ↔ zxy round-trips, including zooms beyond 2^31 ids', () => {
  for (const [z, x, y] of [
    [3, 5, 2],
    [10, 518, 352],
    [15, 16_598, 11_272],
    [20, 531_000, 360_000],
    [26, 2 ** 26 - 1, 0],
  ] as const) {
    const id = zxyToTileId(z, x, y);
    assert.deepEqual(tileIdToZxy(id), [z, x, y]);
  }
});

test('every tile of zoom 4 maps to a distinct id in its zoom range', () => {
  const ids = new Set<number>();
  for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) ids.add(zxyToTileId(4, x, y));
  assert.equal(ids.size, 256);
  assert.equal(Math.min(...ids), zoomBase(4));
  assert.equal(Math.max(...ids), zoomBase(5) - 1);
});

test('out-of-range tiles are rejected', () => {
  assert.throws(() => zxyToTileId(2, 4, 0), RangeError);
  assert.throws(() => zxyToTileId(27, 0, 0), RangeError);
});

test('header round-trips', () => {
  const h = {
    ...INFO,
    rootDirectoryOffset: 127,
    rootDirectoryLength: 300,
    jsonMetadataOffset: 427,
    jsonMetadataLength: 20,
    leafDirectoryOffset: 447,
    leafDirectoryLength: 2 ** 40 + 3,
    tileDataOffset: 2 ** 41,
    tileDataLength: 140_000_000_000,
    numAddressedTiles: 1365,
    numTileEntries: 900,
    numTileContents: 850,
    clustered: true,
    internalCompression: Compression.Gzip,
  };
  const back = decodeHeader(encodeHeader(h));
  assert.equal(back.tileDataLength, h.tileDataLength);
  assert.equal(back.leafDirectoryLength, h.leafDirectoryLength);
  assert.ok(Math.abs(back.maxLat - h.maxLat) < 1e-7);
  assert.equal(back.clustered, true);
});

test('bad magic is rejected', () => {
  assert.throws(() => decodeHeader(new Uint8Array(127)), /bad magic/);
});

test('directory round-trips with contiguous and explicit offsets', () => {
  const entries = [
    { tileId: 0, offset: 0, length: 10, runLength: 1 },
    { tileId: 1, offset: 10, length: 5, runLength: 3 },
    { tileId: 7, offset: 0, length: 10, runLength: 1 },
    { tileId: 9, offset: 15, length: 1, runLength: 0 },
  ];
  assert.deepEqual(deserializeDirectory(serializeDirectory(entries)), entries);
});

test('findEntry resolves exact ids, runs and gaps', () => {
  const entries = [
    { tileId: 0, offset: 0, length: 1, runLength: 1 },
    { tileId: 5, offset: 1, length: 1, runLength: 3 },
  ];
  assert.equal(findEntry(entries, 6)?.tileId, 5);
  assert.equal(findEntry(entries, 8), undefined);
  assert.equal(findEntry(entries, 3), undefined);
});

function memoryReader(bytes: Uint8Array) {
  let calls = 0;
  const reader = new PMTilesReader(async (o, l) => {
    calls++;
    return bytes.subarray(o, o + l);
  }, gzip);
  return { reader, calls: () => calls };
}

test('archive build → read round-trip, with dedup and run merging', async () => {
  const ocean = new Uint8Array([1, 2, 3]);
  const runs: TileRun[] = [
    { tileId: 0, runLength: 1, key: 'a', data: new Uint8Array([9]) },
    { tileId: 1, runLength: 2, key: 'ocean', data: ocean },
    { tileId: 3, runLength: 1, key: 'ocean', data: ocean },
    { tileId: 4, runLength: 1, key: 'b', data: new Uint8Array([7, 7]) },
    { tileId: 10, runLength: 1, key: 'ocean', data: ocean },
  ];
  const built = buildArchive(runs, INFO, { name: 'test' }, gzip);
  const bytes = concat(built.parts);
  assert.equal(bytes.length, built.byteLength);
  assert.equal(built.header.numAddressedTiles, 6);
  assert.equal(built.header.numTileContents, 3);
  assert.equal(built.header.numTileEntries, 4); // tiles 1–3 merged into one run

  const { reader } = memoryReader(bytes);
  assert.deepEqual(await reader.getTileBytes(2), ocean);
  assert.deepEqual(await reader.getTileBytes(4), new Uint8Array([7, 7]));
  assert.equal(await reader.getTileBytes(5), undefined);
  assert.deepEqual(await reader.metadata(), { name: 'test' });

  const clipped = await reader.entriesInRange(2, 5);
  assert.deepEqual(
    clipped.map((e) => [e.tileId, e.runLength]),
    [
      [2, 2],
      [4, 1],
    ],
  );
});

test('large archives get leaf directories and stay readable', async () => {
  // 60 000 tiles with pseudo-random gaps and sizes: the flat directory cannot fit in 16 KiB.
  const runs: TileRun[] = [];
  let seed = 42;
  const rand = () => Math.floor((seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 65_536);
  let id = 0;
  for (let i = 0; i < 60_000; i++) {
    id += 1 + (rand() % 50);
    const size = 1 + (rand() % 300);
    runs.push({ tileId: id, runLength: 1, key: String(i), data: new Uint8Array(size).fill(i % 251) });
  }
  const built = buildArchive(runs, { ...INFO, maxZoom: 12 }, {}, gzip);
  assert.ok(built.header.leafDirectoryLength > 0, 'expected leaf directories');
  assert.ok(built.header.rootDirectoryLength <= 16_384 - 127);

  const { reader } = memoryReader(concat(built.parts));
  const probe = runs[45_001]!;
  assert.deepEqual(await reader.getTileBytes(probe.tileId), probe.data);
  const gap = runs.findIndex((r, i) => i > 0 && r.tileId - runs[i - 1]!.tileId > 1);
  assert.equal(await reader.getTileBytes(runs[gap]!.tileId - 1), undefined);
  const from = runs[30_000]!.tileId;
  const to = runs[30_010]!.tileId;
  const range = await reader.entriesInRange(from, to);
  assert.equal(range.length, 10);
});

test('unsorted runs are rejected', () => {
  assert.throws(
    () =>
      buildArchive(
        [
          { tileId: 5, runLength: 1, key: 'a', data: new Uint8Array(1) },
          { tileId: 2, runLength: 1, key: 'b', data: new Uint8Array(1) },
        ],
        INFO,
        {},
        gzip,
      ),
    /sorted/,
  );
});

test('coalesceRanges merges small gaps only', () => {
  const spans = coalesceRanges(
    [
      { offset: 0, length: 10 },
      { offset: 15, length: 5 },
      { offset: 1000, length: 1 },
    ],
    8,
  );
  assert.deepEqual(spans, [
    { start: 0, end: 20 },
    { start: 1000, end: 1001 },
  ]);
});
