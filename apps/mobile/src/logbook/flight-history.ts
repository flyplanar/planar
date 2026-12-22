import { decodeImportBytes, MAX_IMPORT_FILE_BYTES, readFlightLog } from '@planar/shared';
import { localDateTimeAt, localWallTimeToUtc } from '@planar/stats';
import { File } from 'expo-file-system';
import { getAirportByCode, getAirportByName, type AirportRow } from '@/db/airports';
import { importLoggedFlight } from '@/db/flights';

export type FlightHistoryImportResult = { kind: 'ok'; imported: number; skipped: number } | { kind: 'canceled' } | { kind: 'error'; message: string };

/** Import one local flight diary file without uploading its contents. */
export async function importFlightHistory(): Promise<FlightHistoryImportResult> {
  const picked = await File.pickFileAsync({
    mimeTypes: ['text/csv', 'text/plain', 'text/comma-separated-values', 'application/csv', 'application/vnd.ms-excel', 'application/json', 'application/octet-stream'],
  });
  if (picked.canceled || !picked.result) return { kind: 'canceled' };
  try {
    if (picked.result.size > MAX_IMPORT_FILE_BYTES) throw new Error('file exceeds the 32 MiB import limit');
    const { flights, unread } = readFlightLog(decodeImportBytes(await picked.result.bytes()));
    let imported = 0;
    let skipped = unread;
    const airportCache = new Map<string, Promise<AirportRow | null>>();
    const resolveAirport = (code: string, name: string | null | undefined) => {
      const key = `${code}|${name ?? ''}`;
      let result = airportCache.get(key);
      if (!result) {
        result = (async () => {
          const byCode = code ? await getAirportByCode(code) : null;
          return byCode ?? (name ? await getAirportByName(name) : null);
        })();
        airportCache.set(key, result);
      }
      return result;
    };
    for (const flight of flights) {
      const [departure, arrival] = await Promise.all([
        resolveAirport(flight.from, flight.departureAirportName),
        resolveAirport(flight.to, flight.arrivalAirportName),
      ]);
      if (!departure || !arrival) {
        skipped++;
        continue;
      }
      if (flight.departureAt !== null) {
        // The day shown is the one at the departure airport, not the one in UTC.
        const local = localDateTimeAt(flight.departureAt, departure);
        flight.departureDate = [local.year, local.month, local.day].map((part) => String(part).padStart(2, '0')).join('-');
      } else if (flight.departureLocalTime) {
        flight.departureAt = localWallTimeToUtc(flight.departureDate, flight.departureLocalTime, departure) ?? null;
      }
      if (flight.durationMinutes === null && flight.departureAt !== null && flight.arrivalLocalTime) {
        let arrivalDate = flight.arrivalDateLocal ?? flight.departureDate;
        // Without an arrival date, an arrival time earlier than the departure means the next day.
        if (flight.arrivalDateLocal === null && flight.departureLocalTime && flight.arrivalLocalTime <= flight.departureLocalTime) {
          const next = new Date(`${arrivalDate}T12:00:00Z`);
          next.setUTCDate(next.getUTCDate() + 1);
          arrivalDate = next.toISOString().slice(0, 10);
        }
        const arrivalAt = localWallTimeToUtc(arrivalDate, flight.arrivalLocalTime, arrival);
        if (arrivalAt !== null && arrivalAt > flight.departureAt) flight.durationMinutes = Math.round((arrivalAt - flight.departureAt) / 60_000);
      }
      if (await importLoggedFlight(flight, departure, arrival)) imported++;
      else skipped++;
    }
    return { kind: 'ok', imported, skipped };
  } catch (error) {
    return { kind: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}
