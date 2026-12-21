/**
 * Raw sensor recorder (J1e): with the "recordRaw" setting on, every location the OS hands to a
 * real (GNSS) track and every barometer sample are appended, untouched, to a JSON Lines file
 * per track (document directory, raw/<trackId>.jsonl; format in @planar/shared raw-recording).
 * Real flights recorded this way are what the flight engine gets tuned and replayed against.
 *
 * Called from the tracking pipeline, possibly in a headless background launch, so nothing here
 * may throw or slow a batch down: lines are buffered and appended in chunks, and any failure
 * only costs recorded data, never a tracked point.
 */
import { rawHeaderLine, rawLocationLine, rawMarkerLine, rawPressureLine } from '@planar/shared';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { useSettings } from '@/settings/store';
import { useTracking } from './store';

/** Past this size a recording stops (about 50 flight hours at 1 Hz, far beyond any flight). */
export const RAW_MAX_BYTES = 50 * 2 ** 20;
/** Append once this much is buffered… */
const FLUSH_BYTES = 64 * 1024;
/** …or at the latest this long after the previous append, to bound what a kill can lose. */
const FLUSH_INTERVAL_MS = 30_000;
/** Consecutive failed appends after which the recording of a track is given up. */
const MAX_FAILURES = 3;

const RAW_DIR = 'raw';

export function rawFileFor(trackId: string): File {
  return new File(Paths.document, RAW_DIR, `${trackId}.jsonl`);
}

interface Session {
  trackId: string;
  file: File;
  lines: string[];
  /** Characters buffered; recordings are ASCII but for the header, so this tracks bytes. */
  pending: number;
  /** Bytes already on disk or on their way there. */
  size: number;
  /** No more lines: size cap reached, or the file keeps refusing writes. */
  stopped: boolean;
  failures: number;
}

let session: Session | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let lastFlush = 0;
/** Appends run one after the other so chunks never interleave. */
let writing: Promise<void> = Promise.resolve();

/** UTF-8 byte count for exact size caps, including any non-ASCII fields in OS readings. */
function utf8Size(value: string): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x80) bytes++;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length && value.charCodeAt(i + 1) >= 0xdc00 && value.charCodeAt(i + 1) <= 0xdfff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

function deviceDescription(): string | null {
  const name = [Device.manufacturer, Device.modelName].filter(Boolean).join(' ');
  // The model id (iOS "iPhone16,1") pins the exact GNSS chip better than the marketing name.
  const full = Device.modelId ? `${name} (${Device.modelId})` : name;
  return full || null;
}

function openSession(trackId: string): Session {
  const file = rawFileFor(trackId);
  const s: Session = { trackId, file, lines: [], pending: 0, size: 0, stopped: false, failures: 0 };
  new Directory(Paths.document, RAW_DIR).create({ intermediates: true, idempotent: true });
  const now = Date.now();
  if (file.exists && file.size > 0) {
    // Another process (a headless relaunch, or the app before it was killed) started this file.
    s.size = file.size;
    if (!endsWithNewline(file)) {
      // Do not append after a cut-short JSON line: that would turn the recoverable final line
      // into a corrupt line in the middle of the file.
      s.stopped = true;
      return s;
    }
    s.stopped = s.size >= RAW_MAX_BYTES;
    if (!s.stopped) push(s, rawMarkerLine('resume', now));
  } else {
    if (!file.exists) file.create();
    push(
      s,
      rawHeaderLine({
        trackId,
        createdAt: now,
        appVersion: Constants.expoConfig?.version ?? null,
        platform: Platform.OS,
        osVersion: Device.osVersion ?? String(Platform.Version),
        device: deviceDescription(),
      }),
    );
  }
  return s;
}

/** A crash can interrupt the last write. Keep that recoverable final line at the file end. */
function endsWithNewline(file: File): boolean {
  const handle = file.open(FileMode.ReadOnly);
  try {
    handle.offset = file.size - 1;
    return handle.readBytesSync(1)[0] === 0x0a;
  } finally {
    handle.close();
  }
}

/** The session of `trackId`, switching (and flushing the previous one) if needed. */
function sessionFor(trackId: string): Session | null {
  if (session?.trackId !== trackId) {
    if (session) void flushSession(session);
    session = openSession(trackId);
  }
  return session.stopped ? null : session;
}

function push(s: Session, line: string): void {
  if (s.stopped) return;
  const bytes = utf8Size(line);
  // Keep room for the cap marker so the file says why it ends.
  if (s.size + s.pending + bytes > RAW_MAX_BYTES - 64) {
    const marker = rawMarkerLine('cap', Date.now());
    s.lines.push(marker);
    s.pending += utf8Size(marker);
    s.stopped = true;
    void flushSession(s);
    return;
  }
  s.lines.push(line);
  s.pending += bytes;
}

function flushSession(s: Session): Promise<void> {
  if (flushTimer && s === session) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (!s.lines.length) return writing;
  const chunk = s.lines.join('');
  const chunkSize = s.pending;
  s.lines = [];
  s.pending = 0;
  s.size += chunkSize;
  lastFlush = Date.now();
  writing = writing.then(async () => {
    try {
      await s.file.write(chunk, { append: true });
      s.failures = 0;
    } catch {
      // Full disk, file deleted under us…: lose this chunk, and give up if it keeps happening.
      if (++s.failures >= MAX_FAILURES) s.stopped = true;
    }
  });
  return writing;
}

function afterPush(s: Session): void {
  if (s.pending >= FLUSH_BYTES || Date.now() - lastFlush >= FLUSH_INTERVAL_MS) {
    void flushSession(s);
  } else {
    // A timer as well as the check above: pressure samples alone must reach the disk too.
    flushTimer ??= setTimeout(() => {
      flushTimer = null;
      if (session) void flushSession(session);
    }, FLUSH_INTERVAL_MS);
  }
}

const enabled = () => useSettings.getState().recordRaw;

/**
 * Append a batch of OS locations of a real track, as received. Call it only for GNSS batches,
 * never simulated ones. Never throws.
 */
export function recordLocations(trackId: string, locations: readonly object[]): void {
  if (!enabled() || !locations.length || useTracking.getState().mode === 'simulation') return;
  try {
    const s = sessionFor(trackId);
    if (!s) return;
    const receivedAt = Date.now();
    for (const location of locations) push(s, rawLocationLine(location, receivedAt));
    afterPush(s);
  } catch {
    // Recording is best effort: the tracked flight matters more than its raw copy.
  }
}

/** Append a barometer sample if a real track is recording. Never throws. */
export function recordPressure(hPa: number, at: number): void {
  if (!enabled()) return;
  const { status, mode, trackId } = useTracking.getState();
  if (status !== 'tracking' || mode !== 'gnss' || !trackId) return;
  try {
    const s = sessionFor(trackId);
    if (!s) return;
    push(s, rawPressureLine(hPa, at));
    afterPush(s);
  } catch {
    // Best effort, as above.
  }
}

/** Write everything buffered (when a recording stops). Never rejects. */
export async function flushRecorder(): Promise<void> {
  if (session) void flushSession(session);
  await writing.catch(() => undefined);
}

/** Delete the raw recording of a track, if any. Never rejects. */
export async function deleteRaw(trackId: string): Promise<void> {
  if (session?.trackId === trackId) {
    // Drop the buffer: nothing more must reach a file being deleted.
    session.lines = [];
    session.stopped = true;
    session = null;
  }
  await writing.catch(() => undefined);
  try {
    const file = rawFileFor(trackId);
    if (file.exists) file.delete();
  } catch {
    // Nothing to clean up, or already gone.
  }
}

/** Size in bytes of the raw recording of a track, or null when there is none. */
export function rawSize(trackId: string): number | null {
  try {
    const file = rawFileFor(trackId);
    return file.exists ? file.size : null;
  } catch {
    return null;
  }
}

/** Open the share sheet on a copy of the recording named after the flight. */
export async function shareRaw(trackId: string, name: string): Promise<void> {
  await flushRecorder();
  const safe = name.replace(/[^\p{L}\p{N}-]+/gu, '_').replace(/^_+|_+$/g, '') || 'planar';
  const copy = new File(Paths.cache, `${safe}-raw.jsonl`);
  if (copy.exists) copy.delete();
  rawFileFor(trackId).copySync(copy);
  await Sharing.shareAsync(copy.uri, { mimeType: 'application/x-ndjson', UTI: 'public.plain-text', dialogTitle: name });
}
