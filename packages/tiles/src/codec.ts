import type { Compression } from './header.ts';

/** Compression is injected: zlib in Node, fflate (or native) in React Native. */
export interface Codec {
  readonly compression: Compression;
  compress(data: Uint8Array): Uint8Array;
  decompress(data: Uint8Array): Uint8Array;
}
