/**
 * Access to the published offline data (manifest + files), over plain HTTPS with Range requests.
 * The host comes from the settings (or the project default), so moving to a CDN needs no change
 * here.
 */
import {
  dataFileUrl,
  DEFAULT_DATA_BASE_URL,
  manifestUrl,
  parseDataManifest,
  type DataFile,
  type DataManifest,
} from '@planar/shared';
import { Compression, PMTilesReader, type Codec } from '@planar/tiles';
import { gunzipSync, gzipSync } from 'fflate';
import { useSettings } from '@/settings/store';

/** PMTiles directories and metadata are gzip-compressed; fflate runs under Hermes. */
export const gzip: Codec = {
  compression: Compression.Gzip,
  compress: (d) => gzipSync(d),
  decompress: (d) => gunzipSync(d),
};

export const dataBaseUrl = () => useSettings.getState().dataBaseUrl ?? DEFAULT_DATA_BASE_URL;

export class HttpError extends Error {
  readonly status: number;
  constructor(url: string, status: number) {
    super(`HTTP ${status} for ${url}`);
    this.name = 'HttpError';
    this.status = status;
  }
}

export async function fetchManifest(base = dataBaseUrl()): Promise<DataManifest> {
  const url = manifestUrl(base);
  const res = await fetch(url);
  if (!res.ok) throw new HttpError(url, res.status);
  return parseDataManifest(await res.text());
}

export const fileUrl = (manifest: DataManifest, file: DataFile) => dataFileUrl(manifest, file, dataBaseUrl());

/** Range reader over HTTPS. GitHub redirects release assets; fetch follows with the header. */
export function httpRangeReader(url: string) {
  return async (offset: number, length: number): Promise<Uint8Array> => {
    const res = await fetch(url, { headers: { Range: `bytes=${offset}-${offset + length - 1}` } });
    if (res.status !== 206) throw new HttpError(url, res.status);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length !== length) throw new Error(`short read ${bytes.length}/${length} from ${url}`);
    return bytes;
  };
}

export function remoteArchive(manifest: DataManifest, file: DataFile): PMTilesReader {
  return new PMTilesReader(httpRangeReader(fileUrl(manifest, file)), gzip);
}
