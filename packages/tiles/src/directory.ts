import { ByteReader, ByteWriter } from './varint.ts';

/**
 * One directory entry. `runLength` = 0 marks a pointer to a leaf directory
 * (offset/length then index the leaf directory section).
 */
export interface Entry {
  tileId: number;
  offset: number;
  length: number;
  runLength: number;
}

/** Serialize entries (sorted by tileId) to the uncompressed directory format. */
export function serializeDirectory(entries: readonly Entry[]): Uint8Array {
  const w = new ByteWriter();
  w.varint(entries.length);
  let last = 0;
  for (const e of entries) {
    if (e.tileId < last) throw new Error('directory entries must be sorted by tileId');
    w.varint(e.tileId - last);
    last = e.tileId;
  }
  for (const e of entries) w.varint(e.runLength);
  for (const e of entries) w.varint(e.length);
  entries.forEach((e, i) => {
    const prev = entries[i - 1];
    if (i > 0 && prev && e.offset === prev.offset + prev.length) w.varint(0);
    else w.varint(e.offset + 1);
  });
  return w.bytes();
}

export function deserializeDirectory(bytes: Uint8Array): Entry[] {
  const r = new ByteReader(bytes);
  const n = r.varint();
  const entries: Entry[] = new Array(n);
  let last = 0;
  for (let i = 0; i < n; i++) {
    last += r.varint();
    entries[i] = { tileId: last, offset: 0, length: 0, runLength: 1 };
  }
  for (let i = 0; i < n; i++) entries[i]!.runLength = r.varint();
  for (let i = 0; i < n; i++) entries[i]!.length = r.varint();
  for (let i = 0; i < n; i++) {
    const v = r.varint();
    const prev = entries[i - 1];
    if (v === 0 && i > 0 && prev) entries[i]!.offset = prev.offset + prev.length;
    else entries[i]!.offset = v - 1;
  }
  return entries;
}

/**
 * Find the entry covering `tileId` (exact match, inside a run, or the leaf pointer whose
 * range may contain it). Returns undefined if no entry can contain the tile.
 */
export function findEntry(entries: readonly Entry[], tileId: number): Entry | undefined {
  let lo = 0;
  let hi = entries.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = entries[mid]!.tileId - tileId;
    if (c === 0) return entries[mid];
    if (c < 0) lo = mid + 1;
    else hi = mid - 1;
  }
  // `hi` is now the last entry with tileId < target.
  const cand = hi >= 0 ? entries[hi] : undefined;
  if (!cand) return undefined;
  if (cand.runLength === 0) return cand; // leaf pointer: the tile may be inside
  if (tileId - cand.tileId < cand.runLength) return cand;
  return undefined;
}
