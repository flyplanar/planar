/**
 * Offline packs for a flight (J1c), each ≤ 64 MiB (decision D10):
 *   - the world pack (z0–6), shared by all flights, downloaded whole;
 *   - the corridor pack (z7–10 along the route), extracted on the phone by Range requests
 *     from the large "source" archives, under the size budget.
 * Files live in Documents/packs: the user asked for them to be available offline, so they must
 * not be purged like caches.
 */
import { greatCirclePath, PACK_LIMIT_BYTES, type DataManifest } from '@planar/shared';
import { concat, extractPack, planCorridorPack, TERRAIN_PACK_LIMIT_BYTES, type CorridorSource, type PackPlan } from '@planar/tiles';
import { Directory, File, Paths } from 'expo-file-system';
import type { FlightRow } from '@/db/flights';
import { deleteFlight, getFlight } from '@/db/flights';
import { forgetFlightWatch, stopFlightWatch } from '@/providers/instance';
import { corridorPackId, deletePackRow, getPack, listPacks, poiPackId, terrainPackId, upsertPack, WORLD_PACK_ID, type PackRow } from '@/db/packs';
import { ensureAirportPlan, hasAirportPlan } from './airport-plan';
import { fetchManifest, fileUrl, gzip, remoteArchive } from './remote';
import { deleteTerrainPackFiles, estimateTerrainForRoute, ensureTerrainPack, terrainPackIsPresent } from './terrain';
import { deletePoiPack, ensurePoiPack, estimatePoiSourceBytes, poiPackIsPresent } from './pois';
import { APP_USER_AGENT_HEADERS } from '@/network/request';

export const WORLD_PACK_NAME = 'world-z6.pmtiles';
const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;

const packsDir = () => {
  const dir = new Directory(Paths.document, 'packs');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
};

export const packFile = (row: Pick<PackRow, 'file'>) => new File(packsDir(), row.file);
export const packTileUrl = (row: Pick<PackRow, 'file'>) => `pmtiles://${packFile(row).uri}`;

const isPresent = (row: PackRow | null): row is PackRow => !!row && packFile(row).exists;

export function routeOf(flight: FlightRow) {
  return greatCirclePath({ lat: flight.dep_lat, lon: flight.dep_lon }, { lat: flight.arr_lat, lon: flight.arr_lon }, 128);
}

let manifestPromise: Promise<DataManifest> | undefined;
/** The manifest is fetched once per session (retried after a failure). */
export function getManifest(): Promise<DataManifest> {
  manifestPromise ??= fetchManifest().catch((e: unknown) => {
    manifestPromise = undefined;
    throw e;
  });
  return manifestPromise;
}

function corridorSources(manifest: DataManifest): CorridorSource[] {
  return manifest.files
    .filter((f) => f.role === 'source' && f.pmtiles)
    .map((f) => ({
      id: f.name,
      source: remoteArchive(manifest, f),
      minZoom: f.pmtiles!.minZoom,
      maxZoom: f.pmtiles!.maxZoom,
      bounds: f.pmtiles!.bounds,
    }));
}

export interface PackStatus {
  world: PackRow | null;
  corridor: PackRow | null;
  terrain: PackRow | null;
  pois: PackRow | null;
  /** "Prêt pour le vol": world, route and terrain packs are on the device (places and airport plans are a bonus). */
  ready: boolean;
}

export async function flightPackStatus(flightId: string): Promise<PackStatus> {
  const [world, corridor, terrain, pois] = await Promise.all([
    getPack(WORLD_PACK_ID),
    getPack(corridorPackId(flightId)),
    getPack(terrainPackId(flightId)),
    getPack(poiPackId(flightId)),
  ]);
  const w = isPresent(world) ? world : null;
  const c = isPresent(corridor) ? corridor : null;
  const t = terrainPackIsPresent(flightId, terrain) ? terrain : null;
  const p = poiPackIsPresent(flightId, pois) ? pois : null;
  return { world: w, corridor: c, terrain: t, pois: p, ready: !!w && !!c && !!t };
}

/** Size estimate of everything still to download for this flight (no terrain tile is fetched). */
export async function estimateFlight(flight: FlightRow): Promise<{ plan: PackPlan; worldBytes: number; terrainBytes: number; poiBytes: number }> {
  const manifest = await getManifest();
  const status = await flightPackStatus(flight.id);
  const world = manifest.files.find((f) => f.name === WORLD_PACK_NAME);
  const plan = await planCorridorPack(routeOf(flight), corridorSources(manifest), { budgetBytes: PACK_LIMIT_BYTES });
  const terrainBytes = status.terrain ? 0 : estimateTerrainForRoute(routeOf(flight));
  const poiBytes = status.pois ? 0 : estimatePoiSourceBytes(manifest, routeOf(flight));
  return {
    plan,
    worldBytes: status.world?.data_tag === manifest.tag || !world ? 0 : world.bytes,
    terrainBytes,
    poiBytes,
  };
}

export type Progress = (phase: 'world' | 'corridor' | 'terrain' | 'pois', done: number, total: number) => void;

/** One world download per process, shared by every flight being prepared (progress to all). */
let worldJob: { tag: string; promise: Promise<void>; listeners: Set<Progress> } | null = null;

function ensureWorldPackShared(manifest: DataManifest, onProgress: Progress): Promise<void> {
  if (!worldJob || worldJob.tag !== manifest.tag) {
    const listeners = new Set<Progress>();
    // A job for another release may still be writing the temporary file: run after it.
    const previous = worldJob?.promise.catch(() => undefined) ?? Promise.resolve();
    const job = {
      tag: manifest.tag,
      listeners,
      promise: previous.then(() => ensureWorldPack(manifest, (...a) => listeners.forEach((l) => l(...a)))).finally(() => {
        if (worldJob === job) worldJob = null;
      }),
    };
    worldJob = job;
  }
  const job = worldJob;
  job.listeners.add(onProgress);
  return job.promise.finally(() => job.listeners.delete(onProgress));
}

async function ensureWorldPack(manifest: DataManifest, onProgress: Progress): Promise<void> {
  const current = await getPack(WORLD_PACK_ID);
  if (isPresent(current) && current.data_tag === manifest.tag) return;
  const meta = manifest.files.find((f) => f.name === WORLD_PACK_NAME && f.role === 'pack');
  if (!meta) throw new Error(`${WORLD_PACK_NAME} missing from data release ${manifest.tag}`);

  const name = `world-${manifest.tag}.pmtiles`;
  // Tag-independent temporary name: a partial download of an older release is never orphaned.
  const tmp = new File(packsDir(), 'world.pmtiles.download');
  if (tmp.exists) tmp.delete();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
  try {
    const task = File.createDownloadTask(fileUrl(manifest, meta), tmp, {
      headers: APP_USER_AGENT_HEADERS,
      signal: controller.signal,
      onProgress: ({ bytesWritten }) => onProgress('world', bytesWritten, meta.bytes),
    });
    await task.downloadAsync();
  } catch (e) {
    if (tmp.exists) tmp.delete();
    throw e;
  } finally {
    clearTimeout(timer);
  }
  if (tmp.size !== meta.bytes) {
    tmp.delete();
    throw new Error(`${WORLD_PACK_NAME}: ${tmp.size} B downloaded, ${meta.bytes} B expected`);
  }
  const final = new File(packsDir(), name);
  if (final.exists) final.delete();
  await tmp.move(final);
  await upsertPack({ id: WORLD_PACK_ID, flight_id: null, kind: 'world', file: name, bytes: meta.bytes, level: null, data_tag: manifest.tag });
  if (current && current.file !== name && packFile(current).exists) packFile(current).delete();
}

export class FlightDeletedError extends Error {
  override name = 'FlightDeletedError';
  constructor() {
    super('flight deleted during preparation');
  }
}

/** Download what this flight still lacks. Idempotent: a ready flight returns at once. */
export async function prepareFlight(flight: FlightRow, onProgress: Progress): Promise<PackStatus> {
  const path = routeOf(flight);
  const terrainEstimate = estimateTerrainForRoute(path);
  if (terrainEstimate > TERRAIN_PACK_LIMIT_BYTES) {
    throw new Error(`Terrain pack estimate (${terrainEstimate} B) exceeds the 64 MiB limit`);
  }
  const manifest = await getManifest();
  await ensureWorldPackShared(manifest, onProgress);

  const id = corridorPackId(flight.id);
  const current = await getPack(id);
  if (!isPresent(current)) {
    const sources = corridorSources(manifest);
    const plan = await planCorridorPack(path, sources, { budgetBytes: PACK_LIMIT_BYTES });
    const built = await extractPack(plan, sources, {
      codec: gzip,
      metadata: { attribution: manifest.attribution, source: manifest.source },
      onProgress: (done, total) => onProgress('corridor', done, total),
    });
    // The flight may have been deleted while the corridor was being extracted.
    if (!(await getFlight(flight.id))) throw new FlightDeletedError();
    const name = `corridor-${flight.id}.pmtiles`;
    const file = new File(packsDir(), name);
    if (file.exists) file.delete();
    await file.write(concat(built.parts, built.byteLength));
    try {
      await upsertPack({ id, flight_id: flight.id, kind: 'corridor', file: name, bytes: built.byteLength, level: plan.level.label, data_tag: manifest.tag });
    } catch (e) {
      // Foreign key failure if the flight was deleted meanwhile: do not leave an untracked file.
      if (file.exists) file.delete();
      throw e;
    }
  }

  try {
    await ensureTerrainPack({ id: flight.id }, path, (done, total) => onProgress('terrain', done, total));
  } catch (error) {
    if (!(await getFlight(flight.id))) throw new FlightDeletedError();
    throw error;
  }
  if (!(await getFlight(flight.id))) throw new FlightDeletedError();

  // Places only add names along the route: without them the flight is still ready (`pois` stays null).
  try {
    await ensurePoiPack(flight.id, path, manifest, (done, total) => onProgress('pois', done, total));
  } catch (e) {
    if (__DEV__) console.warn('places pack failed', e);
  }
  if (!(await getFlight(flight.id))) throw new FlightDeletedError();
  return flightPackStatus(flight.id);
}

const airportsOf = (flight: FlightRow) => [
  { ident: flight.dep_ident, code: flight.dep_code, lat: flight.dep_lat, lon: flight.dep_lon },
  { ident: flight.arr_ident, code: flight.arr_code, lat: flight.arr_lat, lon: flight.arr_lon },
];

/**
 * Airport plans come from OpenStreetMap's busy public server: a bonus, fetched after the flight is
 * ready so a slow answer never holds it back. A failure shows as a missing plan.
 */
export async function fetchAirportPlans(flight: FlightRow): Promise<void> {
  for (const airport of airportsOf(flight)) {
    try {
      await ensureAirportPlan(airport);
    } catch (e) {
      if (__DEV__) console.warn(`airport plan ${airport.code} failed`, e);
    }
  }
}

/** Codes of the flight's airports without a stored plan. */
export async function missingAirportPlans(flight: FlightRow): Promise<string[]> {
  const airports = airportsOf(flight);
  const present = await Promise.all(airports.map((a) => hasAirportPlan(a.ident)));
  return airports.filter((_, i) => !present[i]).map((a) => a.code);
}

/** Delete a flight and its corridor pack file (the world pack is shared). */
export async function deleteFlightAndPacks(flightId: string): Promise<void> {
  try {
    await stopFlightWatch(flightId);
  } catch {
    // Local flight deletion must work offline; the server expires the watch after arrival.
  } finally {
    await forgetFlightWatch(flightId);
  }
  const pack = await getPack(corridorPackId(flightId));
  if (pack && packFile(pack).exists) packFile(pack).delete();
  if (pack) await deletePackRow(pack.id);
  const terrain = await getPack(terrainPackId(flightId));
  deleteTerrainPackFiles(flightId);
  if (terrain) await deletePackRow(terrain.id);
  const pois = await getPack(poiPackId(flightId));
  await deletePoiPack(flightId);
  if (pois) await deletePackRow(pois.id);
  await deleteFlight(flightId);
}

export interface PackListItem extends PackRow {
  /** "CDG → JFK" for corridor packs whose flight still exists. */
  route: string | null;
}

/** Downloaded packs whose file is present, with their flight's route. */
export async function listDownloadedPacks(): Promise<PackListItem[]> {
  const rows = await listPacks();
  const out: PackListItem[] = [];
  for (const row of rows) {
    if (!packFile(row).exists) continue;
    if (row.kind === 'terrain' && row.flight_id && !terrainPackIsPresent(row.flight_id, row)) continue;
    if (row.kind === 'poi' && row.flight_id && !poiPackIsPresent(row.flight_id, row)) continue;
    const flight = row.flight_id ? await getFlight(row.flight_id) : null;
    out.push({ ...row, route: flight ? `${flight.dep_code} → ${flight.arr_code}` : null });
  }
  return out;
}

export async function deletePack(row: PackRow): Promise<void> {
  if (row.kind === 'terrain' && row.flight_id) deleteTerrainPackFiles(row.flight_id);
  if (row.kind === 'poi' && row.flight_id) await deletePoiPack(row.flight_id);
  const file = packFile(row);
  if (file.exists) file.delete();
  await deletePackRow(row.id);
}

/** Forget the cached manifest, e.g. after changing the data source. */
export function resetManifest(): void {
  manifestPromise = undefined;
}
