import { trackToCsv, trackToGpx, trackToKml, type TrackPoint } from '@planar/shared';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { getAppDb } from '@/db/app-db';
import { useSettings } from '@/settings/store';
import { settingsForDataExport, writeDataExport } from './data-export';

export type ExportFormat = 'gpx' | 'kml' | 'csv';

const MIME: Record<ExportFormat, string> = {
  gpx: 'application/gpx+xml',
  kml: 'application/vnd.google-earth.kml+xml',
  csv: 'text/csv',
};
const UTI: Record<ExportFormat, string> = {
  gpx: 'com.topografix.gpx',
  kml: 'com.google.earth.kml',
  csv: 'public.comma-separated-values-text',
};

/** Remove the cache files used by the app's share exports, including files left by older versions. */
export async function deleteCachedShareExports(): Promise<void> {
  const directory = new Directory(Paths.cache);
  if (!directory.exists) return;
  const failures: string[] = [];
  for (const entry of directory.list()) {
    if (!(entry instanceof File) || !/\.(?:gpx|kml|csv|txt|png)$/i.test(entry.name) && entry.name !== 'planar-data-export.json') continue;
    try {
      entry.delete();
    } catch (error) {
      failures.push(`${entry.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures.length) throw new Error(failures.join('; '));
}

interface ExportTrackRow {
  id: string;
  flight_id: string | null;
  started_at: number;
  ended_at: number | null;
  summary: string | null;
  simulated: number;
}

interface ExportPointRow {
  t: number;
  lat: number;
  lon: number;
  alt_gnss_m: number | null;
  ground_speed_mps: number | null;
  track_deg: number | null;
  vertical_speed_mps: number | null;
  pressure_hpa: number | null;
  h_accuracy_m: number | null;
  source: TrackPoint['source'];
  phase: TrackPoint['phase'];
}

/** Stream flights and tracks with every point to a temporary JSON file, then share and remove it. */
export async function shareAllData(dialogTitle = 'Planar — data export'): Promise<void> {
  const file = new File(Paths.cache, 'planar-data-export.json');
  if (file.exists) file.delete();
  let pending = '';
  const flush = async () => {
    if (!pending) return;
    await file.write(pending, { append: true });
    pending = '';
  };

  try {
    const db = await getAppDb();
    file.create({ intermediates: true, overwrite: true });
    await writeDataExport(
      {
        exportedAt: new Date().toISOString(),
        flights: (async function* () {
          for await (const flight of db.getEachAsync<Record<string, unknown>>('SELECT * FROM flights ORDER BY departure_date, created_at')) {
            yield flight;
          }
        })(),
        tracks: (async function* () {
          for await (const track of db.getEachAsync<ExportTrackRow>(
            'SELECT id, flight_id, started_at, ended_at, summary, simulated FROM tracks ORDER BY started_at, id',
          )) {
            const points = (async function* () {
              for await (const point of db.getEachAsync<ExportPointRow>(
                `SELECT t, lat, lon, alt_gnss_m, ground_speed_mps, track_deg, vertical_speed_mps,
                        pressure_hpa, h_accuracy_m, source, phase
                   FROM track_points WHERE track_id = ? ORDER BY t`,
                track.id,
              )) {
                yield {
                  t: point.t,
                  lat: point.lat,
                  lon: point.lon,
                  altGnssM: point.alt_gnss_m,
                  groundSpeedMps: point.ground_speed_mps,
                  trackDeg: point.track_deg,
                  verticalSpeedMps: point.vertical_speed_mps,
                  pressureHpa: point.pressure_hpa,
                  horizontalAccuracyM: point.h_accuracy_m,
                  source: point.source,
                  phase: point.phase,
                };
              }
            })();
            yield { track: { ...track }, points };
          }
        })(),
        settings: settingsForDataExport(useSettings.getState() as unknown as Record<string, unknown>),
      },
      async (chunk) => {
        pending += chunk;
        if (pending.length >= 32_768) await flush();
      },
    );
    await flush();
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      UTI: 'public.json',
      dialogTitle,
    });
  } finally {
    if (file.exists) file.delete();
  }
}

/** Write the track to a temporary file and open the system share sheet. */
export async function shareTrack(points: readonly TrackPoint[], name: string, format: ExportFormat): Promise<void> {
  const safe = name.replace(/[^\p{L}\p{N}-]+/gu, '_').replace(/^_+|_+$/g, '') || 'planar-track';
  const file = new File(Paths.cache, `${safe}.${format}`);
  if (file.exists) file.delete();
  try {
    const content = format === 'gpx' ? trackToGpx(points, { name }) : format === 'kml' ? trackToKml(points, { name }) : trackToCsv(points);
    await file.write(content);
    await Sharing.shareAsync(file.uri, { mimeType: MIME[format], UTI: UTI[format], dialogTitle: name });
  } finally {
    if (file.exists) file.delete();
  }
}

/** Write a short text report to a temporary file and open the system share sheet. */
export async function shareTextReport(content: string, name: string): Promise<void> {
  const safe = name.replace(/[^\p{L}\p{N}-]+/gu, '_').replace(/^_+|_+$/g, '') || 'planar-report';
  const file = new File(Paths.cache, `${safe}.txt`);
  if (file.exists) file.delete();
  try {
    await file.write(content);
    await Sharing.shareAsync(file.uri, { mimeType: 'text/plain', UTI: 'public.plain-text', dialogTitle: name });
  } finally {
    if (file.exists) file.delete();
  }
}

/** Save a PNG payload produced by Skia and open the system share sheet. */
export async function sharePngReport(base64: string, name: string): Promise<void> {
  const safe = name.replace(/[^\p{L}\p{N}-]+/gu, '_').replace(/^_+|_+$/g, '') || 'planar-recap';
  const file = new File(Paths.cache, `${safe}.png`);
  if (file.exists) file.delete();
  try {
    await file.write(base64, { encoding: 'base64' });
    await Sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: name });
  } finally {
    if (file.exists) file.delete();
  }
}
