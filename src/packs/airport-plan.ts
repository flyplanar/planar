/**
 * Airport plans (runways, taxiways, aprons, terminals, gates) from OpenStreetMap, fetched with
 * one Overpass query per airport when a flight is prepared, and kept as GeoJSON next to the
 * other packs. Shared by every flight using the airport; refreshed after PLAN_MAX_AGE_MS.
 */
import { airportPlanQuery, DEFAULT_OVERPASS_URL, localDateString, normalisePublicHttpsEndpoint, overpassToAirportPlan, type AirportPlan } from '@planar/shared';
import { Directory, File, Paths } from 'expo-file-system';
import { airportPackId, getPack, upsertPack, type PackRow } from '@/db/packs';
import { useSettings } from '@/settings/store';
import { requestWithTimeout } from '@/network/request';

const PLAN_MAX_AGE_MS = 30 * 86_400_000;
const TIMEOUT_MS = 120_000;

const dir = () => {
  const d = new Directory(Paths.document, 'packs');
  d.create({ intermediates: true, idempotent: true });
  return d;
};

const fileOf = (row: Pick<PackRow, 'file'>) => new File(dir(), row.file);

export interface AirportRef {
  ident: string;
  lat: number;
  lon: number;
}

/** Download (or keep) the plan of one airport. Returns its pack row. */
export async function ensureAirportPlan(airport: AirportRef): Promise<PackRow> {
  const id = airportPackId(airport.ident);
  const current = await getPack(id);
  if (current && fileOf(current).exists && Date.now() - current.created_at < PLAN_MAX_AGE_MS) return current;

  const endpoint = normalisePublicHttpsEndpoint(useSettings.getState().overpassUrl?.trim() || DEFAULT_OVERPASS_URL);
  const text = await requestWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(airportPlanQuery(airport.lat, airport.lon))}`,
    },
    TIMEOUT_MS,
    async (res) => {
      if (!res.ok) throw new Error('Airport plan source is unavailable.');
      return res.text();
    },
  );
  const body = JSON.parse(text) as { elements?: []; remark?: string };
  // Overpass reports timeouts and memory limits with HTTP 200 and a partial (or empty) result.
  if (body.remark && /error/i.test(body.remark)) throw new Error('Airport plan source could not complete the request.');
  const plan = overpassToAirportPlan(body.elements ?? []);
  const json = JSON.stringify(plan);
  const name = `airport-${airport.ident.replace(/[^A-Za-z0-9-]/g, '_')}.geojson`;
  const file = new File(dir(), name);
  if (file.exists) file.delete();
  await file.write(json);
  const row = { id, flight_id: null, kind: 'airport' as const, file: name, bytes: json.length, level: null, data_tag: `osm-${localDateString(new Date())}` };
  await upsertPack(row);
  return { ...row, created_at: Date.now() };
}

/** The stored plan of an airport, or null if it was never downloaded. */
export async function loadAirportPlan(ident: string): Promise<AirportPlan | null> {
  const row = await getPack(airportPackId(ident));
  if (!row || !fileOf(row).exists) return null;
  try {
    return JSON.parse(await fileOf(row).text()) as AirportPlan;
  } catch {
    return null;
  }
}

/** Whether a plan is stored, however old: an outdated plan is still usable. */
export async function hasAirportPlan(ident: string): Promise<boolean> {
  const row = await getPack(airportPackId(ident));
  return !!row && fileOf(row).exists;
}
