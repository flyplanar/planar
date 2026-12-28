export type BackupKind = 'flight' | 'track';

/** The instance answered something this version cannot read. */
export class BackupResponseError extends Error {
  override name = 'BackupResponseError';

  constructor(part = 'response') {
    super(`backup-invalid-${part}`);
  }
}

export interface ManifestRecord {
  id: string;
  revision: string;
  deleted: boolean;
}

export interface QueuedDeletion {
  kind: BackupKind;
  record_id: string;
  queued_at: number;
}

export function deletionBatch(items: readonly QueuedDeletion[]): { flights: string[]; tracks: string[] } {
  return {
    flights: items.filter((item) => item.kind === 'flight').map(({ record_id }) => record_id),
    tracks: items.filter((item) => item.kind === 'track').map(({ record_id }) => record_id),
  };
}

export interface BackupManifest {
  flights: ManifestRecord[];
  tracks: ManifestRecord[];
  usage: { bytes: number; quotaBytes: number | null };
}

export interface FlightRecordEnvelope {
  id: string;
  revision: string;
  data: Record<string, unknown>;
}

export interface FlightPage {
  items: FlightRecordEnvelope[];
  /** Flights this version cannot read. They are left on the instance and do not stop the others. */
  skipped: number;
  next: string | null;
}

export interface TrackBackupPayload {
  id: string;
  revision: string;
  track: {
    flight_id: string | null;
    started_at: number;
    ended_at: number;
    summary: string | null;
    simulated: 0;
  };
  points: {
    t: number[];
    lat: number[];
    lon: number[];
    alt_gnss_m: (number | null)[];
    ground_speed_mps: (number | null)[];
    track_deg: (number | null)[];
    vertical_speed_mps: (number | null)[];
    pressure_hpa: (number | null)[];
    h_accuracy_m: (number | null)[];
    source: string[];
    phase: string[];
  };
  battery: { t: number; level: number; charging: 0 | 1 }[];
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string';
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const nullableText = (value: unknown): value is string | null => value === null || text(value);
const nullableFinite = (value: unknown): value is number | null => value === null || finite(value);

/** Stable JSON for revisions: objects are recursively sorted, arrays retain their order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (object(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  const encoded = JSON.stringify(value);
  if (encoded === undefined) throw new Error('Value cannot be represented as JSON');
  return encoded;
}

/** A record deleted elsewhere stays deleted until the person changes it here, which gives it another revision. */
export function needsUpload(localRevision: string, remote: ManifestRecord | undefined): boolean {
  return !remote || remote.revision !== localRevision;
}

/** What the revision of a flight covers. Add new columns here: they must not change the revision while they are empty. */
export const FLIGHT_REVISION_FIELDS = [
  'id', 'carrier', 'number', 'departure_date', 'dep_ident', 'dep_code', 'dep_name', 'dep_lat', 'dep_lon',
  'arr_ident', 'arr_code', 'arr_name', 'arr_lat', 'arr_lon', 'seat', 'source', 'created_at', 'updated_at',
  'airline_name', 'aircraft_type', 'duration_min', 'departure_at', 'external_key',
  'cancelled_at', 'registration', 'dep_scheduled_at', 'dep_actual_at', 'arr_scheduled_at', 'arr_actual_at', 'record_source',
  'dep_terminal', 'dep_gate', 'dep_desk', 'arr_terminal', 'arr_gate', 'arr_belt', 'note',
] as const;

/** Filled in without the user, from what a provider says about the flight. */
const AUTOMATIC_FIELDS = new Set<string>([
  'updated_at', 'aircraft_type', 'cancelled_at', 'registration', 'dep_scheduled_at', 'dep_actual_at', 'arr_scheduled_at', 'arr_actual_at', 'record_source',
  'dep_terminal', 'dep_gate', 'dep_desk', 'arr_terminal', 'arr_gate', 'arr_belt',
]);

/** The fields of a revision text the user fills in. */
function ownFields(fingerprint: string): string {
  const row = JSON.parse(fingerprint) as Record<string, unknown>;
  return canonicalJson(Object.fromEntries(Object.entries(row).filter(([key]) => !AUTOMATIC_FIELDS.has(key))));
}

/**
 * Whether a flight goes to the instance. `synced` is its revision text at the last synchronisation: when
 * nothing changed here since, another phone sent the version of the instance and it stays; and times filled
 * in on their own do not bring back a flight deleted elsewhere.
 */
export function needsFlightUpload(local: { revision: string; fingerprint: string }, remote: ManifestRecord | undefined, synced: string | null): boolean {
  if (!needsUpload(local.revision, remote)) return false;
  if (!remote || synced === null) return true;
  if (synced === local.fingerprint) return false;
  return !remote.deleted || ownFields(synced) !== ownFields(local.fingerprint);
}

/**
 * Text the revision of a flight is computed from. With the whole row, a column added by an update would change
 * every revision, and each phone would send back the flights deleted on the others.
 */
export function flightRevisionInput(row: Record<string, unknown>): string {
  return canonicalJson(Object.fromEntries(
    FLIGHT_REVISION_FIELDS.flatMap((key) => (row[key] === null || row[key] === undefined ? [] : [[key, row[key]]])),
  ));
}

export function shouldSendTrack(
  localRevision: string,
  remote: ManifestRecord | undefined,
  pendingDeletion: boolean,
): boolean {
  return !pendingDeletion && needsUpload(localRevision, remote);
}

export function shouldSkipForegroundSync(lastAttemptAt: number | null, now: number, intervalMs: number): boolean {
  return lastAttemptAt !== null && now - lastAttemptAt < intervalMs;
}

export function stableTrackFingerprint(track: {
  flight_id: string | null;
  ended_at: number;
  summary: string | null;
}): string {
  return canonicalJson({ flight_id: track.flight_id, ended_at: track.ended_at, summary: track.summary });
}

export interface RestoreFlightIdentity {
  id: string;
  external_key: string | null;
}

export function selectRestorableFlights<T extends RestoreFlightIdentity>(
  remote: readonly T[],
  local: readonly RestoreFlightIdentity[],
): T[] {
  const ids = new Set(local.map((flight) => flight.id));
  const externalKeys = new Set(local.flatMap((flight) => flight.external_key === null ? [] : [flight.external_key]));
  const result: T[] = [];
  for (const flight of remote) {
    if (ids.has(flight.id) || (flight.external_key !== null && externalKeys.has(flight.external_key))) continue;
    result.push(flight);
    ids.add(flight.id);
    if (flight.external_key !== null) externalKeys.add(flight.external_key);
  }
  return result;
}

/** Resolves remote flight ids to local rows when an external key already deduplicates a flight. */
export function mapRemoteFlightIds(
  remote: readonly RestoreFlightIdentity[],
  local: readonly RestoreFlightIdentity[],
): Map<string, string> {
  const ids = new Map(local.map(({ id }) => [id, id]));
  const externalKeys = new Map<string, string>();
  for (const flight of local) {
    if (flight.external_key !== null && !externalKeys.has(flight.external_key)) externalKeys.set(flight.external_key, flight.id);
  }
  const result = new Map<string, string>();
  for (const flight of remote) {
    const mapped = ids.get(flight.id) ?? (flight.external_key === null ? undefined : externalKeys.get(flight.external_key)) ?? flight.id;
    result.set(flight.id, mapped);
    ids.set(flight.id, mapped);
    if (flight.external_key !== null && !externalKeys.has(flight.external_key)) externalKeys.set(flight.external_key, mapped);
  }
  return result;
}

export function parseManifest(value: unknown): BackupManifest {
  if (!object(value) || !Array.isArray(value.flights) || !Array.isArray(value.tracks) || !object(value.usage)) {
    throw new BackupResponseError('manifest');
  }
  const records = (items: unknown[]): ManifestRecord[] => {
    const seen = new Set<string>();
    return items.map((item) => {
      if (!object(item) || !text(item.id) || !item.id.trim() || !text(item.revision) || !item.revision ||
          item.revision.length > 64 || typeof item.deleted !== 'boolean' || seen.has(item.id)) {
        throw new BackupResponseError('manifest');
      }
      seen.add(item.id);
      return { id: item.id, revision: item.revision, deleted: item.deleted };
    });
  };
  const { bytes, quotaBytes } = value.usage;
  if (!finite(bytes) || bytes < 0 || !(quotaBytes === null || (finite(quotaBytes) && quotaBytes >= 0))) throw new BackupResponseError('manifest');
  return { flights: records(value.flights), tracks: records(value.tracks), usage: { bytes, quotaBytes } };
}

const FLIGHT_TEXT_FIELDS = [
  'id', 'departure_date', 'dep_ident', 'dep_code', 'dep_name', 'arr_ident', 'arr_code', 'arr_name', 'source',
] as const;
const FLIGHT_NULLABLE_TEXT_FIELDS = ['carrier', 'number', 'seat'] as const;
const FLIGHT_NUMBER_FIELDS = ['dep_lat', 'dep_lon', 'arr_lat', 'arr_lon'] as const;
const FLIGHT_INTEGER_FIELDS = ['created_at', 'updated_at'] as const;
const FLIGHT_OPTIONAL_TEXT_FIELDS = ['airline_name', 'aircraft_type', 'external_key', 'registration', 'record_source', 'dep_terminal', 'dep_gate', 'dep_desk', 'arr_terminal', 'arr_gate', 'arr_belt', 'note'] as const;
const FLIGHT_OPTIONAL_NUMBER_FIELDS = [
  'duration_min', 'departure_at', 'cancelled_at', 'dep_scheduled_at', 'dep_actual_at', 'arr_scheduled_at', 'arr_actual_at',
] as const;

export function isValidFlightRow(value: unknown): value is Record<string, unknown> {
  if (!object(value)) return false;
  if (!FLIGHT_TEXT_FIELDS.every((key) => text(value[key]))) return false;
  if (typeof value.id !== 'string' || !value.id.trim() || typeof value.departure_date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value.departure_date)) return false;
  if (!FLIGHT_NULLABLE_TEXT_FIELDS.every((key) => nullableText(value[key]))) return false;
  if (!FLIGHT_OPTIONAL_TEXT_FIELDS.every((key) => value[key] === undefined || nullableText(value[key]))) return false;
  if (!FLIGHT_NUMBER_FIELDS.every((key) => finite(value[key]))) return false;
  if (!FLIGHT_OPTIONAL_NUMBER_FIELDS.every((key) => value[key] === undefined || value[key] === null || integer(value[key]))) return false;
  if (!FLIGHT_INTEGER_FIELDS.every((key) => integer(value[key]))) return false;
  if (typeof value.dep_lat !== 'number' || value.dep_lat < -90 || value.dep_lat > 90 ||
      typeof value.arr_lat !== 'number' || value.arr_lat < -90 || value.arr_lat > 90 ||
      typeof value.dep_lon !== 'number' || value.dep_lon < -180 || value.dep_lon > 180 ||
      typeof value.arr_lon !== 'number' || value.arr_lon < -180 || value.arr_lon > 180) return false;
  return Object.values(value).every((item) => item === null || text(item) || finite(item) || typeof item === 'boolean');
}

export function parseFlightPage(value: unknown): FlightPage {
  if (!object(value) || !Array.isArray(value.items) || value.items.length > 200 ||
      !(value.next === null || (text(value.next) && !!value.next.trim())) || (value.items.length === 0 && value.next !== null)) {
    throw new BackupResponseError('flight-page');
  }
  const seen = new Set<string>();
  let skipped = 0;
  const items = value.items.flatMap((item): FlightRecordEnvelope[] => {
    if (!object(item) || !text(item.id) || !item.id.trim() || !text(item.revision) || !item.revision ||
        item.revision.length > 64 || seen.has(item.id)) {
      throw new BackupResponseError('flight-page');
    }
    seen.add(item.id);
    if (!isValidFlightRow(item.data) || item.data.id !== item.id) {
      skipped++;
      return [];
    }
    const data = {
      ...item.data,
      airline_name: item.data.airline_name ?? null,
      aircraft_type: item.data.aircraft_type ?? null,
      duration_min: item.data.duration_min ?? null,
      departure_at: item.data.departure_at ?? null,
      external_key: item.data.external_key ?? null,
    };
    return [{ id: item.id, revision: item.revision, data }];
  });
  return { items, skipped, next: value.next };
}

const POINT_FIELDS = [
  't', 'lat', 'lon', 'alt_gnss_m', 'ground_speed_mps', 'track_deg', 'vertical_speed_mps',
  'pressure_hpa', 'h_accuracy_m', 'source', 'phase',
] as const;
const NULLABLE_POINT_FIELDS = [
  'alt_gnss_m', 'ground_speed_mps', 'track_deg', 'vertical_speed_mps', 'pressure_hpa', 'h_accuracy_m',
] as const;
const TRACK_SOURCES = new Set(['gnss', 'estimated', 'simulated', 'imported']);
const TRACK_PHASES = new Set(['parked', 'taxi', 'takeoff', 'climb', 'cruise', 'descent', 'approach', 'landing', 'unknown']);

export function parseTrackBackup(value: unknown, expectedId: string): TrackBackupPayload {
  if (!object(value) || !expectedId.trim() || value.id !== expectedId || !text(value.revision) || !value.revision ||
      value.revision.length > 64 || !object(value.track) || !object(value.points)) {
    throw new BackupResponseError('track');
  }
  const track = value.track;
  if (!(track.flight_id === null || text(track.flight_id)) || !integer(track.started_at) || !integer(track.ended_at) ||
      track.ended_at < track.started_at || !(track.summary === null || text(track.summary)) || track.simulated !== 0) throw new BackupResponseError('track');
  if (typeof track.summary === 'string') {
    try {
      JSON.parse(track.summary);
    } catch {
      throw new BackupResponseError('track');
    }
  }
  const points = value.points;
  if (!POINT_FIELDS.every((key) => Array.isArray(points[key]))) throw new BackupResponseError('track');
  const length = (points.t as unknown[]).length;
  if (length > 250_000 || !POINT_FIELDS.every((key) => (points[key] as unknown[]).length === length)) throw new BackupResponseError('track');
  const t = points.t as unknown[];
  const lat = points.lat as unknown[];
  const lon = points.lon as unknown[];
  const source = points.source as unknown[];
  const phase = points.phase as unknown[];
  for (let index = 0; index < length; index++) {
    const latitude = lat[index];
    const longitude = lon[index];
    const sourceValue = source[index];
    const phaseValue = phase[index];
    if (!integer(t[index]) || (index > 0 && (t[index] as number) <= (t[index - 1] as number))) throw new BackupResponseError('track');
    if (!finite(latitude) || latitude < -90 || latitude > 90 || !finite(longitude) || longitude < -180 || longitude > 180) throw new BackupResponseError('track');
    if (!text(sourceValue) || !TRACK_SOURCES.has(sourceValue)) throw new BackupResponseError('track');
    if (!text(phaseValue) || !TRACK_PHASES.has(phaseValue)) throw new BackupResponseError('track');
    if (!NULLABLE_POINT_FIELDS.every((key) => nullableFinite((points[key] as unknown[])[index]))) throw new BackupResponseError('track');
  }
  if (!Array.isArray(value.battery)) throw new BackupResponseError('track');
  const seenBatteryTimes = new Set<number>();
  const battery = value.battery.map((sample) => {
    if (!object(sample) || !integer(sample.t) || !finite(sample.level) || sample.level < 0 || sample.level > 1 ||
        (sample.charging !== 0 && sample.charging !== 1) || seenBatteryTimes.has(sample.t)) throw new BackupResponseError('track');
    seenBatteryTimes.add(sample.t);
    return { t: sample.t, level: sample.level, charging: sample.charging } as const;
  });
  return {
    id: expectedId,
    revision: value.revision,
    track: { flight_id: track.flight_id, started_at: track.started_at, ended_at: track.ended_at, summary: track.summary, simulated: 0 },
    points: points as TrackBackupPayload['points'],
    battery,
  };
}

export type ApiOutcome = 'ok' | 'auth-required' | 'refused' | 'quota-exceeded' | 'rate-limited' | 'unsupported' | 'http-error';

/** `code` is the `error` field of the answer. 'refused' only concerns the record that was sent. */
export function classifyApiStatus(status: number, code: string | null = null): ApiOutcome {
  if (status >= 200 && status < 300) return 'ok';
  if (status === 401) return 'auth-required';
  if (status === 413) return code === 'quota_exceeded' ? 'quota-exceeded' : 'refused';
  if (status === 400) return 'refused';
  if (status === 429 || (status === 503 && code !== 'backup_disabled')) return 'rate-limited';
  if (status === 404 || status === 503) return 'unsupported';
  return 'http-error';
}

export function retryAfterTimestamp(header: string | null, now: number): number {
  if (!header) return now + 60_000;
  const seconds = Number(header.trim());
  if (Number.isFinite(seconds) && seconds >= 0) return now + seconds * 1000;
  const date = Date.parse(header);
  return Number.isFinite(date) ? Math.max(now, date) : now + 60_000;
}

