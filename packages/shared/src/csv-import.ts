/**
 * Flight-track CSV import (J5): Planar exports and common aviation track logs such as
 * ForeFlight's timestamp/latitude/longitude rows. Delimited text is parsed without a runtime
 * dependency so the same importer works in Node and on Hermes.
 */
import { normalizeImportedPoints, MAX_IMPORTED_TRACK_POINTS, type ImportedTrack } from './gpx-import.ts';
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
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"' && cell.length === 0) quoted = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (quoted) throw new CsvTrackError('unterminated quoted field');
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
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

function timestampCell(value: string | undefined, delimiter: Delimiter): number | null {
  const text = value?.trim();
  if (!text) return null;
  const numeric = numberCell(text, delimiter);
  if (numeric !== null) {
    const milliseconds = numeric >= 1e12 ? numeric : numeric * 1000;
    return Number.isFinite(milliseconds) && milliseconds > 0 ? milliseconds : null;
  }
  const date = Date.parse(text);
  return Number.isFinite(date) ? date : null;
}

const get = (row: readonly string[], index: number) => (index < 0 ? undefined : row[index]);

/** Parse a Planar or common aviation CSV track into normalized, chronological points. */
export function parseCsvTrack(csv: string): ImportedTrack {
  const text = csv.replace(/^\uFEFF/, '');
  const rows = rowsFromCsv(text, detectDelimiter(text));
  const delimiter = detectDelimiter(text);
  let headerIndex = -1;
  let columns: { time: number; lat: number; lon: number } | null = null;

  for (let i = 0; i < rows.length; i++) {
    const headers = rows[i]!.map(normalizeHeader);
    const time = column(headers, ['time', 'timestamp', 'date time', 'datetime', 'epoch time']);
    const lat = column(headers, ['lat', 'latitude']);
    const lon = column(headers, ['lon', 'lng', 'long', 'longitude']);
    if (time >= 0 && lat >= 0 && lon >= 0) {
      headerIndex = i;
      columns = { time, lat, lon };
      break;
    }
  }
  if (headerIndex < 0 || !columns) throw new CsvTrackError('CSV needs time, latitude and longitude columns');

  const headers = rows[headerIndex]!.map(normalizeHeader);
  const altitude = column(headers, ['alt gnss m', 'altitude m', 'altitude meters', 'altitude ft', 'altitude feet', 'altitude', 'alt']);
  const speed = column(headers, ['ground speed mps', 'speed mps', 'ground speed km h', 'speed km h', 'ground speed knots', 'ground speed kts', 'speed knots', 'speed kts', 'ground speed', 'groundspeed', 'speed']);
  const track = column(headers, ['track deg', 'course true', 'course', 'track', 'heading']);
  const verticalSpeed = column(headers, ['vertical speed mps', 'vertical speed']);
  const pressure = column(headers, ['pressure hpa', 'pressure']);
  const accuracy = column(headers, ['h accuracy m', 'horizontal error', 'horizontal accuracy']);
  const altitudeHeader = altitude < 0 ? '' : headers[altitude]!;
  const speedHeader = speed < 0 ? '' : headers[speed]!;
  const altitudeFeet = /\b(?:ft|feet|foot)\b/.test(altitudeHeader) || altitudeHeader === 'altitude';
  const speedKnots = /\b(?:kts?|knots?)\b/.test(speedHeader) || speedHeader === 'speed' || speedHeader === 'ground speed' || speedHeader === 'groundspeed';
  const speedKmh = /km h|kmh/.test(speedHeader);
  const raw: TrackPoint[] = [];

  for (const row of rows.slice(headerIndex + 1)) {
    if (raw.length >= MAX_IMPORTED_TRACK_POINTS) throw new CsvTrackError(`more than ${MAX_IMPORTED_TRACK_POINTS} points`);
    const t = timestampCell(get(row, columns.time), delimiter);
    const lat = numberCell(get(row, columns.lat), delimiter);
    const lon = numberCell(get(row, columns.lon), delimiter);
    if (t === null || lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;

    let altGnssM = numberCell(get(row, altitude), delimiter);
    if (altGnssM !== null && altitudeFeet) altGnssM *= 0.3048;
    let groundSpeedMps = numberCell(get(row, speed), delimiter);
    if (groundSpeedMps !== null) {
      if (speedKnots) groundSpeedMps *= 0.514444;
      else if (speedKmh) groundSpeedMps /= 3.6;
    }
    const trackDeg = numberCell(get(row, track), delimiter);
    raw.push({
      t,
      lat,
      lon,
      altGnssM,
      groundSpeedMps: groundSpeedMps !== null && groundSpeedMps >= 0 ? groundSpeedMps : null,
      trackDeg: trackDeg !== null && trackDeg >= 0 && trackDeg < 360 ? trackDeg : null,
      verticalSpeedMps: numberCell(get(row, verticalSpeed), delimiter),
      pressureHpa: numberCell(get(row, pressure), delimiter),
      horizontalAccuracyM: numberCell(get(row, accuracy), delimiter),
      source: 'imported',
      phase: 'unknown',
    });
  }

  if (!raw.length) throw new CsvTrackError('no timestamped points');
  return { name: null, points: normalizeImportedPoints(raw) };
}
