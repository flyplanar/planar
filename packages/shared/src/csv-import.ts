/**
 * Flight-track CSV import (J5): Planar exports and common aviation track logs such as
 * ForeFlight's timestamp/latitude/longitude rows and CloudAhoy CA_CSV.3. Delimited text is
 * parsed without a runtime dependency so the same importer works in Node and on Hermes.
 */
import { normalizeImportedPoints, MAX_IMPORTED_TRACK_POINTS, type ImportedTrack } from './gpx-import.ts';
import { assertImportTextSize, MAX_IMPORTED_CELLS_PER_RECORD, MAX_IMPORTED_RAW_RECORDS, parseUtcTimestamp } from './import-text.ts';
import type { TrackPoint } from './model.ts';

export class CsvTrackError extends Error {
  override name = 'CsvTrackError';
}

type Delimiter = ',' | ';' | '\t';

function detectDelimiter(text: string): Delimiter {
  let quoted = false;
  const counts: Record<Delimiter, number> = { ',': 0, ';': 0, '\t': 0 };
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (char === '"') {
      if (quoted && text[i + 1] === '"') i++;
      else quoted = !quoted;
    } else if (!quoted && (char === '\n' || char === '\r')) break;
    else if (!quoted && char in counts) counts[char as Delimiter]++;
  }
  return (Object.keys(counts) as Delimiter[]).reduce((best, candidate) => (counts[candidate] > counts[best] ? candidate : best), ',');
}

function rowsFromCsv(text: string, delimiter: Delimiter): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let quoteClosed = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          quoteClosed = true;
        }
      } else cell += char;
      continue;
    }
    if (char === '"') {
      if (cell.length === 0 && !quoteClosed) quoted = true;
      else throw new CsvTrackError('unexpected quote in CSV field');
    } else if (char === delimiter) {
      if (row.length >= MAX_IMPORTED_CELLS_PER_RECORD) throw new CsvTrackError(`more than ${MAX_IMPORTED_CELLS_PER_RECORD} columns in a CSV row`);
      row.push(cell);
      cell = '';
      quoteClosed = false;
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      if (row.length >= MAX_IMPORTED_CELLS_PER_RECORD) throw new CsvTrackError(`more than ${MAX_IMPORTED_CELLS_PER_RECORD} columns in a CSV row`);
      row.push(cell);
      if (row.some((value) => value.trim())) {
        if (rows.length >= MAX_IMPORTED_RAW_RECORDS) throw new CsvTrackError(`more than ${MAX_IMPORTED_RAW_RECORDS} CSV rows`);
        rows.push(row);
      }
      row = [];
      cell = '';
      quoteClosed = false;
    } else if (quoteClosed && !/\s/.test(char)) throw new CsvTrackError('unexpected character after quoted field');
    else cell += char;
  }
  if (quoted) throw new CsvTrackError('unterminated quoted field');
  if (row.length >= MAX_IMPORTED_CELLS_PER_RECORD) throw new CsvTrackError(`more than ${MAX_IMPORTED_CELLS_PER_RECORD} columns in a CSV row`);
  row.push(cell);
  if (row.some((value) => value.trim())) {
    if (rows.length >= MAX_IMPORTED_RAW_RECORDS) throw new CsvTrackError(`more than ${MAX_IMPORTED_RAW_RECORDS} CSV rows`);
    rows.push(row);
  }
  return rows;
}

const normalizeHeader = (header: string) =>
  header
    .replace(/^\uFEFF/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

function column(headers: readonly string[], aliases: readonly string[]): number {
  const normalized = headers.map(normalizeHeader);
  for (const alias of aliases) {
    const index = normalized.findIndex((header) => header === alias || header.startsWith(`${alias} `));
    if (index >= 0) return index;
  }
  return -1;
}

function numberCell(value: string | undefined, delimiter: Delimiter): number | null {
  const trimmed = value?.trim();
  if (!trimmed || /^(?:-|n\/?a|null)$/i.test(trimmed)) return null;
  let normalized = trimmed;
  if (delimiter !== ',' && normalized.includes(',') && !normalized.includes('.')) normalized = normalized.replace(',', '.');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/** ISO-like date-time without `Z` or a numeric offset, with `T` or a space between the parts. */
const ISO_WITHOUT_OFFSET = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/;

/**
 * `localTime` comes from the header: offset-less ISO values are read in device time only when
 * the column says so ("Time (local)"). Otherwise they are taken as UTC, explicitly so under a
 * "Time (UTC)"/"Zulu" header and by default too, because aviation track logs record UTC and
 * the device that imports a file is often not in the time zone where it was recorded.
 */
function localIsoTimestamp(value: string): number | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2})(\.\d+)?)?$/.exec(value);
  if (!match) return null;
  const utc = parseUtcTimestamp(`${match[1]}T${match[2]}:${match[3] ?? '00'}${match[4] ?? ''}Z`);
  if (utc === null) return null;
  const local = Date.parse(`${match[1]}T${match[2]}:${match[3] ?? '00'}${match[4] ?? ''}`);
  return Number.isFinite(local) ? local : null;
}

function timestampCell(value: string | undefined, delimiter: Delimiter, localTime: boolean): number | null {
  const text = value?.trim();
  if (!text) return null;
  const numeric = numberCell(text, delimiter);
  if (numeric !== null) {
    const milliseconds = numeric >= 1e12 ? numeric : numeric * 1000;
    return Number.isFinite(milliseconds) && milliseconds > 0 ? milliseconds : null;
  }
  const iso = ISO_WITHOUT_OFFSET.exec(text);
  if (iso) {
    const canonical = `${iso[1]}T${iso[2]}`;
    return localTime ? localIsoTimestamp(canonical) : parseUtcTimestamp(`${canonical.length === 16 ? `${canonical}:00` : canonical}Z`);
  }
  // Strictly validate ISO-like values so invalid dates such as February 31 are not normalized by
  // different JS engines. Other common date strings keep Date.parse's documented-format fallback.
  if (/^\d{4}-\d{2}-\d{2}[T ]/.test(text)) return parseUtcTimestamp(text.replace(' ', 'T'));
  const date = Date.parse(text);
  return Number.isFinite(date) ? date : null;
}

type SpeedUnit = 'mps' | 'kmh' | 'knots' | 'mph' | 'fpm';

/**
 * Unit named after `base` in a normalized header ("ground speed mph" → "mph"), `bare` when
 * nothing follows, or null for a suffix we do not understand: such a column is ignored rather
 * than stored as if it were SI.
 */
function speedUnit(header: string, base: RegExp, bare: SpeedUnit): SpeedUnit | null {
  if (/^knots? gs$/.test(header)) return 'knots';
  if (/^fpm vs$/.test(header)) return 'fpm';
  const suffix = header.replace(base, '').trim();
  if (!suffix) return bare;
  if (/^(?:mps|m s|ms)$/.test(suffix)) return 'mps';
  if (/^(?:km h|kmh|kph)$/.test(suffix)) return 'kmh';
  if (/^(?:kts?|knots?)$/.test(suffix)) return 'knots';
  if (suffix === 'mph') return 'mph';
  if (/^(?:fpm|ft min|feet min|feet per minute)$/.test(suffix)) return 'fpm';
  return null;
}

const SPEED_TO_MPS: Record<SpeedUnit, number> = { mps: 1, kmh: 1 / 3.6, knots: 0.514444, mph: 0.44704, fpm: 0.00508 };

const get = (row: readonly string[], index: number) => (index < 0 ? undefined : row[index]);

/** Parse a Planar or common aviation CSV track into normalized, chronological points. */
export function parseCsvTrack(csv: string): ImportedTrack {
  assertImportTextSize(csv);
  const text = csv.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(text);
  const rows = rowsFromCsv(text, delimiter);
  const cloudAhoy = normalizeHeader(rows[0]?.[0] ?? '') === 'metadata' && rows[0]?.[1]?.trim().toUpperCase() === 'CA_CSV.3';
  let headerIndex = -1;
  let columns: { time: number; lat: number; lon: number } | null = null;

  for (let i = 0; i < rows.length; i++) {
    const headers = rows[i]!.map(normalizeHeader);
    const time = column(headers, ['time', 'timestamp', 'date time', 'datetime', 'epoch time', ...(cloudAhoy ? ['seconds t'] : [])]);
    const lat = column(headers, ['lat', 'latitude', ...(cloudAhoy ? ['degrees lat'] : [])]);
    const lon = column(headers, ['lon', 'lng', 'long', 'longitude', ...(cloudAhoy ? ['degrees lon'] : [])]);
    if (time >= 0 && lat >= 0 && lon >= 0) {
      headerIndex = i;
      columns = { time, lat, lon };
      break;
    }
  }
  if (headerIndex < 0 || !columns) throw new CsvTrackError('CSV needs time, latitude and longitude columns');

  const headers = rows[headerIndex]!.map(normalizeHeader);
  const relativeTime = cloudAhoy && headers[columns.time] === 'seconds t';
  const gmtRow = relativeTime ? rows.find((row) => normalizeHeader(row[0] ?? '') === 'gmt') : undefined;
  const gmtBaseMs = gmtRow ? timestampCell(gmtRow[1], delimiter, false) : null;
  if (relativeTime && gmtBaseMs === null) throw new CsvTrackError('CloudAhoy CSV needs a GMT metadata row');
  const altitude = column(headers, ['alt gnss m', 'altitude m', 'altitude meters', 'altitude ft', 'altitude feet', 'feet alt gps', 'ft alt gps', 'alt gps', 'altitude', 'alt']);
  const speed = column(headers, ['ground speed mps', 'speed mps', 'ground speed km h', 'speed km h', 'ground speed knots', 'ground speed kts', 'speed knots', 'speed kts', 'ground speed', 'groundspeed', 'speed', 'knots gs']);
  const track = column(headers, ['track deg', 'degrees trk', 'course true', 'course', 'track', 'heading']);
  const verticalSpeed = column(headers, ['vertical speed mps', 'vertical speed', 'fpm vs']);
  const pressure = column(headers, ['pressure hpa', 'pressure']);
  const accuracy = column(headers, ['h accuracy m', 'horizontal error', 'horizontal accuracy']);
  const altitudeHeader = altitude < 0 ? '' : headers[altitude]!;
  const altitudeFeet = /\b(?:ft|feet|foot)\b/.test(altitudeHeader) || altitudeHeader === 'altitude';
  // A bare "Speed" is knots (ForeFlight and most aviation logs); a bare "Vertical speed" is m/s,
  // as in Planar's own export.
  const speedUnitFound = speed < 0 ? null : speedUnit(headers[speed]!, /^(?:ground speed|groundspeed|speed)\b/, 'knots');
  const verticalUnitFound = verticalSpeed < 0 ? null : speedUnit(headers[verticalSpeed]!, /^vertical speed\b/, 'mps');
  // fpm is a vertical unit only; on a ground speed column it is as unknown as any other suffix.
  const speedFactor = speedUnitFound === null || speedUnitFound === 'fpm' ? null : SPEED_TO_MPS[speedUnitFound];
  const verticalFactor = verticalUnitFound === null ? null : SPEED_TO_MPS[verticalUnitFound];
  const localTime = /\blocal\b/.test(headers[columns.time]!);
  const raw: TrackPoint[] = [];

  for (const row of rows.slice(headerIndex + 1)) {
    const timeValue = get(row, columns.time);
    const relativeSeconds = relativeTime ? numberCell(timeValue, delimiter) : null;
    const t = relativeTime
      ? relativeSeconds === null || gmtBaseMs === null ? null : gmtBaseMs + relativeSeconds * 1000
      : timestampCell(timeValue, delimiter, localTime);
    const lat = numberCell(get(row, columns.lat), delimiter);
    const lon = numberCell(get(row, columns.lon), delimiter);
    if (t === null || lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    if (raw.length >= MAX_IMPORTED_TRACK_POINTS) throw new CsvTrackError(`more than ${MAX_IMPORTED_TRACK_POINTS} points`);

    let altGnssM = numberCell(get(row, altitude), delimiter);
    if (altGnssM !== null && altitudeFeet) altGnssM *= 0.3048;
    const rawSpeed = speedFactor === null ? null : numberCell(get(row, speed), delimiter);
    const groundSpeedMps = rawSpeed === null ? null : rawSpeed * speedFactor!;
    const rawVertical = verticalFactor === null ? null : numberCell(get(row, verticalSpeed), delimiter);
    const trackDeg = numberCell(get(row, track), delimiter);
    raw.push({
      t,
      lat,
      lon,
      altGnssM,
      groundSpeedMps: groundSpeedMps !== null && groundSpeedMps >= 0 ? groundSpeedMps : null,
      trackDeg: trackDeg !== null && trackDeg >= 0 && trackDeg < 360 ? trackDeg : null,
      verticalSpeedMps: rawVertical === null ? null : rawVertical * verticalFactor!,
      pressureHpa: numberCell(get(row, pressure), delimiter),
      horizontalAccuracyM: numberCell(get(row, accuracy), delimiter),
      source: 'imported',
      phase: 'unknown',
    });
  }

  if (!raw.length) throw new CsvTrackError('no timestamped points');
  return { name: null, points: normalizeImportedPoints(raw) };
}
