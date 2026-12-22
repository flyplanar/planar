/**
 * MapLibre Native reads PMTiles and glyphs from absolute file:// URLs, so the bundled map
 * assets are copied once into the cache directory (and again when their hash changes or the OS
 * purged them). Not the document directory: these files can be recreated from the app bundle,
 * so they must not be included in iCloud/device backups (Apple's data storage guidelines).
 */
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { FONT_STACK_IDS, GLYPH_FILES, WORLD_MAP_ASSET } from './fonts';

export interface OfflineMap {
  /** `pmtiles://file:///…/world.pmtiles` */
  worldUrl: string;
  /** `file:///…/fonts/{fontstack}/{range}.pbf` */
  glyphsUrl: string;
}

const MAP_DIR = () => new Directory(Paths.cache, 'map');
/** Location used by early development builds. */
const LEGACY_MAP_DIR = () => new Directory(Paths.document, 'map');

async function installAsset(module: number, destination: File): Promise<void> {
  const asset = Asset.fromModule(module);
  const marker = new File(destination.parentDirectory, `.${destination.name}.hash`);
  if (destination.exists && marker.exists && asset.hash && (await marker.text()) === asset.hash) return;

  await asset.downloadAsync();
  if (!asset.localUri) throw new Error(`asset ${asset.name} has no local file`);
  destination.parentDirectory.create({ intermediates: true, idempotent: true });
  // Copy beside the destination, then swap it in: MapLibre may be reading the current file, and
  // replacing it in place would hand that reader a half-written archive.
  const staged = new File(destination.parentDirectory, `.${destination.name}.staged`);
  if (staged.exists) staged.delete();
  await new File(asset.localUri).copy(staged);
  if (destination.exists) destination.delete();
  await staged.move(destination);
  if (asset.hash) await marker.write(asset.hash);
}

/**
 * Only the scripts used by most labels are bundled. For every other 256-code-point range an empty
 * glyph file is written once, so MapLibre skips those characters quietly instead of failing (and
 * logging an error) on each label that contains one.
 */
function fillMissingGlyphRanges(fontsDir: Directory): void {
  const marker = new File(fontsDir, '.empty-ranges-v1');
  if (marker.exists) return;
  const bundled = new Set(GLYPH_FILES.map((g) => `${g.stack}/${g.range}`));
  for (const stack of FONT_STACK_IDS) {
    for (let start = 0; start < 65536; start += 256) {
      const range = `${start}-${start + 255}`;
      if (bundled.has(`${stack}/${range}`)) continue;
      const f = new File(fontsDir, stack, `${range}.pbf`);
      if (!f.exists) f.create({ intermediates: true });
    }
  }
  marker.create({ intermediates: true });
}

let installing: Promise<OfflineMap> | undefined;
let resetGate: { promise: Promise<void>; release: () => void } | undefined;

export function ensureOfflineMap(): Promise<OfflineMap> {
  if (resetGate) return resetGate.promise.then(() => ensureOfflineMap());
  installing ??= (async () => {
    const legacy = LEGACY_MAP_DIR();
    if (legacy.exists) legacy.delete();
    const dir = MAP_DIR();
    const world = new File(dir, 'world.pmtiles');
    await installAsset(WORLD_MAP_ASSET, world);
    await Promise.all(
      GLYPH_FILES.map((g) => installAsset(g.asset, new File(dir, 'fonts', g.stack, `${g.range}.pbf`))),
    );
    const fontsDir = new Directory(dir, 'fonts');
    fillMissingGlyphRanges(fontsDir);
    const base = fontsDir.uri.endsWith('/') ? fontsDir.uri : `${fontsDir.uri}/`;
    return { worldUrl: `pmtiles://${world.uri}`, glyphsUrl: `${base}{fontstack}/{range}.pbf` };
  })().catch((e: unknown) => {
    installing = undefined;
    throw e;
  });
  return installing;
}

/** Wait for an asset copy to finish and hold off new copies while the app cache is cleared. */
export async function withOfflineMapReset<T>(task: () => Promise<T>): Promise<T> {
  while (resetGate) await resetGate.promise;
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  const gate = { promise, release };
  resetGate = gate;
  try {
    await installing?.catch(() => undefined);
    installing = undefined;
    return await task();
  } finally {
    if (resetGate === gate) resetGate = undefined;
    release();
  }
}
