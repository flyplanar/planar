/** PMTiles v3 fixed-size header (127 bytes). */

export const HEADER_SIZE = 127;
/** Header + root directory must fit in the first 16 KiB of the archive. */
export const ROOT_SIZE_LIMIT = 16_384;

export const Compression = { Unknown: 0, None: 1, Gzip: 2, Brotli: 3, Zstd: 4 } as const;
export type Compression = (typeof Compression)[keyof typeof Compression];

export const TileType = { Unknown: 0, Mvt: 1, Png: 2, Jpeg: 3, Webp: 4, Avif: 5 } as const;
export type TileType = (typeof TileType)[keyof typeof TileType];

export interface Header {
  rootDirectoryOffset: number;
  rootDirectoryLength: number;
  jsonMetadataOffset: number;
  jsonMetadataLength: number;
  leafDirectoryOffset: number;
  leafDirectoryLength: number;
  tileDataOffset: number;
  tileDataLength: number;
  numAddressedTiles: number;
  numTileEntries: number;
  numTileContents: number;
  clustered: boolean;
  internalCompression: Compression;
  tileCompression: Compression;
  tileType: TileType;
  minZoom: number;
  maxZoom: number;
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
  centerZoom: number;
  centerLon: number;
  centerLat: number;
}

const MAGIC = [0x50, 0x4d, 0x54, 0x69, 0x6c, 0x65, 0x73]; // "PMTiles"

// 64-bit fields via two 32-bit halves: avoids BigInt DataView methods, whose Hermes support is uneven.
function u64(view: DataView, offset: number): number {
  const lo = view.getUint32(offset, true);
  const hi = view.getUint32(offset + 4, true);
  if (hi >= 2 ** 21) throw new RangeError('u64 field exceeds 2^53');
  return hi * 2 ** 32 + lo;
}

function setU64(view: DataView, offset: number, n: number): void {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError(`invalid u64 ${n}`);
  view.setUint32(offset, n % 2 ** 32, true);
  view.setUint32(offset + 4, Math.floor(n / 2 ** 32), true);
}

export function decodeHeader(bytes: Uint8Array): Header {
  if (bytes.length < HEADER_SIZE) throw new RangeError('buffer shorter than a PMTiles header');
  for (let i = 0; i < MAGIC.length; i++) {
    if (bytes[i] !== MAGIC[i]) throw new Error('not a PMTiles archive (bad magic)');
  }
  if (bytes[7] !== 3) throw new Error(`unsupported PMTiles version ${bytes[7]}`);
  const v = new DataView(bytes.buffer, bytes.byteOffset, HEADER_SIZE);
  return {
    rootDirectoryOffset: u64(v, 8),
    rootDirectoryLength: u64(v, 16),
    jsonMetadataOffset: u64(v, 24),
    jsonMetadataLength: u64(v, 32),
    leafDirectoryOffset: u64(v, 40),
    leafDirectoryLength: u64(v, 48),
    tileDataOffset: u64(v, 56),
    tileDataLength: u64(v, 64),
    numAddressedTiles: u64(v, 72),
    numTileEntries: u64(v, 80),
    numTileContents: u64(v, 88),
    clustered: v.getUint8(96) === 1,
    internalCompression: v.getUint8(97) as Compression,
    tileCompression: v.getUint8(98) as Compression,
    tileType: v.getUint8(99) as TileType,
    minZoom: v.getUint8(100),
    maxZoom: v.getUint8(101),
    minLon: v.getInt32(102, true) / 1e7,
    minLat: v.getInt32(106, true) / 1e7,
    maxLon: v.getInt32(110, true) / 1e7,
    maxLat: v.getInt32(114, true) / 1e7,
    centerZoom: v.getUint8(118),
    centerLon: v.getInt32(119, true) / 1e7,
    centerLat: v.getInt32(123, true) / 1e7,
  };
}

export function encodeHeader(h: Header): Uint8Array {
  const out = new Uint8Array(HEADER_SIZE);
  out.set(MAGIC, 0);
  out[7] = 3;
  const v = new DataView(out.buffer);
  const set64 = (o: number, n: number) => setU64(v, o, n);
  set64(8, h.rootDirectoryOffset);
  set64(16, h.rootDirectoryLength);
  set64(24, h.jsonMetadataOffset);
  set64(32, h.jsonMetadataLength);
  set64(40, h.leafDirectoryOffset);
  set64(48, h.leafDirectoryLength);
  set64(56, h.tileDataOffset);
  set64(64, h.tileDataLength);
  set64(72, h.numAddressedTiles);
  set64(80, h.numTileEntries);
  set64(88, h.numTileContents);
  v.setUint8(96, h.clustered ? 1 : 0);
  v.setUint8(97, h.internalCompression);
  v.setUint8(98, h.tileCompression);
  v.setUint8(99, h.tileType);
  v.setUint8(100, h.minZoom);
  v.setUint8(101, h.maxZoom);
  const e7 = (deg: number) => Math.round(deg * 1e7);
  v.setInt32(102, e7(h.minLon), true);
  v.setInt32(106, e7(h.minLat), true);
  v.setInt32(110, e7(h.maxLon), true);
  v.setInt32(114, e7(h.maxLat), true);
  v.setUint8(118, h.centerZoom);
  v.setInt32(119, e7(h.centerLon), true);
  v.setInt32(123, e7(h.centerLat), true);
  return out;
}
