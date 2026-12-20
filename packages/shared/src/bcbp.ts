/**
 * IATA Bar Coded Boarding Pass (BCBP, Resolution 792) decoder (J3): the text of the PDF417 /
 * Aztec / QR code printed on boarding passes and shown in wallet apps. Only the fields useful to
 * Planar are kept; the security data and airline-private fields are ignored.
 *
 * Layout ("M" format): header (23 chars) + per leg 35 mandatory chars, a 2-hex-digit size and
 * that many chars of conditional data. The first leg's conditional data starts with a version
 * block (">", version, 2-hex size, unique items) before the leg's own repeated items.
 */

export interface BoardingPassLeg {
  pnr: string;
  from: string;
  to: string;
  /** Operating carrier designator (IATA, e.g. "AF"). */
  carrier: string;
  /** Flight number without leading zeros, with its optional suffix ("6", "1234A"). */
  flightNumber: string;
  /** Day of the year of the flight (1–366), as encoded. */
  julianDay: number;
  /** Resolved local date of the flight, YYYY-MM-DD. */
  date: string;
  compartment: string;
  /** Seat without leading zeros ("12A"), or null when not assigned. */
  seat: string | null;
  sequence: string | null;
  marketingCarrier: string | null;
  frequentFlyer: { airline: string; number: string } | null;
}

export interface BoardingPass {
  /** "SURNAME/GIVEN NAMES" as printed. */
  passengerName: string;
  eTicket: boolean;
  legs: BoardingPassLeg[];
  version: number | null;
}

export class BcbpError extends Error {
  override name = 'BcbpError';
}

class Cursor {
  private readonly s: string;
  pos = 0;
  constructor(s: string) {
    this.s = s;
  }
  get left(): number {
    return this.s.length - this.pos;
  }
  take(n: number, what: string): string {
    if (this.left < n) throw new BcbpError(`truncated ${what}`);
    const v = this.s.slice(this.pos, this.pos + n);
    this.pos += n;
    return v;
  }
  /** Like take, but returns what is left (possibly '') when the data is shorter. */
  takeUpTo(n: number): string {
    const v = this.s.slice(this.pos, this.pos + Math.max(0, n));
    this.pos += v.length;
    return v;
  }
  peekHex(): boolean {
    return /^[0-9A-Fa-f]{2}$/.test(this.s.slice(this.pos, this.pos + 2));
  }
  hex(what: string): number {
    const raw = this.take(2, what);
    if (!/^[0-9A-Fa-f]{2}$/.test(raw)) throw new BcbpError(`invalid size ${JSON.stringify(raw)} for ${what}`);
    return parseInt(raw, 16);
  }
}

const blank = (v: string) => v.trim() || null;

function cleanSeat(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const m = /^0*(\d+)([A-Z]?)$/.exec(v);
  return m ? `${m[1]}${m[2]}` : v;
}

function cleanFlightNumber(raw: string): string {
  const m = /^0*(\d+)\s*([A-Z]?)\s*$/.exec(raw.trim());
  if (!m) throw new BcbpError(`invalid flight number ${JSON.stringify(raw)}`);
  return `${m[1]}${m[2]}`;
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const pad = (n: number) => String(n).padStart(2, '0');

function dateOfDay(year: number, day: number): string | null {
  if (day < 1 || day > (isLeap(year) ? 366 : 365)) return null;
  const d = new Date(Date.UTC(year, 0, day));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

const DAY_MS = 86_400_000;
/** A pass may be issued (and scanned) a little before the flight, never long before. */
const MAX_DAYS_AHEAD = 30;

const utc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
};

/** Date of issue of the pass (BCBP v2+, unique items): last digit of the year and day of year. */
export interface IssueDate {
  yearDigit: number;
  day: number;
}

/**
 * The barcode has no year. With the date of issue, the flight is the first such day on or after
 * the issue. Otherwise, passes being issued at most days before the flight and logged later, take
 * the latest year that does not put the flight more than a month after the reference (today).
 */
export function resolveJulianDay(day: number, reference: Date, issue?: IssueDate | null): string {
  const y = reference.getFullYear();
  const limit = Date.UTC(y, reference.getMonth(), reference.getDate()) + MAX_DAYS_AHEAD * DAY_MS;
  if (issue) {
    for (let year = y + 1; year >= y - 10; year--) {
      if (year % 10 !== issue.yearDigit) continue;
      const issued = dateOfDay(year, issue.day);
      if (!issued || utc(issued) > limit) continue;
      const same = dateOfDay(year, day);
      const date = same && utc(same) >= utc(issued) ? same : dateOfDay(year + 1, day);
      if (date) return date;
    }
  }
  for (const year of [y + 1, y, y - 1, y - 2, y - 3, y - 4]) {
    const date = dateOfDay(year, day);
    if (date && utc(date) <= limit) return date;
  }
  throw new BcbpError(`invalid day of year ${day}`);
}

/** Leg's repeated conditional items (the part after the version/unique block). */
function parseRepeated(c: Cursor, end: number) {
  const out = { marketingCarrier: null as string | null, frequentFlyer: null as { airline: string; number: string } | null };
  // Optional data: airline-private text without the expected size is ignored, not an error.
  if (end - c.pos < 2 || !c.peekHex()) return out;
  const size = c.hex('repeated conditional size');
  const stop = Math.min(end, c.pos + size);
  const take = (n: number) => c.takeUpTo(Math.min(n, stop - c.pos));
  take(3); // airline numeric code
  take(10); // document form / serial number
  take(1); // selectee indicator
  take(1); // international documentation verification
  out.marketingCarrier = blank(take(3));
  const ffAirline = blank(take(3));
  const ffNumber = blank(take(16));
  if (ffAirline && ffNumber) out.frequentFlyer = { airline: ffAirline, number: ffNumber };
  c.pos = stop;
  return out;
}

export function parseBoardingPass(raw: string, reference = new Date()): BoardingPass {
  const text = raw.replace(/\r?\n$/, '');
  const c = new Cursor(text);
  const format = c.take(1, 'format code');
  if (format !== 'M') throw new BcbpError(`unsupported format ${JSON.stringify(format)}`);
  const legCount = Number(c.take(1, 'number of legs'));
  if (!Number.isInteger(legCount) || legCount < 1 || legCount > 9) throw new BcbpError('invalid number of legs');
  const passengerName = c.take(20, 'passenger name').trim();
  const eTicket = c.take(1, 'electronic ticket indicator') === 'E';
  let version: number | null = null;
  let issue: IssueDate | null = null;
  const legs: BoardingPassLeg[] = [];

  for (let i = 0; i < legCount; i++) {
    const pnr = c.take(7, 'PNR').trim();
    const from = c.take(3, 'origin').trim();
    const to = c.take(3, 'destination').trim();
    const carrier = c.take(3, 'carrier').trim();
    const flightNumber = cleanFlightNumber(c.take(5, 'flight number'));
    const dayRaw = c.take(3, 'date of flight').trim();
    const compartment = c.take(1, 'compartment').trim();
    const seat = cleanSeat(c.take(4, 'seat'));
    const sequence = blank(c.take(5, 'check-in sequence'));
    c.take(1, 'passenger status');
    const size = c.hex('conditional size');
    // Scanners and wallet apps may trim trailing blanks of the last leg: clamp, do not fail.
    const end = Math.min(c.pos + size, text.length);
    if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) throw new BcbpError('invalid airport codes');
    const julianDay = Number(dayRaw);
    if (!Number.isInteger(julianDay) || julianDay < 1 || julianDay > 366) throw new BcbpError(`invalid date ${JSON.stringify(dayRaw)}`);

    let extra: ReturnType<typeof parseRepeated> = { marketingCarrier: null, frequentFlyer: null };
    if (size > 0) {
      if (i === 0 && text[c.pos] === '>') {
        c.pos++;
        version = Number(c.takeUpTo(1)) || null;
        if (end - c.pos >= 2 && c.peekHex()) {
          const unique = c.hex('unique conditional size');
          const stop = Math.min(end, c.pos + unique);
          // Passenger description, source of check-in, source of issuance, then the date of issue.
          const issueRaw = text.slice(c.pos + 3, c.pos + 7);
          if (stop - c.pos >= 7 && /^\d{4}$/.test(issueRaw)) {
            const d = Number(issueRaw.slice(1));
            if (d >= 1 && d <= 366) issue = { yearDigit: Number(issueRaw[0]), day: d };
          }
          c.pos = stop;
        }
      }
      if (c.pos < end) extra = parseRepeated(c, end);
    }
    c.pos = end;
    legs.push({
      pnr,
      from,
      to,
      carrier,
      flightNumber,
      julianDay,
      date: resolveJulianDay(julianDay, reference, issue),
      compartment,
      seat,
      sequence,
      ...extra,
    });
  }
  return { passengerName, eTicket, legs, version };
}

/** Cheap check before trying to parse (e.g. to filter other barcodes seen by the camera). */
export const looksLikeBoardingPass = (raw: string) => /^M[1-9].{20}[E ]/.test(raw) && raw.length >= 60;

/**
 * Barcode text of an Apple Wallet / Google Wallet-compatible pass (`pass.json` of a .pkpass),
 * when it is a boarding pass barcode.
 */
export function boardingPassTextFromPassJson(json: unknown): string | null {
  const pass = json as { barcodes?: { message?: unknown }[]; barcode?: { message?: unknown } } | null;
  const messages = [...(pass?.barcodes ?? []), ...(pass?.barcode ? [pass.barcode] : [])]
    .map((b) => b.message)
    .filter((m): m is string => typeof m === 'string');
  return messages.find(looksLikeBoardingPass) ?? null;
}
