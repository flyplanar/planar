/**
 * Access to the published offline data (manifest + files), over plain HTTPS with Range requests.
 * The host comes from the settings (or the project default), so moving to a CDN needs no change
 * here.
 */
import {
  dataFileUrl,
  DEFAULT_DATA_BASE_URL,
  manifestUrl,
  normalisePublicHttpsEndpoint,
  parseDataManifest,
  publicHttpsEndpointOrNull,
  type DataFile,
  type DataManifest,
} from '@planar/shared';
import { Compression, PMTilesReader, type Codec } from '@planar/tiles';
import { gunzipSync, gzipSync } from 'fflate';
import { useSettings } from '@/settings/store';
import { requestWithTimeout } from '@/network/request';

const REQUEST_TIMEOUT_MS = 20_000;

/** PMTiles directories and metadata are gzip-compressed; fflate runs under Hermes. */
export const gzip: Codec = {
  compression: Compression.Gzip,
  compress: (d) => gzipSync(d),
  decompress: (d) => gunzipSync(d),
};

/** The host in use: the one from the settings when it is valid, else the project's. */
export const dataBaseUrl = () => publicHttpsEndpointOrNull(useSettings.getState().dataBaseUrl) ?? DEFAULT_DATA_BASE_URL;

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(status === 404 ? 'Data source not found' : `Data source request failed with HTTP ${status}`);
    this.name = 'HttpError';
    this.status = status;
  }
}

export async function fetchManifest(base = dataBaseUrl()): Promise<DataManifest> {
  const url = manifestUrl(normalisePublicHttpsEndpoint(base));
  const result = await requestWithTimeout(url, {}, REQUEST_TIMEOUT_MS, async (res) => ({
    status: res.status,
    ok: res.ok,
    text: await res.text(),
  }));
  if (!result.ok) throw new HttpError(result.status);
  return parseDataManifest(result.text);
}

export const fileUrl = (manifest: DataManifest, file: DataFile) => dataFileUrl(manifest, file, dataBaseUrl());

/** Range reader over HTTPS. GitHub redirects release assets; fetch follows with the header. */
export function httpRangeReader(url: string) {
  return async (offset: number, length: number): Promise<Uint8Array> => {
    const result = await requestWithTimeout(
      url,
      { headers: { Range: `bytes=${offset}-${offset + length - 1}` } },
      REQUEST_TIMEOUT_MS,
      async (res) => ({ status: res.status, bytes: new Uint8Array(await res.arrayBuffer()) }),
    );
    if (result.status !== 206) throw new HttpError(result.status);
    const bytes = result.bytes;
    if (bytes.length !== length) throw new Error(`Offline map data was incomplete (${bytes.length}/${length} bytes).`);
    return bytes;
  };
}

export function remoteArchive(manifest: DataManifest, file: DataFile): PMTilesReader {
  return new PMTilesReader(httpRangeReader(fileUrl(manifest, file)), gzip);
}
