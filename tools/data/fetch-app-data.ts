/**
 * Installs the offline data bundled into the app (airports.db, pois.db, timezones.db, world map z0–5, fonts)
 * from the latest data release, verifying each file's size and SHA-256. Used by the EAS build
 * (eas-build-post-install), where the git-ignored data is otherwise missing; much faster and
 * more reproducible than rebuilding it from the upstream sources.
 *
 *   [PLANAR_DATA_BASE_URL=https://…] node tools/data/fetch-app-data.ts
 */
import { createHash } from 'node:crypto';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import {
  dataFileUrl,
  DEFAULT_DATA_BASE_URL,
  manifestUrl,
  parseDataManifest,
  type DataFile,
  type DataManifest,
} from '@planar/shared';
import { USER_AGENT } from './protomaps.ts';

type Fetch = (url: string) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }>;

/** Install path of an app file, refusing anything that would escape the app directory. */
export function installPath(root: string, file: DataFile): string {
  if (!file.path) throw new Error(`${file.name}: app file without path`);
  const base = resolve(root);
  const target = resolve(base, file.path);
  if (!target.startsWith(base + sep)) throw new Error(`${file.name}: path escapes the app directory`);
  return target;
}

export function verify(file: DataFile, bytes: Uint8Array): void {
  if (bytes.length !== file.bytes) throw new Error(`${file.name}: ${bytes.length} B, expected ${file.bytes} B`);
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (digest !== file.sha256) throw new Error(`${file.name}: SHA-256 mismatch`);
}

/** Download, verify and install every `app` file. Each file is written atomically. */
export async function installAppFiles(manifest: DataManifest, root: string, fetchImpl: Fetch, base = DEFAULT_DATA_BASE_URL): Promise<number> {
  let total = 0;
  for (const file of manifest.files.filter((f) => f.role === 'app')) {
    const target = installPath(root, file);
    const res = await fetchImpl(dataFileUrl(manifest, file, base));
    if (!res.ok) throw new Error(`${file.name}: HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    verify(file, bytes);
    mkdirSync(dirname(target), { recursive: true });
    const tmp = `${target}.download`;
    writeFileSync(tmp, bytes);
    renameSync(tmp, target);
    total += bytes.length;
  }
  return total;
}

if (import.meta.main) {
  const base = process.env.PLANAR_DATA_BASE_URL || DEFAULT_DATA_BASE_URL;
  const get: Fetch = (url) => fetch(url, { headers: USER_AGENT });
  const res = await get(manifestUrl(base));
  if (!res.ok) throw new Error(`${manifestUrl(base)}: HTTP ${res.status}`);
  const manifest = parseDataManifest(new TextDecoder().decode(await res.arrayBuffer()));
  const bytes = await installAppFiles(manifest, resolve(import.meta.dirname, '../../apps/mobile'), get, base);
  console.log(`installed app data from ${manifest.tag} (${(bytes / 1e6).toFixed(1)} MB, source ${manifest.source})`);
}
