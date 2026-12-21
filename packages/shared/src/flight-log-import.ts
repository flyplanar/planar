/** Pure importers for user-owned flight diary files. No third-party data is bundled. */
export type FlightLogSource = 'flightradar24' | 'openflights' | 'app-in-the-air';

export interface ImportedFlightLog {
  source: FlightLogSource;
  departureDate: string;
  departureAt: number | null;
  departureLocalTime: string | null;
  arrivalDateLocal: string | null;
  arrivalLocalTime: string | null;
  from: string;
  to: string;
  airline: string | null;
  flightNumber: string | null;
  aircraftType: string | null;
  durationMinutes: number | null;
  seat: string | null;
}

export class FlightLogImportError extends Error {
  override name = 'FlightLogImportError';
}

type Delimiter = ',' | ';' | '\t';

function parseRows(text: string, delimiter: Delimiter): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.length === 0) quoted = true;
    else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (quoted) throw new FlightLogImportError('unterminated quoted field');
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function chooseDelimiter(line: string): Delimiter {
  let quoted = false;
  const counts: Record<Delimiter, number> = { ',': 0, ';': 0, '\t': 0 };
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch in counts) counts[ch as Delimiter]++;
  }
  return (Object.keys(counts) as Delimiter[]).sort((a, b) => counts[b] - counts[a])[0] ?? ',';
}

const norm = (value: string) => value.replace(/^\uFEFF/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const missing = (value: string | undefined) => !value || /^(?:-|none|null|n\/?a|unknown)$/i.test(value.trim());
const clean = (value: string | undefined) => missing(value) ? null : value!.trim();

function field(headers: readonly string[], aliases: readonly string[]): number {
  for (const alias of aliases) {
    const i = headers.findIndex((header) => {
      const actual = norm(header);
      const expected = norm(alias);
      return actual === expected || actual.startsWith(`${expected} `);
    });
    if (i >= 0) return i;
  }
  return -1;
}

function airportCode(value: string | undefined): string | null {
  if (!value) return null;
  const candidates = value.toUpperCase().match(/\b[A-Z0-9]{3,4}\b/g);
  return candidates?.[0] ?? null;
}

function parseDate(value: string | undefined): { date: string; at: number | null; localTime: string | null } | null {
  const raw = value?.trim();
  if (!raw) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(raw);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    const check = new Date(Date.UTC(y, m - 1, d));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
    const hasOffset = raw.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(raw);
    return {
      date: `${match[1]}-${match[2]}-${match[3]}`,
      at: match[4] && hasOffset ? (Date.parse(raw) || null) : null,
      localTime: match[4] && !hasOffset ? `${match[4]}:${match[5]}` : null,
    };
  }
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  const eu = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(raw);
  if (us || eu) {
    const m = Number((us ?? eu)![1]);
    const d = Number((us ?? eu)![2]);
    const y = Number((us ?? eu)![3]);
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
    return { date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, at: null, localTime: null };
  }
  if (/^\d{4}$/.test(raw)) return { date: `${raw}-01-01`, at: null, localTime: null };
  return null;
}

function duration(value: string | undefined): number | null {
  if (!value) return null;
  const hoursMinutes = /^(\d{1,3}):(\d{2})$/.exec(value.trim());
  if (hoursMinutes) return Number(hoursMinutes[1]) * 60 + Number(hoursMinutes[2]);
  const numeric = /^(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)$/i.exec(value.trim());
  return numeric ? Math.round(Number(numeric[1]) * 60) : null;
}

function rowFlight(
  row: readonly string[],
  columns: { date: number; from: number; to: number; airline: number; number: number; aircraft: number; duration: number; seat: number; departureTime?: number; arrivalTime?: number },
  source: FlightLogSource,
): ImportedFlightLog | null {
  const when = parseDate(row[columns.date]);
  const from = airportCode(row[columns.from]);
  const to = airportCode(row[columns.to]);
  if (!when || !from || !to) return null;
  const airline = clean(row[columns.airline]);
  const rawNumber = clean(row[columns.number]);
  const numberWithCarrier = /^([A-Z0-9]{2,3})\s*[- ]?\s*(\d{1,5}[A-Z]?)$/i.exec(rawNumber ?? '');
  return {
    source,
    departureDate: when.date,
    departureAt: when.at,
    departureLocalTime: when.localTime,
    arrivalDateLocal: null,
    arrivalLocalTime: null,
    from,
    to,
    airline,
    flightNumber: numberWithCarrier ? numberWithCarrier[0].replace(/[\s-]/g, '').toUpperCase() : rawNumber,
    aircraftType: clean(row[columns.aircraft]),
    durationMinutes: duration(row[columns.duration]),
    seat: clean(row[columns.seat]),
  };
}

function parseHeaderFile(rows: string[][], source: 'flightradar24' | 'openflights'): ImportedFlightLog[] {
  const header = rows[0]!.map((cell) => norm(cell));
  const columns = {
    date: field(header, ['date', 'departure date']),
    from: field(header, ['from', 'origin', 'departure airport', 'departure']),
    to: field(header, ['to', 'destination', 'arrival airport', 'arrival']),
    airline: field(header, ['airline', 'carrier', 'company']),
    number: field(header, ['flight number', 'flight_number', 'flight code', 'number']),
    aircraft: field(header, ['aircraft', 'aircraft type', 'plane']),
    duration: field(header, ['duration', 'flight time']),
    seat: field(header, ['seat', 'seat number']),
    departureTime: field(header, ['dep time', 'departure time', 'departure time local']),
    arrivalTime: field(header, ['arr time', 'arrival time', 'arrival time local']),
  };
  if (columns.date < 0 || columns.from < 0 || columns.to < 0) {
    throw new FlightLogImportError(`${source} CSV needs date, origin and destination columns`);
  }
  return rows.slice(1).map((row) => {
    const flight = rowFlight(row, columns, source);
    if (!flight) return null;
    if (!flight.departureLocalTime && columns.departureTime >= 0) {
      const time = row[columns.departureTime]?.trim();
      if (time && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(time)) flight.departureLocalTime = time;
    }
    if (flight.departureLocalTime) {
      const time = flight.departureLocalTime.split(':').map(Number);
      if (time.length === 2) flight.departureLocalTime = `${String(time[0]).padStart(2, '0')}:${String(time[1]).padStart(2, '0')}`;
    }
    if (columns.arrivalTime >= 0) {
      const time = row[columns.arrivalTime]?.trim();
      if (time && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(time)) {
        const parts = time.split(':').map(Number);
        flight.arrivalLocalTime = `${String(parts[0]).padStart(2, '0')}:${String(parts[1]).padStart(2, '0')}`;
        flight.arrivalDateLocal = flight.departureDate;
      }
    }
    return flight;
  }).filter((flight): flight is ImportedFlightLog => flight !== null);
}

/** Import official OpenFlights headers, common myFlightradar24 export headers, or App in the Air data.txt. */
export function parseFlightLog(text: string): ImportedFlightLog[] {
  const cleanText = text.replace(/^\uFEFF/, '').trim();
  if (!cleanText) throw new FlightLogImportError('empty flight log');
  const lines = cleanText.split(/\r?\n/).filter((line) => line.trim());
  const delimiter = chooseDelimiter(lines[0]!);
  const rows = parseRows(cleanText, delimiter);
  const header = rows[0]!.map((cell) => norm(cell));
  if (header[0] === 'date' && header[1] === 'from' && header[2] === 'to') return parseHeaderFile(rows, 'openflights');
  if (field(header, ['flight number', 'flight_number', 'flight code']) >= 0 && field(header, ['origin', 'from', 'departure airport']) >= 0) {
    return parseHeaderFile(rows, 'flightradar24');
  }
  if (header.includes('flight number') && header.includes('from') && header.includes('to')) return parseHeaderFile(rows, 'flightradar24');

  // App in the Air's emailed data.txt was a semicolon separated export. Third-party parsers
  // document flight fields at positions 7–15; accept only plausible rows so section metadata is skipped.
  const appFlights: ImportedFlightLog[] = [];
  for (const row of rows) {
    if (row.length < 16) continue;
    const from = airportCode(row[10]);
    const to = airportCode(row[11]);
    const when = parseDate(row[12]);
    const arrived = parseDate(row[13]);
    if (!from || !to || !when) continue;
    const elapsed = when.at !== null && arrived && arrived.at !== null ? Math.round((arrived.at - when.at) / 60_000) : null;
    appFlights.push({
      source: 'app-in-the-air',
      departureDate: when.date,
      departureAt: when.at,
      departureLocalTime: when.localTime,
      arrivalDateLocal: arrived?.date ?? (parseDate(row[15])?.date ?? null),
      arrivalLocalTime: parseDate(row[15])?.localTime ?? null,
      from,
      to,
      airline: clean(row[7]),
      flightNumber: clean(row[8]),
      aircraftType: clean(row[9]),
      durationMinutes: elapsed !== null && elapsed > 0 ? elapsed : null,
      seat: clean(row[1]),
    });
  }
  if (appFlights.length) return appFlights;

  if (header.includes('date') && header.includes('from') && header.includes('to')) return parseHeaderFile(rows, 'openflights');
  throw new FlightLogImportError('unrecognized flight diary format');
}
