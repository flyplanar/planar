/** Offline Natural Earth country geometries read from the bundled places database. */
import type { CountryArea } from '@planar/stats';
import { getPoisDb } from './pois';

interface CountryRow {
  id: string;
  name: string;
  geometry_type: 'Polygon' | 'MultiPolygon';
  geometry_json: string;
}

let areasPromise: Promise<CountryArea[]> | undefined;

/** Load the small 1:110m country geometry set once for offline country-overflight statistics. */
export function getCountryAreas(): Promise<CountryArea[]> {
  areasPromise ??= loadCountryAreas().catch((error: unknown) => {
    areasPromise = undefined;
    throw error;
  });
  return areasPromise;
}

async function loadCountryAreas(): Promise<CountryArea[]> {
  const db = await getPoisDb();
  const rows = await db.getAllAsync<CountryRow>(
    `SELECT id, name, geometry_type, geometry_json
       FROM countries
      ORDER BY name COLLATE NOCASE`,
  );

  return rows.map((row) => {
    const geometry = JSON.parse(row.geometry_json) as CountryArea['geometry'];
    if (geometry.type !== row.geometry_type) {
      throw new Error(`Country ${row.id} has mismatched geometry type`);
    }
    return { id: row.id, name: row.name, geometry };
  });
}
