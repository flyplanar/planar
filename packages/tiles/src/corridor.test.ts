import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  buildArchive,
  Compression,
  concat,
  corridorTileIds,
  CorridorTooLargeError,
  extractPack,
  planCorridorPack,
  PMTilesReader,
  TileType,
  tileIdToZxy,
  zxyToTileId,
  type Codec,
  type CorridorSource,
  type TileRun,
} from './index.ts';

const gzip: Codec = {
  compression: Compression.Gzip,
  compress: (d) => new Uint8Array(gzipSync(d)),
  decompress: (d) => new Uint8Array(gunzipSync(d)),
};

const PARIS = { lat: 48.85, lon: 2.35 };
const NICE = { lat: 43.66, lon: 7.22 };
const route = [PARIS, { lat: 46.3, lon: 4.9 }, NICE];

/** Tile content: its id as text, padded so that z10 tiles weigh 2 KiB and others 1 KiB. */
function payload(id: number): Uint8Array {
  const [z] = tileIdToZxy(id);
  const out = new Uint8Array(z === 10 ? 2048 : 1024);
  out.set(new TextEncoder().encode(`tile ${id}`));
  return out;
}

/** Source archive with every tile of z7–10 over western Europe. */
function sourceArchive(): Uint8Array {
  const runs: TileRun[] = [];
  for (let z = 7; z <= 10; z++) {
    const n = 2 ** z;
    const x0 = Math.floor(((-5 + 180) / 360) * n);
    const x1 = Math.floor(((15 + 180) / 360) * n);
    const y = (lat: number) =>
      Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
    for (let x = x0; x <= x1; x++) {
      for (let yy = y(55); yy <= y(38); yy++) {
        const id = zxyToTileId(z, x, yy);
        runs.push({ tileId: id, runLength: 1, key: String(id), data: payload(id) });
      }
    }
  }
  runs.sort((a, b) => a.tileId - b.tileId);
  const built = buildArchive(
    runs,
    {
      tileCompression: Compression.Gzip,
      tileType: TileType.Mvt,
      minZoom: 7,
      maxZoom: 10,
      minLon: -5,
      minLat: 38,
      maxLon: 15,
      maxLat: 55,
      centerZoom: 7,
      centerLon: 5,
      centerLat: 46,
    },
    {},
    gzip,
  );
  return concat(built.parts, built.byteLength);
}

function memorySource(bytes: Uint8Array) {
  let requests = 0;
  const reader = new PMTilesReader(async (o, l) => {
    requests++;
    return bytes.subarray(o, o + l);
  }, gzip);
  return { reader, requests: () => requests };
}

test('corridorTileIds covers the route and grows with the radius', () => {
  const narrow = corridorTileIds(route, 20_000, 9);
  const wide = corridorTileIds(route, 100_000, 9);
  assert.ok(narrow.length > 0 && wide.length > narrow.length);
  const [, x, y] = tileIdToZxy(narrow[0]!);
  assert.ok(x >= 0 && y >= 0);
  // Both ends are covered.
  const n = 2 ** 9;
  const idOf = (p: { lat: number; lon: number }) => {
    const xx = Math.floor(((p.lon + 180) / 360) * n);
    const φ = (p.lat * Math.PI) / 180;
    const yy = Math.floor(((1 - Math.log(Math.tan(φ) + 1 / Math.cos(φ)) / Math.PI) / 2) * n);
    return zxyToTileId(9, xx, yy);
  };
  assert.ok(narrow.includes(idOf(PARIS)) && narrow.includes(idOf(NICE)));
});

test('corridorTileIds wraps across the antimeridian', () => {
  const ids = corridorTileIds([{ lat: 50, lon: 179 }, { lat: 50, lon: 181 }], 10_000, 6);
  const xs = new Set(ids.map((id) => tileIdToZxy(id)[1]));
  assert.ok(xs.has(0) && xs.has(63), `x values: ${[...xs].join(',')}`);
});

test('planCorridorPack keeps the full corridor when it fits', async () => {
  const { reader } = memorySource(sourceArchive());
  const sources: CorridorSource[] = [{ id: 'eu', source: reader, minZoom: 7, maxZoom: 10 }];
  const plan = await planCorridorPack(route, sources, { budgetBytes: 64 * 2 ** 20 });
  assert.equal(plan.level.label, 'full');
  assert.equal(plan.maxZoom, 10);
  assert.ok(plan.tiles.some((t) => tileIdToZxy(t.tileId)[0] === 10));
  assert.ok(plan.estimatedBytes >= plan.tiles.reduce((s, t) => s + t.length, 0));
});

test('planCorridorPack reduces the corridor to meet the budget, in D10 order', async () => {
  const { reader } = memorySource(sourceArchive());
  const sources: CorridorSource[] = [{ id: 'eu', source: reader, minZoom: 7, maxZoom: 10 }];
  const full = await planCorridorPack(route, sources, { budgetBytes: Infinity });
  const reduced = await planCorridorPack(route, sources, { budgetBytes: Math.floor(full.estimatedBytes * 0.8) });
  assert.notEqual(reduced.level.label, 'full');
  assert.ok(reduced.estimatedBytes <= full.estimatedBytes * 0.8);
  // z10 is the first thing to go away from the airports.
  const z10 = (p: typeof full) => p.tiles.filter((t) => tileIdToZxy(t.tileId)[0] === 10).length;
  assert.ok(z10(reduced) < z10(full));
  await assert.rejects(planCorridorPack(route, sources, { budgetBytes: 10_000 }), CorridorTooLargeError);
});

test('extractPack writes a readable archive with exactly the planned tiles', async () => {
  const { reader, requests } = memorySource(sourceArchive());
  const sources: CorridorSource[] = [{ id: 'eu', source: reader, minZoom: 7, maxZoom: 10 }];
  const plan = await planCorridorPack(route, sources, { budgetBytes: 64 * 2 ** 20 });
  const before = requests();
  const built = await extractPack(plan, sources, { codec: gzip });
  assert.ok(requests() - before < plan.tiles.length / 10, 'ranges are coalesced');
  assert.ok(built.byteLength <= plan.estimatedBytes, 'estimate is an upper bound');

  const pack = memorySource(concat(built.parts, built.byteLength)).reader;
  const h = await pack.header();
  assert.equal(h.minZoom, 7);
  assert.equal(h.maxZoom, 10);
  assert.equal(h.numAddressedTiles, plan.tiles.length);
  for (const t of plan.tiles.filter((_, i) => i % 37 === 0)) {
    assert.deepEqual(await pack.getTileBytes(t.tileId), payload(t.tileId));
  }
});

test('extractPack progress reaches 100 % with deduplicated tiles', async () => {
  const { reader } = memorySource(sourceArchive());
  const sources: CorridorSource[] = [{ id: 'eu', source: reader, minZoom: 7, maxZoom: 10 }];
  const plan = await planCorridorPack(route, sources, { budgetBytes: 64 * 2 ** 20 });
  // Make every tile share the first one's content, as ocean tiles do in real archives.
  const [first] = plan.tiles;
  const dedup = { ...plan, tiles: plan.tiles.map((t) => ({ ...t, offset: first!.offset, length: first!.length })) };
  let last: [number, number] = [0, 0];
  await extractPack(dedup, sources, { codec: gzip, onProgress: (done, total) => (last = [done, total]) });
  assert.deepEqual(last, [first!.length, first!.length]);
});
