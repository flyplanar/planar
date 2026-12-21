/**
 * Raw sensor recording (J1e): what the phone's GNSS and barometer reported during a flight,
 * untouched, one JSON object per line. The app writes it, the engine is tuned against it.
 *
 *   {"k":"header","format":1,"trackId":"…","createdAt":…,"appVersion":"…","platform":"ios",…}
 *   {"k":"loc","rx":<receipt ms>,"loc":<the OS location object, as given>}
 *   {"k":"p","t":<ms>,"hPa":1013.2}
 *   {"k":"resume","rx":<ms>}   a new process (headless relaunch) appended to the file
 *   {"k":"cap","rx":<ms>}      the size cap was reached: nothing was recorded after it
 *
 * Writers only ever append and end every line with "\n", so a crash can at worst leave the
 * last line cut short. A failed append (full disk) can also leave a cut line in the middle, which
 * the writer follows with a fresh line; readers drop such lines and keep the rest.
 */

export const RAW_RECORDING_FORMAT = 1;

export interface RawRecordingHeader {
  format: number;
  trackId: string;
  /** When the file was started (ms since epoch). */
  createdAt: number;
  appVersion: string | null;
  platform: string | null;
  osVersion: string | null;
  device: string | null;
}

/**
 * One OS fix. The four main coordinates are normalised to null when absent so the value fits
 * the engine's RawLocation; every other field the OS gave (mocked, extras…) is kept as is.
 */
export interface RecordedLocation {
  timestamp: number;
  coords: {
    latitude: number;
    longitude: number;
    altitude: number | null;
    accuracy: number | null;
    altitudeAccuracy?: number | null;
    speed: number | null;
    heading: number | null;
    [key: string]: unknown;
  };
  mocked?: boolean;
  [key: string]: unknown;
}

export interface RecordedLocationLine {
  /** When the app received the fix (batches can arrive long after the fix time). */
  receivedAt: number;
  location: RecordedLocation;
}

export interface RecordedPressure {
  t: number;
  hPa: number;
}

export interface RawRecording {
  header: RawRecordingHeader;
  locations: RecordedLocationLine[];
  pressures: RecordedPressure[];
  /** Receipt times of the process restarts that appended to the file. */
  resumes: number[];
  /** The writer stopped at its size cap. */
  capped: boolean;
  /** The last line was cut short (crash, kill) and was dropped. */
  truncated: boolean;
  /** Well-formed lines that were not understood (unknown kind, invalid values). */
  skipped: number;
  /** Lines after the header that were not JSON at all (an append cut short), dropped. */
  corrupt: number;
}

export class RawRecordingError extends Error {
  readonly line: number | null;
  constructor(message: string, line: number | null = null) {
    super(line === null ? message : `${message} (line ${line})`);
    this.name = 'RawRecordingError';
    this.line = line;
  }
}

// --- Writing -------------------------------------------------------------------------------

export function rawHeaderLine(header: Omit<RawRecordingHeader, 'format'>): string {
  return `${JSON.stringify({ k: 'header', format: RAW_RECORDING_FORMAT, ...header })}\n`;
}

/** The location is serialised as given: every field the OS reported reaches the file. */
export function rawLocationLine(location: object, receivedAt: number): string {
  return `${JSON.stringify({ k: 'loc', rx: receivedAt, loc: location })}\n`;
}

export function rawPressureLine(hPa: number, at: number): string {
  return `${JSON.stringify({ k: 'p', t: at, hPa })}\n`;
}

export function rawMarkerLine(kind: 'resume' | 'cap', at: number): string {
  return `${JSON.stringify({ k: kind, rx: at })}\n`;
}

// --- Reading -------------------------------------------------------------------------------

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numOrNull = (v: unknown): number | null => (isNum(v) ? v : null);
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);

function toHeader(v: Json): RawRecordingHeader {
  if (v.k !== 'header') throw new RawRecordingError('Not a Planar raw recording: no header', 1);
  if (!isNum(v.format)) throw new RawRecordingError('Header without a format version', 1);
  if (v.format > RAW_RECORDING_FORMAT) throw new RawRecordingError(`Unsupported format version ${v.format}`, 1);
  if (typeof v.trackId !== 'string' || !isNum(v.createdAt)) throw new RawRecordingError('Incomplete header', 1);
  return {
    format: v.format,
    trackId: v.trackId,
    createdAt: v.createdAt,
    appVersion: strOrNull(v.appVersion),
    platform: strOrNull(v.platform),
    osVersion: strOrNull(v.osVersion),
    device: strOrNull(v.device),
  };
}

function toLocation(v: Json): RecordedLocationLine | null {
  const loc = v.loc;
  if (!isNum(v.rx) || !isObject(loc) || !isNum(loc.timestamp) || !isObject(loc.coords)) return null;
  const c = loc.coords;
  if (!isNum(c.latitude) || !isNum(c.longitude) || Math.abs(c.latitude) > 90 || Math.abs(c.longitude) > 180) return null;
  const coords: RecordedLocation['coords'] = {
    ...c,
    latitude: c.latitude,
    longitude: c.longitude,
    altitude: numOrNull(c.altitude),
    accuracy: numOrNull(c.accuracy),
    speed: numOrNull(c.speed),
    heading: numOrNull(c.heading),
  };
  if ('altitudeAccuracy' in c) coords.altitudeAccuracy = numOrNull(c.altitudeAccuracy);
  return { receivedAt: v.rx, location: { ...loc, timestamp: loc.timestamp, coords } };
}

/**
 * Parse a recording. Throws RawRecordingError when the file is not a recording this version
 * understands (bad or missing header). A cut-short last line is dropped silently (flagged
 * `truncated`); other non-JSON lines are dropped and counted (`corrupt`) rather than failing,
 * since one interrupted append must not make a whole flight unreplayable; lines of unknown
 * kinds are skipped so newer writers stay readable.
 * Locations and pressures are returned in file order.
 */
export function parseRawRecording(text: string): RawRecording {
  const lines = text.split('\n');
  // Index of the last non-blank line: the only one allowed to be cut short.
  let lastIndex = lines.length - 1;
  while (lastIndex >= 0 && !lines[lastIndex]!.trim()) lastIndex--;
  if (lastIndex < 0) throw new RawRecordingError('Empty recording');

  let header: RawRecordingHeader | null = null;
  const result: Omit<RawRecording, 'header'> = {
    locations: [],
    pressures: [],
    resumes: [],
    capped: false,
    truncated: false,
    skipped: 0,
    corrupt: 0,
  };

  for (let i = 0; i <= lastIndex; i++) {
    const raw = lines[i]!.trim();
    if (!raw) continue;
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      // Without a header this is not a recording at all.
      if (!header) throw new RawRecordingError('Malformed line', i + 1);
      // A line without its "\n" is the one a crash interrupted.
      if (i === lastIndex) {
        result.truncated = true;
        break;
      }
      result.corrupt++;
      continue;
    }
    if (!isObject(value)) {
      if (!header) throw new RawRecordingError('Not a Planar raw recording: no header', i + 1);
      result.skipped++;
      continue;
    }
    if (!header) {
      header = toHeader(value);
      continue;
    }
    switch (value.k) {
      case 'loc': {
        const loc = toLocation(value);
        if (loc) result.locations.push(loc);
        else result.skipped++;
        break;
      }
      case 'p':
        if (isNum(value.t) && isNum(value.hPa) && value.hPa > 0) result.pressures.push({ t: value.t, hPa: value.hPa });
        else result.skipped++;
        break;
      case 'resume':
        if (isNum(value.rx)) result.resumes.push(value.rx);
        else result.skipped++;
        break;
      case 'cap':
        result.capped = true;
        break;
      default:
        result.skipped++;
    }
  }
  if (!header) throw new RawRecordingError('Not a Planar raw recording: no header', 1);
  return { header, ...result };
}
