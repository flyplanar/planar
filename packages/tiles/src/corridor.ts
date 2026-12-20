/**
 * Flight corridor packs (J1c): the tiles within a radius of the route, extracted from large
 * "source" archives by HTTP Range, under a byte budget (decision D10: 64 MiB per pack).
 *
 * The pack size is known before downloading anything but directories, because every entry gives
 * its tile's exact byte length. When the full corridor does not fit, it is reduced step by step
 * (CORRIDOR_LEVELS): z10 only near the departure and arrival airports, a narrower corridor, then
 * lower maximum zooms.
 */
import type { Codec } from './codec.ts';
import type { Entry } from './directory.ts';
import type { Header } from './header.ts';
import { coalesceRanges } from './reader.ts';
import { tileIdToZxy, zxyToTileId } from './tileid.ts';
import { buildArchive, type ArchiveInfo, type BuiltArchive, type TileRun } from './writer.ts';

export interface LonLat {
  lat: number;
  lon: number;
}

/** What the planner needs from an archive: PMTilesReader satisfies it. */
export interface TileSource {
  header(): Promise<Header>;
  getEntry(tileId: number): Promise<Entry | undefined>;
  readTileData(offset: number, length: number): Promise<Uint8Array>;
}

export interface CorridorSource {
  id: string;
  source: TileSource;
  minZoom: number;
  maxZoom: number;
  /** [west, south, east, north]; tiles whose centre falls outside are looked up elsewhere. */
  bounds?: readonly [number, number, number, number];
}

export interface CorridorLevel {
  /** Human-readable reason, shown in the pack manager. */
  label: string;
  maxZoom: number;
  radiusM: number;
  /** Zooms above this are kept only within `nearAirportRadiusM` of the departure/arrival. */
  detailZoom: number;
}

/** Reduction order when a corridor exceeds the budget (D10). */
export const CORRIDOR_LEVELS: readonly CorridorLevel[] = [
  { label: 'full', maxZoom: 10, radiusM: 100_000, detailZoom: 10 },
  { label: 'z10-near-airports', maxZoom: 10, radiusM: 100_000, detailZoom: 9 },
  { label: 'radius-75km', maxZoom: 10, radiusM: 75_000, detailZoom: 9 },
  { label: 'radius-50km', maxZoom: 10, radiusM: 50_000, detailZoom: 9 },
  { label: 'max-z9', maxZoom: 9, radiusM: 50_000, detailZoom: 9 },
  { label: 'max-z8', maxZoom: 8, radiusM: 50_000, detailZoom: 8 },
];

export interface CorridorOptions {
  minZoom?: number;
  budgetBytes: number;
  nearAirportRadiusM?: number;
  levels?: readonly CorridorLevel[];
  /** Lookups in flight at once (each may fetch a leaf directory). */
  concurrency?: number;
}

export interface PlannedTile {
  tileId: number;
  sourceId: string;
  offset: number;
  length: number;
}

export interface PackPlan {
  level: CorridorLevel;
  tiles: PlannedTile[];
  /** Unique tile bytes (deduplicated within each source) plus a directory allowance. */
  estimatedBytes: number;
  minZoom: number;
  maxZoom: number;
  bounds: [number, number, number, number];
}

const EARTH_RADIUS_M = 6_371_008.8;
const MERCATOR_MAX_LAT = 85.0511287;
const DEG = Math.PI / 180;

function distanceM(a: LonLat, b: LonLat): number {
  const dφ = (b.lat - a.lat) * DEG;
  const dλ = (b.lon - a.lon) * DEG;
  const h = Math.sin(dφ / 2) ** 2 + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(dλ / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

const clampLat = (lat: number) => Math.max(-MERCATOR_MAX_LAT, Math.min(MERCATOR_MAX_LAT, lat));

function tileX(lon: number, n: number): number {
  return Math.floor(((lon + 180) / 360) * n);
}

function tileY(lat: number, n: number): number {
  const φ = clampLat(lat) * DEG;
  const y = Math.floor(((1 - Math.log(Math.tan(φ) + 1 / Math.cos(φ)) / Math.PI) / 2) * n);
  return Math.max(0, Math.min(n - 1, y));
}

/** Points along the path at most `stepM` apart (linear in lat/lon between the given vertices). */
export function densify(path: readonly LonLat[], stepM: number): LonLat[] {
  if (path.length < 2) return [...path];
  const out: LonLat[] = [path[0]!];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const steps = Math.max(1, Math.ceil(distanceM(a, b) / stepM));
    for (let k = 1; k <= steps; k++) {
      const f = k / steps;
      out.push({ lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f });
    }
  }
  return out;
}

/**
 * Tile ids at zoom `z` within `radiusM` of the path (bounding boxes around densely sampled
 * points, so slightly generous). Longitudes may be unwrapped beyond ±180 (antimeridian).
 */
export function corridorTileIds(
  path: readonly LonLat[],
  radiusM: number,
  z: number,
  keep: (p: LonLat) => boolean = () => true,
): number[] {
  const n = 2 ** z;
  const tileM = (2 * Math.PI * EARTH_RADIUS_M) / n;
  const ids = new Set<number>();
  for (const p of densify(path, Math.max(1_000, Math.min(radiusM, tileM) / 2))) {
    if (!keep(p)) continue;
    const dLat = radiusM / (EARTH_RADIUS_M * DEG);
    const cos = Math.max(0.01, Math.cos(clampLat(p.lat) * DEG));
    const dLon = Math.min(180, dLat / cos);
    const y0 = tileY(p.lat + dLat, n);
    const y1 = tileY(p.lat - dLat, n);
    const x0 = tileX(p.lon - dLon, n);
    const x1 = tileX(p.lon + dLon, n);
    for (let x = x0; x <= x1; x++) {
      const wx = ((x % n) + n) % n;
      for (let y = y0; y <= y1; y++) ids.add(zxyToTileId(z, wx, y));
    }
  }
  return [...ids].sort((a, b) => a - b);
}

function tileCenter(z: number, x: number, y: number): LonLat {
  const n = 2 ** z;
  const lon = ((x + 0.5) / n) * 360 - 180;
  const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n))) / DEG;
  return { lat, lon };
}

function pickSource(sources: readonly CorridorSource[], z: number, x: number, y: number): CorridorSource | undefined {
  const c = tileCenter(z, x, y);
  return sources.find(
    (s) =>
      z >= s.minZoom &&
      z <= s.maxZoom &&
      (!s.bounds || (c.lon >= s.bounds[0] && c.lon < s.bounds[2] && c.lat >= s.bounds[1] && c.lat <= s.bounds[3])),
  );
}

interface Candidate {
  tileId: number;
  z: number;
  x: number;
  y: number;
}

function candidatesFor(
  path: readonly LonLat[],
  level: CorridorLevel,
  minZoom: number,
  ends: readonly LonLat[],
  nearRadiusM: number,
): Candidate[] {
  const out: Candidate[] = [];
  const nearEnd = (p: LonLat) => ends.some((e) => distanceM(p, e) <= nearRadiusM);
  for (let z = minZoom; z <= level.maxZoom; z++) {
    const ids = corridorTileIds(path, level.radiusM, z, z > level.detailZoom ? nearEnd : undefined);
    for (const tileId of ids) {
      const [, x, y] = tileIdToZxy(tileId);
      out.push({ tileId, z, x, y });
    }
  }
  return out;
}

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Directory allowance: ~ a few bytes per entry, plus the header and metadata. */
const overheadBytes = (tiles: number) => 4_096 + tiles * 6;

function sizeOf(tiles: readonly PlannedTile[]): number {
  const seen = new Set<string>();
  let bytes = 0;
  for (const t of tiles) {
    const key = `${t.sourceId}:${t.offset}`;
    if (seen.has(key)) continue;
    seen.add(key);
    bytes += t.length;
  }
  return bytes + overheadBytes(tiles.length);
}

/**
 * Plan the largest corridor that fits the budget. Entries are looked up once per tile and
 * cached across levels, so trying a smaller level costs no extra request.
 */
export async function planCorridorPack(
  path: readonly LonLat[],
  sources: readonly CorridorSource[],
  options: CorridorOptions,
): Promise<PackPlan> {
  if (path.length < 2) throw new Error('a corridor needs at least two points');
  const levels = options.levels ?? CORRIDOR_LEVELS;
  const minZoom = options.minZoom ?? 7;
  const nearRadius = options.nearAirportRadiusM ?? 150_000;
  const ends = [path[0]!, path[path.length - 1]!];
  const cache = new Map<number, PlannedTile | null>();

  const lookup = async (c: Candidate): Promise<PlannedTile | null> => {
    const hit = cache.get(c.tileId);
    if (hit !== undefined) return hit;
    const src = pickSource(sources, c.z, c.x, c.y);
    const e = src ? await src.source.getEntry(c.tileId) : undefined;
    const planned = src && e ? { tileId: c.tileId, sourceId: src.id, offset: e.offset, length: e.length } : null;
    cache.set(c.tileId, planned);
    return planned;
  };

  let smallest: PackPlan | undefined;
  for (const level of levels) {
    const candidates = candidatesFor(path, level, minZoom, ends, nearRadius);
    const found = await mapLimit(candidates, options.concurrency ?? 8, lookup);
    const tiles = found.filter((t): t is PlannedTile => t !== null);
    const plan: PackPlan = {
      level,
      tiles,
      estimatedBytes: sizeOf(tiles),
      minZoom,
      maxZoom: level.maxZoom,
      bounds: boundsOf(path, level.radiusM),
    };
    if (plan.estimatedBytes <= options.budgetBytes) return plan;
    smallest = plan;
  }
  throw new CorridorTooLargeError(smallest!.estimatedBytes, options.budgetBytes);
}

export class CorridorTooLargeError extends Error {
  readonly smallestBytes: number;
  readonly budgetBytes: number;
  constructor(smallestBytes: number, budgetBytes: number) {
    super(`even the smallest corridor (${smallestBytes} B) exceeds the budget (${budgetBytes} B)`);
    this.name = 'CorridorTooLargeError';
    this.smallestBytes = smallestBytes;
    this.budgetBytes = budgetBytes;
  }
}

function boundsOf(path: readonly LonLat[], radiusM: number): [number, number, number, number] {
  const pad = radiusM / (EARTH_RADIUS_M * DEG);
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const p of path) {
    w = Math.min(w, p.lon);
    e = Math.max(e, p.lon);
    s = Math.min(s, p.lat);
    n = Math.max(n, p.lat);
  }
  // Unwrapped longitudes spanning more than the world, or crossing ±180: whole width.
  if (e - w + 2 * pad >= 360 || w - pad < -180 || e + pad > 180) {
    return [-180, clampLat(s - pad), 180, clampLat(n + pad)];
  }
  return [w - pad, clampLat(s - pad), e + pad, clampLat(n + pad)];
}

export interface ExtractOptions {
  codec: Codec;
  /** Gap below which two byte ranges are fetched in one request. */
  maxGapBytes?: number;
  metadata?: Record<string, unknown>;
  onProgress?: (doneBytes: number, totalBytes: number) => void;
}

/** Download the planned tiles (coalesced Range requests) and write a PMTiles v3 archive. */
export async function extractPack(
  plan: PackPlan,
  sources: readonly CorridorSource[],
  options: ExtractOptions,
): Promise<BuiltArchive> {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const headers = new Map<string, Header>();
  for (const id of new Set(plan.tiles.map((t) => t.sourceId))) headers.set(id, await byId.get(id)!.source.header());
  const first = headers.values().next().value;
  if (!first) throw new Error('empty pack plan');
  for (const h of headers.values()) {
    if (h.tileCompression !== first.tileCompression || h.tileType !== first.tileType) {
      throw new Error('sources use different tile formats');
    }
  }

  // Deduplicated tiles (oceans, empty land) share one source offset: count their bytes once,
  // like the reads below and sizeOf do.
  const unique = new Map<string, number>();
  for (const t of plan.tiles) unique.set(`${t.sourceId}:${t.offset}`, t.length);
  let total = 0;
  for (const length of unique.values()) total += length;
  let done = 0;
  const data = new Map<string, Uint8Array>();
  for (const [id, src] of byId) {
    const mine = plan.tiles.filter((t) => t.sourceId === id);
    if (!mine.length) continue;
    for (const span of coalesceRanges(mine, options.maxGapBytes ?? 64 * 1024)) {
      const bytes = await src.source.readTileData(span.start, span.end - span.start);
      for (const t of mine) {
        if (t.offset >= span.start && t.offset + t.length <= span.end && !data.has(`${id}:${t.offset}`)) {
          data.set(`${id}:${t.offset}`, bytes.subarray(t.offset - span.start, t.offset - span.start + t.length));
          done += t.length;
        }
      }
      options.onProgress?.(Math.min(done, total), total);
    }
  }

  const runs: TileRun[] = plan.tiles.map((t) => {
    const key = `${t.sourceId}:${t.offset}`;
    return { tileId: t.tileId, runLength: 1, key, data: data.get(key)! };
  });
  const [w, s, e, n] = plan.bounds;
  const info: ArchiveInfo = {
    tileCompression: first.tileCompression,
    tileType: first.tileType,
    minZoom: plan.minZoom,
    maxZoom: plan.maxZoom,
    minLon: w,
    minLat: s,
    maxLon: e,
    maxLat: n,
    centerZoom: plan.minZoom,
    centerLon: (w + e) / 2,
    centerLat: (s + n) / 2,
  };
  return buildArchive(runs, info, { ...(options.metadata ?? {}), planar: { level: plan.level.label } }, options.codec);
}
