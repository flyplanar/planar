import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dataFileUrl, manifestUrl, PACK_LIMIT_BYTES, parseDataManifest, type DataFile, type DataManifest } from '@planar/shared';
import { installAppFiles, installPath } from './fetch-app-data.ts';
import { appFileInputs, assetName, checkLimits, parseFileArg } from './manifest.ts';

const MiB = 2 ** 20;

test('parseFileArg and assetName give flat, unique release names', () => {
  const font = parseFileArg('app:assets/map/fonts/noto-sans-regular/0-255.pbf=/tmp/x.pbf');
  assert.deepEqual(font, { role: 'app', target: 'assets/map/fonts/noto-sans-regular/0-255.pbf', file: '/tmp/x.pbf' });
  assert.equal(assetName(font), 'app-assets-map-fonts-noto-sans-regular-0-255.pbf');
  assert.equal(assetName(parseFileArg('pack:world-z6.pmtiles=/tmp/w.pmtiles')), 'world-z6.pmtiles');
  assert.throws(() => parseFileArg('world.pmtiles'));
});

test('checkLimits enforces the 64 MiB pack limit and the 2 GiB asset limit', () => {
  assert.deepEqual(checkLimits([{ name: 'world-z6.pmtiles', role: 'pack', bytes: 45 * MiB }]), []);
  assert.equal(checkLimits([{ name: 'big.pmtiles', role: 'pack', bytes: PACK_LIMIT_BYTES + 1 }]).length, 1);
  // Sources may be large (read by Range), but not past GitHub's limit.
  assert.deepEqual(checkLimits([{ name: 'world-z9.pmtiles', role: 'source', bytes: 1600 * MiB }]), []);
  assert.equal(checkLimits([{ name: 'z10.pmtiles', role: 'source', bytes: 2048 * MiB }]).length, 1);
  assert.equal(checkLimits([{ name: 'a', role: 'app', bytes: 1 }, { name: 'a', role: 'app', bytes: 1 }]).length, 1);
});

function fileOf(name: string, path: string, content: string): DataFile {
  const bytes = Buffer.from(content);
  return {
    name,
    role: 'app',
    path,
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

const manifestOf = (files: DataFile[]): DataManifest => ({
  version: 1,
  tag: 'data-20261220',
  createdAt: '2026-12-20T00:00:00Z',
  source: 'https://build.protomaps.com/20261220.pmtiles',
  attribution: '',
  files,
});

const BASE = 'https://cdn.example.test/planar/';
const url = (f: DataFile) => dataFileUrl({ tag: 'data-20261220' }, f, BASE);

const fakeFetch = (bodies: Record<string, string>) => async (url: string) => {
  const body = bodies[url];
  return {
    ok: body !== undefined,
    status: body === undefined ? 404 : 200,
    arrayBuffer: async () => new Uint8Array(Buffer.from(body ?? '')).buffer,
  };
};

test('installAppFiles verifies and installs app files only', async () => {
  const root = mkdtempSync(join(tmpdir(), 'planar-data-'));
  const db = fileOf('app-assets-data-airports.db', 'assets/data/airports.db', 'sqlite');
  const pack: DataFile = { ...fileOf('world-z6.pmtiles', 'x', 'tiles'), role: 'pack' };
  const m = manifestOf([db, pack]);
  const bytes = await installAppFiles(m, root, fakeFetch({ [url(db)]: 'sqlite', [url(pack)]: 'tiles' }), BASE);
  assert.equal(bytes, 6);
  assert.equal(readFileSync(join(root, 'assets/data/airports.db'), 'utf8'), 'sqlite');
  assert.equal(existsSync(join(root, 'x')), false);
});

test('installAppFiles rejects corrupted downloads without touching the target', async () => {
  const root = mkdtempSync(join(tmpdir(), 'planar-data-'));
  const db = fileOf('app-assets-data-airports.db', 'assets/data/airports.db', 'sqlite');
  await assert.rejects(installAppFiles(manifestOf([db]), root, fakeFetch({ [url(db)]: 'SQLITE' }), BASE), /SHA-256/);
  await assert.rejects(installAppFiles(manifestOf([db]), root, fakeFetch({ [url(db)]: 'short' }), BASE), /expected/);
  assert.equal(existsSync(join(root, 'assets/data/airports.db')), false);
});

test('installPath refuses paths escaping the app directory', () => {
  assert.throws(() => installPath('/app', fileOf('evil', '../../etc/passwd', 'x')), /escapes/);
  assert.throws(() => installPath('/app', fileOf('evil', '/etc/passwd', 'x')), /escapes/);
  assert.equal(installPath('/app', fileOf('ok', 'assets/a.db', 'x')), '/app/assets/a.db');
});

test('data manifest: versioned, and URLs follow <base>/<tag>/<name> on any host', () => {
  assert.throws(() => parseDataManifest('{"version":2,"tag":"x","files":[]}'), /version/);
  assert.equal(parseDataManifest(JSON.stringify(manifestOf([]))).tag, 'data-20261220');
  assert.equal(manifestUrl(), 'https://github.com/metrixmedia/planar-data/releases/download/data-latest/manifest.json');
  assert.equal(manifestUrl(BASE), 'https://cdn.example.test/planar/data-latest/manifest.json');
  assert.equal(url(fileOf('world-z6.pmtiles', 'x', '')), 'https://cdn.example.test/planar/data-20261220/world-z6.pmtiles');
});

test('appFileInputs lists the bundled data with unique asset names', () => {
  const inputs = appFileInputs('/m');
  assert.equal(inputs.length, 3 + 3 * 6);
  assert.ok(inputs.some((input) => input.target === 'assets/data/airlines.db'));
  assert.equal(new Set(inputs.map(assetName)).size, inputs.length);
  assert.ok(inputs.every((i) => i.role === 'app' && i.file === `/m/${i.target}`));
});
