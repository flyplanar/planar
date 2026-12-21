import { trackToCsv, trackToGpx, trackToKml, type TrackPoint } from '@planar/shared';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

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

/** Write the track to a temporary file and open the system share sheet. */
export async function shareTrack(points: readonly TrackPoint[], name: string, format: ExportFormat): Promise<void> {
  const safe = name.replace(/[^\p{L}\p{N}-]+/gu, '_').replace(/^_+|_+$/g, '') || 'planar-track';
  const file = new File(Paths.cache, `${safe}.${format}`);
  if (file.exists) file.delete();
  const content = format === 'gpx' ? trackToGpx(points, { name }) : format === 'kml' ? trackToKml(points, { name }) : trackToCsv(points);
  await file.write(content);
  await Sharing.shareAsync(file.uri, { mimeType: MIME[format], UTI: UTI[format], dialogTitle: name });
}
