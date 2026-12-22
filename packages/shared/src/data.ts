/**
 * Where Planar's offline data is published, and the manifest that describes it. Shared by the
 * data pipeline (tools/data), the EAS build and the app, so that moving the data to another host
 * (a CDN, an R2 bucket, a self-hosted instance) means changing DEFAULT_DATA_BASE_URL — or the
 * PLANAR_DATA_BASE_URL environment variable / the app setting — and nothing else.
 *
 * Layout on any host:
 *   <base>/data-latest/manifest.json      pointer to the latest dated release
 *   <base>/<tag>/<name>                   files of one release (tag = data-YYYYMMDD)
 * which is exactly GitHub Releases' `releases/download/<tag>/<asset>` scheme.
 */

export const DEFAULT_DATA_BASE_URL = 'https://github.com/metrixmedia/planar-data/releases/download';
export const LATEST_DATA_TAG = 'data-latest';
export const MANIFEST_NAME = 'manifest.json';
export const DATA_MANIFEST_VERSION = 1;

/** Validate a public HTTPS endpoint before appending request data or resource paths. */
export function normalisePublicHttpsEndpoint(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('Endpoint must be a valid HTTPS address');
  }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password || url.search || url.hash) {
    throw new Error('Endpoint must use HTTPS and cannot include credentials or query values');
  }
  return url.toString().replace(/\/+$/, '');
}

/** The normalised endpoint, or null when it is empty or unusable. For values typed or stored by the user. */
export function publicHttpsEndpointOrNull(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    return normalisePublicHttpsEndpoint(value);
  } catch {
    return null;
  }
}

/** Decision D10: maximum size of one pack downloaded to the phone. */
export const PACK_LIMIT_BYTES = 64 * 1024 * 1024;

/**
 * - `app`: bundled into the app at build time; `path` is relative to apps/mobile.
 * - `pack`: downloaded whole by the app (≤ PACK_LIMIT_BYTES).
 * - `source`: large archive the app only reads by HTTP Range to extract its own packs.
 */
export type DataFileRole = 'app' | 'pack' | 'source';

export interface DataFile {
  /** File name within its release (flat, unique). */
  name: string;
  role: DataFileRole;
  /** Install path relative to apps/mobile, for `app` files. */
  path?: string;
  bytes: number;
  sha256: string;
  pmtiles?: { minZoom: number; maxZoom: number; bounds: [number, number, number, number] };
}

export interface DataManifest {
  version: typeof DATA_MANIFEST_VERSION;
  /** Release holding the files (data-YYYYMMDD). */
  tag: string;
  createdAt: string;
  /** Upstream basemap build the PMTiles were extracted from. */
  source: string;
  attribution: string;
  files: DataFile[];
}

const trimSlash = (base: string) => base.replace(/\/+$/, '');

export function manifestUrl(base: string = DEFAULT_DATA_BASE_URL, tag: string = LATEST_DATA_TAG): string {
  return `${trimSlash(base)}/${tag}/${MANIFEST_NAME}`;
}

export function dataFileUrl(manifest: Pick<DataManifest, 'tag'>, file: Pick<DataFile, 'name'>, base: string = DEFAULT_DATA_BASE_URL): string {
  return `${trimSlash(base)}/${manifest.tag}/${encodeURIComponent(file.name)}`;
}

export function parseDataManifest(text: string): DataManifest {
  const m = JSON.parse(text) as DataManifest;
  if (m.version !== DATA_MANIFEST_VERSION) throw new Error(`unsupported data manifest version ${String(m.version)}`);
  if (typeof m.tag !== 'string' || !Array.isArray(m.files)) throw new Error('malformed data manifest');
  return m;
}
