/**
 * Rough block time from great-circle distance, used before any provider data (manual flights):
 * a fixed allowance for taxi, climb and descent plus cruise at a typical jet ground speed.
 * Calibrated on schedules: CDG–NCE (690 km) ≈ 1 h 30, CDG–JFK (5 840 km) ≈ 8 h 20.
 */
export const BLOCK_OVERHEAD_MIN = 40;
export const CRUISE_KMH = 780;

export function estimateBlockMinutes(distanceM: number): number {
  if (!(distanceM > 0)) return 0;
  return Math.round(BLOCK_OVERHEAD_MIN + (distanceM / 1000 / CRUISE_KMH) * 60);
}

/** "1 h 30" / "8 h 05" / "45 min". */
export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h} h ${String(r).padStart(2, '0')}` : `${r} min`;
}

/** Local calendar date "YYYY-MM-DD" of a Date (in the device time zone). */
export function localDateString(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Valid "YYYY-MM-DD" calendar date. */
export function isDateString(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}

/** "AF 1234", "af1234", "U2 4567" → { carrier: 'AF', number: '1234' }; null if not a flight number. */
export function parseFlightNumber(input: string): { carrier: string; number: string } | null {
  const m = /^\s*([A-Z0-9]{2}[A-Z]?)\s*-?\s*(\d{1,4}[A-Z]?)\s*$/i.exec(input);
  if (!m) return null;
  const carrier = m[1]!.toUpperCase();
  // Two-character codes may contain a digit, but not two digits.
  if (/^\d\d/.test(carrier)) return null;
  return { carrier, number: m[2]!.toUpperCase().replace(/^0+(?=\d)/, '') };
}
