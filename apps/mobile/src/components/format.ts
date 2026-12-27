import { timeZoneAt } from '@planar/stats';

/** "12,4 Mo" / "12.4 MB", locale-aware, from bytes (MiB, as the D10 limit). */
export function formatMegabytes(bytes: number, locale: string): string {
  const mb = bytes / 2 ** 20;
  const unit = locale.startsWith('fr') ? 'Mo' : 'MB';
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: mb < 10 ? 1 : 0 }).format(mb)} ${unit}`;
}

/** "12,4 Mo", or "2 Go" from a gibibyte up. */
export function formatStorage(bytes: number, locale: string): string {
  const gb = bytes / 2 ** 30;
  if (gb < 1) return formatMegabytes(bytes, locale);
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: gb < 10 ? 1 : 0 }).format(gb)} ${locale.startsWith('fr') ? 'Go' : 'GB'}`;
}

/** "1 234 km" */
export function formatKm(meters: number, locale: string): string {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(meters / 1000)} km`;
}

/** Long, localised date from "YYYY-MM-DD" (read as a local calendar date). */
export function formatFlightDate(date: string, locale: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(y!, m! - 1, d!),
  );
}

/** "14:05" at a place, on its own clock. */
export function clockAt(at: number, place: { lat: number; lon: number }, locale: string): string {
  const format = (timeZone?: string) => new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone }).format(at);
  try {
    return format(timeZoneAt(place));
  } catch {
    return format();
  }
}
