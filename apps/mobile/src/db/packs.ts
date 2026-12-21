import { getAppDb } from './app-db';

export type PackKind = 'world' | 'corridor' | 'airport' | 'terrain' | 'poi';

export interface PackRow {
  id: string;
  flight_id: string | null;
  kind: PackKind;
  /** File name inside the packs directory. */
  file: string;
  bytes: number;
  level: string | null;
  data_tag: string;
  created_at: number;
}

export async function upsertPack(p: Omit<PackRow, 'created_at'>): Promise<void> {
  const db = await getAppDb();
  await db.runAsync(
    `INSERT INTO packs (id, flight_id, kind, file, bytes, level, data_tag, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET file = excluded.file, bytes = excluded.bytes,
       level = excluded.level, data_tag = excluded.data_tag, created_at = excluded.created_at`,
    [p.id, p.flight_id, p.kind, p.file, p.bytes, p.level, p.data_tag, Date.now()],
  );
}

export async function getPack(id: string): Promise<PackRow | null> {
  const db = await getAppDb();
  return db.getFirstAsync<PackRow>('SELECT * FROM packs WHERE id = ?', [id]);
}

export async function listPacks(): Promise<PackRow[]> {
  const db = await getAppDb();
  return db.getAllAsync<PackRow>('SELECT * FROM packs ORDER BY created_at DESC');
}

export async function deletePackRow(id: string): Promise<void> {
  const db = await getAppDb();
  await db.runAsync('DELETE FROM packs WHERE id = ?', [id]);
}

export const WORLD_PACK_ID = 'world';
export const corridorPackId = (flightId: string) => `corridor:${flightId}`;
export const airportPackId = (ident: string) => `airport:${ident}`;
export const terrainPackId = (flightId: string) => `terrain:${flightId}`;
export const poiPackId = (flightId: string) => `poi:${flightId}`;
