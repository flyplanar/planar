/** Per-flight offline POIs assembled from published geographic grid shards. */
import { PACK_LIMIT_BYTES, type DataFile, type DataManifest } from '@planar/shared';
import { planPoiShards, poisNearRoute, type PoiFeature, type PoiShardRef, type RoutePoi } from '@planar/flight-engine';
import { Directory, File, Paths } from 'expo-file-system';
import { getPack, poiPackId, upsertPack, type PackRow } from '@/db/packs';
import { fileUrl } from './remote';
import { APP_USER_AGENT_HEADERS } from '@/network/request';

const DOWNLOAD_TIMEOUT_MS = 90_000;

const SHARD_RE = /^poi-(\d{2}-\d{2})\.json$/;
const packName = (flightId: string) => `poi-${flightId}.json`;

const packsDir = () => {
  const dir = new Directory(Paths.document, 'packs');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
};

export interface PoiProgress {
  (done: number, total: number): void;
}

export interface PoiPackDocument {
  schema: 1;
  features: RoutePoi[];
}

export function poiSourceFiles(manifest: DataManifest): { file: DataFile; ref: PoiShardRef }[] {
  return manifest.files.flatMap((file) => {
    const match = file.role === 'source' ? SHARD_RE.exec(file.name) : null;
    return match ? [{ file, ref: { id: match[1]!, bytes: file.bytes } }] : [];
  });
}

export function poiPlanForRoute(manifest: DataManifest, route: readonly { lat: number; lon: number }[]) {
  return planPoiShards(route, poiSourceFiles(manifest).map(({ ref }) => ref), PACK_LIMIT_BYTES);
}

export function poiPackIsPresent(flightId: string, row: PackRow | null): row is PackRow {
  return !!row && row.kind === 'poi' && new File(packsDir(), row.file).exists;
}

/** Load the flight's already filtered POIs, or an empty list when its pack is not present. */
export async function loadFlightPois(flightId: string): Promise<RoutePoi[]> {
  const row = await getPack(poiPackId(flightId));
  if (!poiPackIsPresent(flightId, row)) return [];
  try {
    const document = JSON.parse(await new File(packsDir(), row.file).text()) as PoiPackDocument;
    return document.schema === 1 && Array.isArray(document.features) ? document.features : [];
  } catch {
    return [];
  }
}

/** Return the selected GeoNames/Natural Earth shard bytes before any download starts. */
export function estimatePoiSourceBytes(manifest: DataManifest, route: readonly { lat: number; lon: number }[]): number {
  return poiPlanForRoute(manifest, route).sourceBytes;
}

export async function ensurePoiPack(
  flightId: string,
  route: readonly { lat: number; lon: number }[],
  manifest: DataManifest,
  onProgress: PoiProgress,
): Promise<PackRow> {
  const current = await getPack(poiPackId(flightId));
  if (current?.data_tag === manifest.tag && poiPackIsPresent(flightId, current)) return current;

  const sources = poiSourceFiles(manifest);
  if (!sources.length) throw new Error('POI data is missing from this offline data release');
  const sourceById = new Map(sources.map((source) => [source.ref.id, source.file]));
  const plan = poiPlanForRoute(manifest, route);
  if (plan.sourceBytes > PACK_LIMIT_BYTES) {
    throw new Error(`POI source estimate (${plan.sourceBytes} B) exceeds the 64 MiB limit`);
  }
  const sourceFeatures: PoiFeature[] = [];
  let done = 0;
  for (const shard of plan.shards) {
    const meta = sourceById.get(shard.id);
    if (!meta) continue;
    const name = `poi-${flightId}-${shard.id}.json`;
    const temporary = new File(packsDir(), `${name}.download`);
    if (temporary.exists) temporary.delete();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
    try {
      await File.createDownloadTask(fileUrl(manifest, meta), temporary, {
        headers: APP_USER_AGENT_HEADERS,
        signal: controller.signal,
        onProgress: ({ bytesWritten }) => onProgress(Math.min(plan.sourceBytes, done + bytesWritten), plan.sourceBytes),
      }).downloadAsync();
      if (!temporary.exists || temporary.size !== meta.bytes) throw new Error(`${meta.name}: downloaded size does not match the manifest`);
      const body = JSON.parse(await temporary.text()) as { schema?: unknown; features?: unknown };
      if (body.schema !== 1 || !Array.isArray(body.features)) throw new Error(`${meta.name}: invalid POI shard`);
      sourceFeatures.push(...(body.features as PoiFeature[]));
      done += meta.bytes;
      onProgress(done, plan.sourceBytes);
    } finally {
      clearTimeout(timer);
      if (temporary.exists) temporary.delete();
    }
  }

  const features = poisNearRoute(sourceFeatures, route, plan.corridorM);
  const document: PoiPackDocument = { schema: 1, features };
  const json = JSON.stringify(document);
  const bytes = new TextEncoder().encode(json).byteLength;
  if (bytes > PACK_LIMIT_BYTES) throw new Error(`Filtered POI pack (${bytes} B) exceeds the 64 MiB limit`);

  const name = packName(flightId);
  const temporary = new File(packsDir(), `${name}.download`);
  const destination = new File(packsDir(), name);
  if (temporary.exists) temporary.delete();
  await temporary.write(json);
  if (destination.exists) destination.delete();
  await temporary.move(destination);
  const row = {
    id: poiPackId(flightId),
    flight_id: flightId,
    kind: 'poi' as const,
    file: name,
    bytes,
    level: `${Math.round(plan.corridorM / 1000)}km`,
    data_tag: manifest.tag,
  };
  await upsertPack(row);
  return { ...row, created_at: Date.now() };
}

export async function deletePoiPack(flightId: string): Promise<void> {
  const row = await getPack(poiPackId(flightId));
  if (row) {
    const file = new File(packsDir(), row.file);
    if (file.exists) file.delete();
  }
}
