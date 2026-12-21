/**
 * Track exports (J5): GPX 1.1, KML gx:Track, and CSV, from stored TrackPoints. Pure string
 * builders; the app writes them to a file and opens the share sheet.
 */
import type { TrackPoint } from './model.ts';

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const iso = (t: number) => new Date(t).toISOString();
const n = (v: number, digits: number) => (Number.isFinite(v) ? v.toFixed(digits) : '');

export interface ExportMeta {
  name: string;
  description?: string;
  creator?: string;
}

export function trackToGpx(points: readonly TrackPoint[], meta: ExportMeta): string {
  const pts = points
    .map((p) => {
      const ele = p.altGnssM !== null ? `<ele>${n(p.altGnssM, 1)}</ele>` : '';
      const speed = p.groundSpeedMps !== null ? `<speed>${n(p.groundSpeedMps, 2)}</speed>` : '';
      const course = p.trackDeg !== null ? `<course>${n(p.trackDeg, 1)}</course>` : '';
      const ext = speed || course ? `<extensions><gpxtpx:TrackPointExtension>${speed}${course}</gpxtpx:TrackPointExtension></extensions>` : '';
      return `      <trkpt lat="${n(p.lat, 7)}" lon="${n(p.lon, 7)}">${ele}<time>${iso(p.t)}</time>${ext}</trkpt>`;
    })
    .join('\n');
  const desc = meta.description ? `\n    <desc>${xml(meta.description)}</desc>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="${xml(meta.creator ?? 'Planar')}" xmlns="http://www.topografix.com/GPX/1/1"
  xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v2">
  <metadata><name>${xml(meta.name)}</name>${points[0] ? `<time>${iso(points[0].t)}</time>` : ''}</metadata>
  <trk>
    <name>${xml(meta.name)}</name>${desc}
    <trkseg>
${pts}
    </trkseg>
  </trk>
</gpx>
`;
}

/** KML track understood by Google Earth and other applications that support the gx:Track extension. */
export function trackToKml(points: readonly TrackPoint[], meta: ExportMeta): string {
  const pts = points
    .map((p) => {
      const altitude = p.altGnssM === null ? '' : ` ${n(p.altGnssM, 1)}`;
      return `      <when>${iso(p.t)}</when>\n      <gx:coord>${n(p.lon, 7)} ${n(p.lat, 7)}${altitude}</gx:coord>`;
    })
    .join('\n');
  const desc = meta.description ? `\n      <description>${xml(meta.description)}</description>` : '';
  // Without an altitude mode viewers default to clampToGround and lay the flight on the terrain.
  // GNSS altitudes are above the ellipsoid/MSL, hence absolute. The schema wants it before the
  // <when>/<gx:coord> children.
  const altitudeMode = points.some((p) => p.altGnssM !== null) ? '\n      <altitudeMode>absolute</altitudeMode>' : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2">
  <Document>
    <name>${xml(meta.name)}</name>${desc}
    <Placemark>
      <name>${xml(meta.name)}</name>
      <gx:Track>${altitudeMode}
${pts}
      </gx:Track>
    </Placemark>
  </Document>
</kml>
`;
}

export const CSV_COLUMNS = [
  'time',
  'lat',
  'lon',
  'alt_gnss_m',
  'ground_speed_mps',
  'track_deg',
  'vertical_speed_mps',
  'pressure_hpa',
  'h_accuracy_m',
  'source',
  'phase',
] as const;

export function trackToCsv(points: readonly TrackPoint[]): string {
  const cell = (v: number | null, digits: number) => (v === null ? '' : n(v, digits));
  const rows = points.map((p) =>
    [
      iso(p.t),
      n(p.lat, 7),
      n(p.lon, 7),
      cell(p.altGnssM, 1),
      cell(p.groundSpeedMps, 2),
      cell(p.trackDeg, 1),
      cell(p.verticalSpeedMps, 2),
      cell(p.pressureHpa, 2),
      cell(p.horizontalAccuracyM, 1),
      p.source,
      p.phase,
    ].join(','),
  );
  return `${CSV_COLUMNS.join(',')}\n${rows.join('\n')}${rows.length ? '\n' : ''}`;
}
