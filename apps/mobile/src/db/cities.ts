import { getAirportByCode } from './airports';
import type { FlightRow } from './flights';

/** City names by airport ident, kept for the session (the airports database is read-only). */
const cache = new Map<string, string | null>();

/** City of every airport of these flights, by airport ident; airports without a known city are left out. */
export async function loadCities(flights: readonly FlightRow[]): Promise<Record<string, string>> {
  const idents = [...new Set(flights.flatMap((f) => [f.dep_ident, f.arr_ident]))];
  await Promise.all(
    idents
      .filter((id) => !cache.has(id))
      .map((id) =>
        getAirportByCode(id)
          .then((a) => cache.set(id, a?.city ?? null))
          .catch(() => undefined),
      ),
  );
  const out: Record<string, string> = {};
  for (const id of idents) {
    const city = cache.get(id);
    if (city) out[id] = city;
  }
  return out;
}

/** "Nice, Alpes-Maritimes" → "Nice": the short name for titles and map labels. */
export const shortCity = (city: string) => city.split(/[,(/]/)[0]!.trim() || city;
