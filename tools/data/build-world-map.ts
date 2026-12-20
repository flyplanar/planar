/**
 * Extracts the world basemap (zooms 0–5, ≈15 MB) from a Protomaps daily planet build into
 * apps/mobile/assets/map/world.pmtiles, and downloads the label fonts (Noto, OFL) it needs.
 * Reads the planet with HTTP Range requests: only the needed directories and tiles are fetched.
 *
 *   node tools/data/build-world-map.ts [YYYYMMDD]
 */
import { mkdirSync, writeFileSync, statSync, createWriteStream } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  buildArchive,
  coalesceRanges,
  Compression,
  PMTilesReader,
  zoomBase,
  type Codec,
  type TileRun,
} from '@planar/tiles';
import { FONT_RANGES, FONT_STACKS } from './fonts.ts';

const MAX_ZOOM = 5;
const MAP_DIR = resolve(import.meta.dirname, '../../apps/mobile/assets/map');
const UA = { 'User-Agent': 'planar-data-build (+https://github.com/hugofnm/planar)' };

const gzip: Codec = {
  compression: Compression.Gzip,
  compress: (d) => new Uint8Array(gzipSync(d)),
  decompress: (d) => new Uint8Array(gunzipSync(d)),
};

async function findBuild(explicit?: string): Promise<string> {
  const candidates: string[] = [];
  if (explicit) candidates.push(explicit);
  else {
    for (let back = 0; back < 8; back++) {
      const d = new Date(Date.now() - back * 86_400_000);
      candidates.push(d.toISOString().slice(0, 10).replaceAll('-', ''));
    }
  }
  for (const date of candidates) {
    const url = `https://build.protomaps.com/${date}.pmtiles`;
    const res = await fetch(url, { method: 'HEAD', headers: UA });
    if (res.ok) return url;
  }
  throw new Error(`no Protomaps build found for ${candidates.join(', ')}`);
}

function rangeReader(url: string) {
  return async (offset: number, length: number): Promise<Uint8Array> => {
    const res = await fetch(url, { headers: { ...UA, Range: `bytes=${offset}-${offset + length - 1}` } });
    if (res.status !== 206) throw new Error(`Range request failed: HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length !== length) throw new Error(`short read: ${buf.length}/${length}`);
    return buf;
  };
}

async function buildWorld(url: string): Promise<void> {
  const read = rangeReader(url);
  const reader = new PMTilesReader(read, gzip);
  const h = await reader.header();
  if (h.tileCompression !== Compression.Gzip) throw new Error('expected gzip-compressed tiles');
  if (h.internalCompression !== Compression.Gzip) throw new Error('expected gzip-compressed directories');

  const entries = await reader.entriesInRange(0, zoomBase(MAX_ZOOM + 1));
  const spans = coalesceRanges(entries, 256 * 1024);
  const chunks = new Map<number, Uint8Array>();
  for (const s of spans) chunks.set(s.start, await read(h.tileDataOffset + s.start, s.end - s.start));
  const spanStarts = [...chunks.keys()].sort((a, b) => a - b);
  const sliceOf = (offset: number, length: number): Uint8Array => {
    let lo = 0;
    for (const start of spanStarts) if (start <= offset) lo = start;
    return chunks.get(lo)!.subarray(offset - lo, offset - lo + length);
  };

  const runs: TileRun[] = entries.map((e) => ({
    tileId: e.tileId,
    runLength: e.runLength,
    key: String(e.offset),
    data: sliceOf(e.offset, e.length),
  }));
  const sourceMeta = (await reader.metadata()) as Record<string, unknown>;
  const built = buildArchive(
    runs,
    {
      tileCompression: h.tileCompression,
      tileType: h.tileType,
      minZoom: 0,
      maxZoom: MAX_ZOOM,
      minLon: -180,
      minLat: -85.0511287,
      maxLon: 180,
      maxLat: 85.0511287,
      centerZoom: 2,
      centerLon: 0,
      centerLat: 30,
    },
    { ...sourceMeta, planar: { source: url, maxzoom: MAX_ZOOM, builtAt: new Date().toISOString() } },
    gzip,
  );

  mkdirSync(MAP_DIR, { recursive: true });
  const out = resolve(MAP_DIR, 'world.pmtiles');
  const stream = createWriteStream(out);
  for (const p of built.parts) stream.write(p);
  await new Promise<void>((ok, ko) => stream.end((err?: Error | null) => (err ? ko(err) : ok())));
  console.log(
    `world.pmtiles: z0–${MAX_ZOOM}, ${built.header.numAddressedTiles} tiles, ` +
      `${(statSync(out).size / 1e6).toFixed(1)} MB (${spans.length} range requests) from ${url}`,
  );
}

async function downloadFonts(): Promise<void> {
  let bytes = 0;
  for (const stack of FONT_STACKS) {
    for (const range of FONT_RANGES) {
      const url = `https://protomaps.github.io/basemaps-assets/fonts/${encodeURIComponent(stack.name)}/${range}.pbf`;
      const res = await fetch(url, { headers: UA });
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      const out = resolve(MAP_DIR, 'fonts', stack.id, `${range}.pbf`);
      mkdirSync(dirname(out), { recursive: true });
      const buf = new Uint8Array(await res.arrayBuffer());
      writeFileSync(out, buf);
      bytes += buf.length;
    }
  }
  console.log(`fonts: ${FONT_STACKS.length} stacks × ${FONT_RANGES.length} ranges, ${(bytes / 1e6).toFixed(1)} MB`);
}

const url = await findBuild(process.argv[2]);
await buildWorld(url);
await downloadFonts();
