import type { Codec } from './codec.ts';
import { deserializeDirectory, findEntry, type Entry } from './directory.ts';
import { Compression, decodeHeader, HEADER_SIZE, type Header } from './header.ts';

/** Random access to the archive bytes: a file handle, or HTTP Range requests. */
export type RangeReader = (offset: number, length: number) => Promise<Uint8Array>;

const MAX_DEPTH = 4;

export class PMTilesReader {
  private headerPromise: Promise<Header> | undefined;
  /** Directories by absolute offset: a corridor looks up thousands of tiles in the same leaves. */
  private readonly directories = new Map<number, Promise<Entry[]>>();
  private readonly read: RangeReader;
  private readonly codec: Pick<Codec, 'compression' | 'decompress'>;

  /** `codec` decodes the archive's internal compression (directories and metadata). */
  constructor(read: RangeReader, codec: Pick<Codec, 'compression' | 'decompress'>) {
    this.read = read;
    this.codec = codec;
  }

  header(): Promise<Header> {
    this.headerPromise ??= this.read(0, HEADER_SIZE)
      .then(decodeHeader)
      .then((h) => {
        if (h.internalCompression !== this.codec.compression && h.internalCompression !== Compression.None) {
          throw new Error(
            `PMTiles internal compression ${h.internalCompression} is not supported by this codec (${this.codec.compression})`,
          );
        }
        return h;
      });
    return this.headerPromise;
  }

  private async inflate(bytes: Uint8Array): Promise<Uint8Array> {
    const h = await this.header();
    return h.internalCompression === Compression.None ? bytes : this.codec.decompress(bytes);
  }

  async metadata(): Promise<unknown> {
    const h = await this.header();
    if (h.jsonMetadataLength === 0) return {};
    const raw = await this.read(h.jsonMetadataOffset, h.jsonMetadataLength);
    return JSON.parse(new TextDecoder().decode(await this.inflate(raw)));
  }

  private directory(offset: number, length: number): Promise<Entry[]> {
    let dir = this.directories.get(offset);
    if (!dir) {
      dir = this.read(offset, length).then(async (raw) => deserializeDirectory(await this.inflate(raw)));
      dir.catch(() => this.directories.delete(offset));
      this.directories.set(offset, dir);
    }
    return dir;
  }

  /** Raw bytes of the tile data section, `offset` relative to its start (as in entries). */
  async readTileData(offset: number, length: number): Promise<Uint8Array> {
    const h = await this.header();
    return this.read(h.tileDataOffset + offset, length);
  }

  /** Entry for one tile, or undefined if the archive has no such tile. */
  async getEntry(tileId: number): Promise<Entry | undefined> {
    const h = await this.header();
    let entries = await this.directory(h.rootDirectoryOffset, h.rootDirectoryLength);
    for (let depth = 0; depth < MAX_DEPTH; depth++) {
      const e = findEntry(entries, tileId);
      if (!e) return undefined;
      if (e.runLength > 0) return e;
      entries = await this.directory(h.leafDirectoryOffset + e.offset, e.length);
    }
    throw new Error('directory nesting too deep');
  }

  /**
   * All tile entries intersecting [minId, maxIdExclusive), clipped to that range,
   * sorted by tileId. Offsets are relative to the tile data section.
   */
  async entriesInRange(minId: number, maxIdExclusive: number): Promise<Entry[]> {
    const h = await this.header();
    const out: Entry[] = [];
    const walk = async (entries: Entry[], depth: number): Promise<void> => {
      if (depth > MAX_DEPTH) throw new Error('directory nesting too deep');
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i]!;
        if (e.runLength === 0) {
          // A leaf covers [e.tileId, next.tileId).
          const end = entries[i + 1]?.tileId ?? Number.MAX_SAFE_INTEGER;
          if (end <= minId || e.tileId >= maxIdExclusive) continue;
          await walk(await this.directory(h.leafDirectoryOffset + e.offset, e.length), depth + 1);
          continue;
        }
        const start = Math.max(e.tileId, minId);
        const stop = Math.min(e.tileId + e.runLength, maxIdExclusive);
        if (start < stop) out.push({ tileId: start, offset: e.offset, length: e.length, runLength: stop - start });
      }
    };
    await walk(await this.directory(h.rootDirectoryOffset, h.rootDirectoryLength), 0);
    return out;
  }

  /** Raw (still tile-compressed) bytes of one tile. */
  async getTileBytes(tileId: number): Promise<Uint8Array | undefined> {
    const e = await this.getEntry(tileId);
    if (!e) return undefined;
    const h = await this.header();
    return this.read(h.tileDataOffset + e.offset, e.length);
  }
}

/**
 * Group byte ranges so that gaps up to `maxGap` are fetched in the same request.
 * Returns spans [start, end) over the tile data section.
 */
export function coalesceRanges(
  entries: readonly Pick<Entry, 'offset' | 'length'>[],
  maxGap: number,
): { start: number; end: number }[] {
  const sorted = [...entries].sort((a, b) => a.offset - b.offset);
  const spans: { start: number; end: number }[] = [];
  for (const e of sorted) {
    const last = spans[spans.length - 1];
    const end = e.offset + e.length;
    if (last && e.offset <= last.end + maxGap) last.end = Math.max(last.end, end);
    else spans.push({ start: e.offset, end });
  }
  return spans;
}
