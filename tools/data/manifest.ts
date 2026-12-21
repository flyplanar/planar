/**
 * Builds the manifest of a data release (format in @planar/shared, data.ts): every published
 * file with its size, SHA-256 and, for PMTiles, its zoom range and bounds. It enforces the size
 * rules before anything is published:
 *   - a pack downloaded to the phone is at most 64 MiB (decision D10 of the scoping document);
 *   - any file stays below GitHub's 2 GiB release asset limit.
 *
 *   node tools/data/manifest.ts --tag data-YYYYMMDD --source URL --out dist/manifest.json \
 *     [--app] [--list-assets dist/assets.tsv] pack:world-z6.pmtiles=PATH source:world-z9.pmtiles=PATH …
 *
 * `--app` adds the data bundled into the app (see appFileInputs), as built by `npm run data`.
 */
import { createHash } from 'node:crypto';
import { createReadStream, openSync, readSync, closeSync, statSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  DATA_MANIFEST_VERSION,
  PACK_LIMIT_BYTES,
  type DataFile,
  type DataFileRole,
  type DataManifest,
} from '@planar/shared';
import { decodeHeader, HEADER_SIZE } from '@planar/tiles';
import { FONT_RANGES, FONT_STACKS } from './fonts.ts';

/** GitHub refuses release assets of 2 GiB or more. */
export const RELEASE_ASSET_LIMIT_BYTES = 2 * 1024 * 1024 * 1024 - 1;

export const ATTRIBUTION =
  'Map data © OpenStreetMap contributors (ODbL), basemap by Protomaps; airports from OurAirports (public domain); airlines from Soaring Symbols v0.6.6 (MIT, https://github.com/soaring-symbols/soaring-symbols) and Wikidata (CC0, https://www.wikidata.org/); offline POIs from Natural Earth (public domain) and GeoNames (CC BY 4.0, https://www.geonames.org/); fonts Noto Sans (SIL OFL 1.1).';

export interface FileInput {
  role: DataFileRole;
  /** `app`: install path (e.g. assets/data/airports.db). Others: asset name. */
  target: string;
  file: string;
}

/** Parse `role:target=path`. */
export function parseFileArg(arg: string): FileInput {
  const m = /^(app|pack|source):([^=]+)=(.+)$/.exec(arg);
  if (!m) throw new Error(`expected role:target=path, got "${arg}"`);
  return { role: m[1] as DataFileRole, target: m[2]!, file: m[3]! };
}

const MOBILE_DIR = resolve(import.meta.dirname, '../../apps/mobile');

/** Files bundled into the app, as produced by the offline database and world-map builders. */
export function appFileInputs(mobileDir = MOBILE_DIR): FileInput[] {
  const targets = [
    'assets/data/airports.db',
    'assets/data/airlines.db',
    'assets/map/world.pmtiles',
    ...FONT_STACKS.flatMap((s) => FONT_RANGES.map((r) => `assets/map/fonts/${s.id}/${r}.pbf`)),
  ];
  return targets.map((target) => ({ role: 'app', target, file: resolve(mobileDir, target) }));
}

/** Flat, unique release asset name for an app file (`assets/map/fonts/x/0-255.pbf` → `app-assets-map-fonts-x-0-255.pbf`). */
export function assetName(input: FileInput): string {
  return input.role === 'app' ? `app-${input.target.replaceAll('/', '-')}` : input.target;
}

/** Size rules, applied before anything is published. Returns the list of violations. */
export function checkLimits(files: readonly Pick<DataFile, 'name' | 'role' | 'bytes'>[]): string[] {
  const errors: string[] = [];
  const names = new Set<string>();
  for (const f of files) {
    if (names.has(f.name)) errors.push(`${f.name}: duplicate asset name`);
    names.add(f.name);
    if (f.bytes > RELEASE_ASSET_LIMIT_BYTES) errors.push(`${f.name}: ${f.bytes} B exceeds GitHub's 2 GiB asset limit`);
    if (f.role === 'pack' && f.bytes > PACK_LIMIT_BYTES) {
      errors.push(`${f.name}: ${(f.bytes / 2 ** 20).toFixed(1)} MiB exceeds the 64 MiB pack limit (D10)`);
    }
  }
  return errors;
}

async function sha256(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

function pmtilesInfo(file: string): DataFile['pmtiles'] {
  const fd = openSync(file, 'r');
  try {
    const buf = new Uint8Array(HEADER_SIZE);
    readSync(fd, buf, 0, HEADER_SIZE, 0);
    const h = decodeHeader(buf);
    return { minZoom: h.minZoom, maxZoom: h.maxZoom, bounds: [h.minLon, h.minLat, h.maxLon, h.maxLat] };
  } finally {
    closeSync(fd);
  }
}

export async function describeFile(input: FileInput): Promise<DataFile> {
  const entry: DataFile = {
    name: assetName(input),
    role: input.role,
    bytes: statSync(input.file).size,
    sha256: await sha256(input.file),
  };
  if (input.role === 'app') entry.path = input.target;
  if (input.file.endsWith('.pmtiles')) entry.pmtiles = pmtilesInfo(input.file);
  return entry;
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      tag: { type: 'string' },
      source: { type: 'string' },
      out: { type: 'string' },
      'list-assets': { type: 'string' },
      app: { type: 'boolean' },
    },
  });
  if (!values.tag || !values.source || !values.out) throw new Error('--tag, --source and --out are required');
  const inputs = [...(values.app ? appFileInputs() : []), ...positionals.map(parseFileArg)];
  const files: DataFile[] = [];
  for (const input of inputs) files.push(await describeFile(input));
  const errors = checkLimits(files);
  if (errors.length) {
    for (const e of errors) console.error(`✖ ${e}`);
    process.exit(1);
  }
  const manifest: DataManifest = {
    version: DATA_MANIFEST_VERSION,
    tag: values.tag,
    createdAt: new Date().toISOString(),
    source: values.source,
    attribution: ATTRIBUTION,
    files,
  };
  writeFileSync(values.out, `${JSON.stringify(manifest, null, 2)}\n`);
  // "asset-name<TAB>path" lines, so the workflow uploads each file under its manifest name.
  if (values['list-assets']) {
    writeFileSync(values['list-assets'], inputs.map((i) => `${assetName(i)}\t${i.file}`).join('\n') + '\n');
  }
  for (const f of files) {
    console.log(`${f.name.padEnd(48)} ${(f.bytes / 2 ** 20).toFixed(1).padStart(8)} MiB  ${f.role}`);
  }
  console.log(`→ ${basename(values.out)}: ${files.length} files`);
}
