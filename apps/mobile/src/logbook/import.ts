/**
 * Import a GPX track into the logbook (J5): parsed in @planar/shared, annotated with phases and
 * vertical speed by the flight engine, stored as an ended track without a flight.
 */
import { annotatePhases, initialPhaseState } from '@planar/flight-engine';
import { decodeImportBytes, MAX_IMPORT_FILE_BYTES, parseCsvTrack, parseGpx, parseKml } from '@planar/shared';
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import { appendPoints, createTrack, deleteTrack, endTrack } from '@/db/tracks';

export type TrackImportResult = { kind: 'ok'; trackId: string; points: number } | { kind: 'canceled' } | { kind: 'error'; message: string };

export async function importTrack(): Promise<TrackImportResult> {
  const picked = await File.pickFileAsync({
    // Broad on purpose: Android file providers label CSV exports inconsistently
    // (text/comma-separated-values, text/plain...) and would grey them out otherwise. The format
    // is sniffed from the content below, so a loose filter costs nothing.
    mimeTypes: [
      'application/gpx+xml',
      'application/vnd.google-earth.kml+xml',
      'application/vnd.google-earth.kml',
      'text/csv',
      'text/comma-separated-values',
      'text/x-csv',
      'application/csv',
      'application/x-csv',
      'application/vnd.ms-excel',
      'text/plain',
      'application/xml',
      'text/xml',
      'application/octet-stream',
    ],
  });
  if (picked.canceled || !picked.result) return { kind: 'canceled' };
  let createdTrackId: string | null = null;
  try {
    if (picked.result.size > MAX_IMPORT_FILE_BYTES) throw new Error('file exceeds the 32 MiB import limit');
    const text = decodeImportBytes(await picked.result.bytes());
    const { points } = /<gpx\b/i.test(text) ? parseGpx(text) : /<kml\b/i.test(text) ? parseKml(text) : parseCsvTrack(text);
    const annotated = annotatePhases(initialPhaseState(), points).points;
    const id = Crypto.randomUUID();
    await createTrack(id, annotated[0]!.t, null);
    createdTrackId = id;
    // Chunks keep each SQLite transaction small on long tracks.
    for (let i = 0; i < annotated.length; i += 2000) await appendPoints(id, annotated.slice(i, i + 2000));
    await endTrack(id, annotated[annotated.length - 1]!.t);
    return { kind: 'ok', trackId: id, points: annotated.length };
  } catch (e) {
    if (createdTrackId) await deleteTrack(createdTrackId).catch(() => undefined);
    return { kind: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}
