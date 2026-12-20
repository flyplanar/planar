/**
 * Protomaps daily planet builds (https://maps.protomaps.com/builds). Protomaps discourages
 * hotlinking: only this data pipeline reads them, then republishes on GitHub Releases.
 *
 *   node tools/data/protomaps.ts [YYYYMMDD]   → prints the URL of the latest available build
 */
import { gunzipSync, gzipSync } from 'node:zlib';
import { Compression, type Codec } from '@planar/tiles';

export const USER_AGENT = { 'User-Agent': 'planar-data-build (+https://github.com/metrixmedia/planar)' };

export const gzip: Codec = {
  compression: Compression.Gzip,
  compress: (d) => new Uint8Array(gzipSync(d)),
  decompress: (d) => new Uint8Array(gunzipSync(d)),
};

/** URL of the requested build, or of the most recent one of the last 8 days. */
export async function findBuild(explicit?: string): Promise<string> {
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
    const res = await fetch(url, { method: 'HEAD', headers: USER_AGENT });
    if (res.ok) return url;
  }
  throw new Error(`no Protomaps build found for ${candidates.join(', ')}`);
}

if (import.meta.main) console.log(await findBuild(process.argv[2]));
