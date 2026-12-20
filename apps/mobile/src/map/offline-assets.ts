/**
 * MapLibre Native reads PMTiles and glyphs from absolute file:// URLs, so the bundled map
 * assets are copied once into the cache directory (and again when their hash changes or the OS
 * purged them). Not the document directory: these files can be recreated from the app bundle,
 * so they must not be included in iCloud/device backups (Apple's data storage guidelines).
 */
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { GLYPH_FILES, WORLD_MAP_ASSET } from './fonts';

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
  if (destination.exists) destination.delete();
  await new File(asset.localUri).copy(destination);
  if (asset.hash) await marker.write(asset.hash);
}

let installing: Promise<OfflineMap> | undefined;

export function ensureOfflineMap(): Promise<OfflineMap> {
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
    const base = fontsDir.uri.endsWith('/') ? fontsDir.uri : `${fontsDir.uri}/`;
    return { worldUrl: `pmtiles://${world.uri}`, glyphsUrl: `${base}{fontstack}/{range}.pbf` };
  })().catch((e: unknown) => {
    installing = undefined;
    throw e;
  });
  return installing;
}
