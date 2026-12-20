import type { Codec } from './codec.ts';
import { serializeDirectory, type Entry } from './directory.ts';
import { encodeHeader, HEADER_SIZE, ROOT_SIZE_LIMIT, type Header } from './header.ts';

/** A run of `runLength` consecutive tiles sharing the same content. */
export interface TileRun {
  tileId: number;
  runLength: number;
  /** Identity of the content, for deduplication (e.g. source offset or a hash). */
  key: string;
  data: Uint8Array;
}

export type ArchiveInfo = Pick<
  Header,
  | 'tileCompression'
  | 'tileType'
  | 'minZoom'
  | 'maxZoom'
  | 'minLon'
  | 'minLat'
  | 'maxLon'
  | 'maxLat'
  | 'centerZoom'
  | 'centerLon'
  | 'centerLat'
>;

export interface BuiltArchive {
  header: Header;
  /** Write these parts back to back to obtain the archive. */
  parts: Uint8Array[];
  byteLength: number;
}

function buildDirectories(
  entries: Entry[],
  codec: Codec,
): { root: Uint8Array; leaves: Uint8Array } {
  const rootBudget = ROOT_SIZE_LIMIT - HEADER_SIZE;
  const flat = codec.compress(serializeDirectory(entries));
  if (flat.length <= rootBudget) return { root: flat, leaves: new Uint8Array(0) };

  for (let leafSize = 4096; ; leafSize = Math.ceil(leafSize * 1.2)) {
    const leafParts: Uint8Array[] = [];
    const rootEntries: Entry[] = [];
    let offset = 0;
    for (let i = 0; i < entries.length; i += leafSize) {
      const chunk = entries.slice(i, i + leafSize);
      const leaf = codec.compress(serializeDirectory(chunk));
      rootEntries.push({ tileId: chunk[0]!.tileId, offset, length: leaf.length, runLength: 0 });
      leafParts.push(leaf);
      offset += leaf.length;
    }
    const root = codec.compress(serializeDirectory(rootEntries));
    if (root.length <= rootBudget) return { root, leaves: concat(leafParts, offset) };
  }
}

export function concat(parts: readonly Uint8Array[], total?: number): Uint8Array {
  const size = total ?? parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(size);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/**
 * Build a clustered PMTiles v3 archive. `runs` must be sorted by tileId and must not overlap.
 * Contents with the same `key` are stored once.
 */
export function buildArchive(
  runs: Iterable<TileRun>,
  info: ArchiveInfo,
  metadata: unknown,
  codec: Codec,
): BuiltArchive {
  const entries: Entry[] = [];
  const dataParts: Uint8Array[] = [];
  const offsetsByKey = new Map<string, { offset: number; length: number }>();
  let dataLength = 0;
  let addressed = 0;
  let nextId = 0;

  for (const run of runs) {
    if (run.runLength < 1) throw new Error('runLength must be ≥ 1');
    if (run.tileId < nextId) throw new Error('tile runs must be sorted and non-overlapping');
    nextId = run.tileId + run.runLength;
    addressed += run.runLength;

    let stored = offsetsByKey.get(run.key);
    if (!stored) {
      stored = { offset: dataLength, length: run.data.length };
      offsetsByKey.set(run.key, stored);
      dataParts.push(run.data);
      dataLength += run.data.length;
    }
    const last = entries[entries.length - 1];
    if (
      last &&
      last.offset === stored.offset &&
      last.length === stored.length &&
      last.tileId + last.runLength === run.tileId
    ) {
      last.runLength += run.runLength;
    } else {
      entries.push({ tileId: run.tileId, offset: stored.offset, length: stored.length, runLength: run.runLength });
    }
  }

  const { root, leaves } = buildDirectories(entries, codec);
  const meta = codec.compress(new TextEncoder().encode(JSON.stringify(metadata ?? {})));

  const rootOffset = HEADER_SIZE;
  const metaOffset = rootOffset + root.length;
  const leafOffset = metaOffset + meta.length;
  const tileOffset = leafOffset + leaves.length;

  const header: Header = {
    ...info,
    rootDirectoryOffset: rootOffset,
    rootDirectoryLength: root.length,
    jsonMetadataOffset: metaOffset,
    jsonMetadataLength: meta.length,
    leafDirectoryOffset: leafOffset,
    leafDirectoryLength: leaves.length,
    tileDataOffset: tileOffset,
    tileDataLength: dataLength,
    numAddressedTiles: addressed,
    numTileEntries: entries.length,
    numTileContents: offsetsByKey.size,
    clustered: true,
    internalCompression: codec.compression,
  };
  const parts = [encodeHeader(header), root, meta, leaves, ...dataParts];
  return { header, parts, byteLength: tileOffset + dataLength };
}
