/**
 * AWS Terrain Tiles Terrarium PNGs (z8) are public, no-key S3 objects at
 * https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png.
 * Source datasets have different licenses and required credits; there is no blanket data license.
 * The pixel encoding and source-specific attribution rules are documented in docs/relief.md.
 */
import type { TrackPoint } from '@planar/shared';
import {
  aglForTrackPoint as calculateAgl,
  decodeTerrariumPng,
  estimateTerrainPackBytes,
  sampleTerrainElevation,
  selectTerrainTiles,
  TERRAIN_ESTIMATED_TILE_BYTES,
  TERRAIN_PACK_LIMIT_BYTES,
  TERRAIN_ZOOM,
  type TerrainTile,
  type TerrainTileCoordinate,
} from '@planar/tiles';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { getPack, terrainPackId, upsertPack, type PackRow } from '@/db/packs';
import type { FlightRow } from '@/db/flights';
import { APP_USER_AGENT_HEADERS } from '@/network/request';

export const TERRAIN_DATA_TAG = 'aws-terrain-terrarium-z8-v1';
export const TERRAIN_CORRIDOR_RADIUS_M = 100_000;
const TERRAIN_CORRIDOR_RADII_M = [TERRAIN_CORRIDOR_RADIUS_M, 75_000, 50_000, 25_000, 10_000, 0] as const;
const TERRAIN_BASE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
const MAX_DECODED_TILES = 24;
const TILE_DOWNLOAD_TIMEOUT_MS = 90_000;

interface TerrainIndexTile extends TerrainTileCoordinate {
  file: string;
  bytes: number;
}

interface TerrainIndex {
  schema: 1;
  dataTag: string;
  tiles: TerrainIndexTile[];
}

export type TerrainProgress = (done: number, total: number) => void;

const packsDir = () => {
  const dir = new Directory(Paths.document, 'packs');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
};

export const terrainIndexFileName = (flightId: string) => `terrain-${flightId}.json`;
const terrainTileFileName = (flightId: string, x: number, y: number) => `terrain-${flightId}-${x}-${y}.png`;
const coordinateKey = (z: number, x: number, y: number) => `${z}/${x}/${y}`;

export function terrainTilesForRoute(path: readonly { lat: number; lon: number }[]): TerrainTileCoordinate[] {
  let smallest: TerrainTileCoordinate[] = [];
  for (const radiusM of TERRAIN_CORRIDOR_RADII_M) {
    const tiles = selectTerrainTiles(path, radiusM, TERRAIN_ZOOM);
    smallest = tiles;
    if (estimateTerrainPackBytes(tiles.length) <= TERRAIN_PACK_LIMIT_BYTES) return tiles;
  }
  return smallest;
}

export function estimateTerrainForRoute(path: readonly { lat: number; lon: number }[]): number {
  return estimateTerrainPackBytes(terrainTilesForRoute(path).length);
}

export async function ensureTerrainPack(flight: Pick<FlightRow, 'id'>, path: readonly { lat: number; lon: number }[], onProgress: TerrainProgress): Promise<PackRow> {
  const tiles = terrainTilesForRoute(path);
  const estimatedBytes = estimateTerrainPackBytes(tiles.length);
  if (estimatedBytes > TERRAIN_PACK_LIMIT_BYTES) {
    throw new Error(`Terrain pack estimate (${estimatedBytes} B) exceeds the 64 MiB limit`);
  }

  const indexFileName = terrainIndexFileName(flight.id);
  const indexFile = new File(packsDir(), indexFileName);
  const existingIndex = readIndex(indexFile);
  if (existingIndex?.dataTag === TERRAIN_DATA_TAG && sameCoordinates(existingIndex.tiles, tiles)) {
    const existing = await findTerrainRow(flight.id);
    if (existing && existing.data_tag === TERRAIN_DATA_TAG && indexFile.exists && terrainIndexFilesPresent(existingIndex)) {
      clearTerrainCache(flight.id);
      return existing;
    }
  }

  const indexTiles: TerrainIndexTile[] = [];
  let actualBytes = 0;
  let completedEstimateBytes = 0;
  for (const tile of tiles) {
    const name = terrainTileFileName(flight.id, tile.x, tile.y);
    const destination = new File(packsDir(), name);
    if (destination.exists) {
      try {
        const bytes = readFileBytes(destination);
        decodeTerrariumPng(bytes, tile.z, tile.x, tile.y);
        const size = destination.size;
        if (actualBytes + size > TERRAIN_PACK_LIMIT_BYTES) throw new Error('Terrain pack exceeds the 64 MiB limit');
        actualBytes += size;
        completedEstimateBytes += TERRAIN_ESTIMATED_TILE_BYTES;
        indexTiles.push({ ...tile, file: name, bytes: size });
        onProgress(Math.min(completedEstimateBytes, estimatedBytes), estimatedBytes);
        continue;
      } catch (error) {
        if (error instanceof Error && error.message === 'Terrain pack exceeds the 64 MiB limit') throw error;
        destination.delete();
      }
    }

    const temporary = new File(packsDir(), `${name}.download`);
    if (temporary.exists) temporary.delete();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TILE_DOWNLOAD_TIMEOUT_MS);
    try {
      const task = File.createDownloadTask(`${TERRAIN_BASE_URL}/${tile.z}/${tile.x}/${tile.y}.png`, temporary, {
        headers: APP_USER_AGENT_HEADERS,
        signal: controller.signal,
        onProgress: ({ bytesWritten }) => {
          const progressBytes = completedEstimateBytes + Math.min(bytesWritten, TERRAIN_ESTIMATED_TILE_BYTES);
          onProgress(Math.min(progressBytes, estimatedBytes), estimatedBytes);
        },
      });
      await task.downloadAsync();
      if (!temporary.exists || temporary.size <= 0) throw new Error(`Empty terrain tile ${tile.z}/${tile.x}/${tile.y}`);
      decodeTerrariumPng(readFileBytes(temporary), tile.z, tile.x, tile.y);
      const size = temporary.size;
      if (actualBytes + size > TERRAIN_PACK_LIMIT_BYTES) {
        temporary.delete();
        throw new Error('Downloaded terrain tiles exceed the 64 MiB limit');
      }
      if (destination.exists) destination.delete();
      await temporary.move(destination);
      actualBytes += size;
      completedEstimateBytes += TERRAIN_ESTIMATED_TILE_BYTES;
      indexTiles.push({ ...tile, file: name, bytes: size });
      onProgress(Math.min(completedEstimateBytes, estimatedBytes), estimatedBytes);
    } catch (error) {
      if (temporary.exists) temporary.delete();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  const index: TerrainIndex = { schema: 1, dataTag: TERRAIN_DATA_TAG, tiles: indexTiles };
  const json = JSON.stringify(index);
  const indexBytes = json.length;
  if (actualBytes + indexBytes > TERRAIN_PACK_LIMIT_BYTES) throw new Error('Terrain index would exceed the 64 MiB limit');
  const temporaryIndex = new File(packsDir(), `${indexFileName}.download`);
  if (temporaryIndex.exists) temporaryIndex.delete();
  await temporaryIndex.write(json);
  if (indexFile.exists) indexFile.delete();
  await temporaryIndex.move(indexFile);
  const wantedFiles = new Set(indexTiles.map((tile) => tile.file));
  for (const entry of packsDir().list()) {
    if (entry instanceof File && entry.name.startsWith(`terrain-${flight.id}-`) && !wantedFiles.has(entry.name)) entry.delete();
  }

  try {
    await upsertPack({
      id: terrainPackId(flight.id),
      flight_id: flight.id,
      kind: 'terrain',
      file: indexFileName,
      bytes: actualBytes + indexBytes,
      level: `z${TERRAIN_ZOOM}`,
      data_tag: TERRAIN_DATA_TAG,
    });
  } catch (error) {
    deleteTerrainPackFiles(flight.id);
    throw error;
  }
  clearTerrainCache(flight.id);
  onProgress(estimatedBytes, estimatedBytes);
  return (await findTerrainRow(flight.id))!;
}

/** Synchronous local sampler. A 24-tile decoded LRU avoids repeated PNG decompression in tracking. */
export function terrainElevationAt(flightId: string, lat: number, lon: number): number | null {
  const index = getCachedIndex(flightId);
  if (!index) return null;
  const files = indexTileFiles.get(flightId);
  if (!files) return null;
  return sampleTerrainElevation(lat, lon, (z, x, y) => {
    const key = `${flightId}/${coordinateKey(z, x, y)}`;
    const cached = terrainCache.get(key);
    if (cached) {
      terrainCache.delete(key);
      terrainCache.set(key, cached);
      return cached;
    }
    const filename = files.get(coordinateKey(z, x, y));
    if (!filename) return null;
    const file = new File(packsDir(), filename);
    if (!file.exists) return null;
    try {
      const decoded = decodeTerrariumPng(readFileBytes(file), z, x, y);
      terrainCache.set(key, decoded);
      if (terrainCache.size > MAX_DECODED_TILES) terrainCache.delete(terrainCache.keys().next().value!);
      return decoded;
    } catch {
      return null;
    }
  });
}

export function terrainPackIsPresent(flightId: string, row: PackRow | null): boolean {
  if (!row || row.kind !== 'terrain' || row.data_tag !== TERRAIN_DATA_TAG || !packFileExists(row.file)) return false;
  const index = getCachedIndex(flightId);
  return !!index && index.dataTag === TERRAIN_DATA_TAG && terrainIndexFilesPresent(index);
}

/** Return null when no MSL altitude or caller-supplied geoid correction is available. */
export function trackPointAgl(point: Pick<TrackPoint, 'lat' | 'lon' | 'altGnssM' | 'altMslM'>, flightId: string, geoidUndulationM: number | null = null): number | null {
  return calculateAgl(point, terrainElevationAt(flightId, point.lat, point.lon), geoidUndulationM);
}

export function deleteTerrainPackFiles(flightId: string): void {
  const prefix = `terrain-${flightId}-`;
  const indexName = terrainIndexFileName(flightId);
  for (const entry of packsDir().list()) {
    if (entry instanceof File && (entry.name.startsWith(prefix) || entry.name === indexName || entry.name === `${indexName}.download`)) entry.delete();
  }
  clearTerrainCache(flightId);
}

const terrainCache = new Map<string, TerrainTile>();
const indexCache = new Map<string, TerrainIndex | null>();
const indexTileFiles = new Map<string, Map<string, string>>();

/** Forget decoded relief tiles and indexes after the offline packs are removed. */
export function clearTerrainMemoryCache(): void {
  terrainCache.clear();
  indexCache.clear();
  indexTileFiles.clear();
}

function getCachedIndex(flightId: string): TerrainIndex | null {
  if (indexCache.has(flightId)) return indexCache.get(flightId) ?? null;
  const file = new File(packsDir(), terrainIndexFileName(flightId));
  const index = file.exists ? readIndex(file) : null;
  indexCache.set(flightId, index);
  if (index) indexTileFiles.set(flightId, new Map(index.tiles.map((tile) => [coordinateKey(tile.z, tile.x, tile.y), tile.file])));
  return index;
}

function terrainIndexFilesPresent(index: TerrainIndex): boolean {
  return index.tiles.every((tile) => {
    const file = new File(packsDir(), tile.file);
    return file.exists && file.size === tile.bytes;
  });
}

function packFileExists(fileName: string): boolean {
  return new File(packsDir(), fileName).exists;
}

function readIndex(file: File): TerrainIndex | null {
  if (!file.exists) return null;
  try {
    const bytes = readFileBytes(file);
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    const parsed = JSON.parse(text) as TerrainIndex;
    if (
      parsed.schema !== 1 ||
      !Array.isArray(parsed.tiles) ||
      typeof parsed.dataTag !== 'string' ||
      !parsed.tiles.every((tile) =>
        tile &&
        tile.z === TERRAIN_ZOOM &&
        Number.isInteger(tile.x) &&
        Number.isInteger(tile.y) &&
        tile.x >= 0 && tile.x < 2 ** TERRAIN_ZOOM &&
        tile.y >= 0 && tile.y < 2 ** TERRAIN_ZOOM &&
        typeof tile.file === 'string' &&
        !tile.file.includes('/') &&
        !tile.file.includes('\\') &&
        Number.isInteger(tile.bytes) &&
        tile.bytes > 0,
      )
    ) return null;
    return parsed;
  } catch {
    return null;
  }
}

function readFileBytes(file: File): Uint8Array {
  const handle = file.open(FileMode.ReadOnly);
  try {
    return handle.readBytesSync(handle.size ?? 0);
  } finally {
    handle.close();
  }
}

function sameCoordinates(left: readonly TerrainTileCoordinate[], right: readonly TerrainTileCoordinate[]): boolean {
  if (left.length !== right.length) return false;
  const keys = new Set(left.map((tile) => coordinateKey(tile.z, tile.x, tile.y)));
  return right.every((tile) => keys.has(coordinateKey(tile.z, tile.x, tile.y)));
}

async function findTerrainRow(flightId: string): Promise<PackRow | null> {
  return getPack(terrainPackId(flightId));
}

function clearTerrainCache(flightId: string): void {
  indexCache.delete(flightId);
  indexTileFiles.delete(flightId);
  for (const key of terrainCache.keys()) if (key.startsWith(`${flightId}/`)) terrainCache.delete(key);
}
