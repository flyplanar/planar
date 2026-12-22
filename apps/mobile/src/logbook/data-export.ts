import { normalisePublicHttpsEndpoint } from '@planar/shared';

/** Versioned, streaming JSON format used by the personal-data export. */
export const DATA_EXPORT_FORMAT_VERSION = 1;

const EXPORTED_SETTING_KEYS = [
  'speedUnit',
  'altitudeUnit',
  'verticalSpeedUnit',
  'dataBaseUrl',
  'overpassUrl',
  'relayUrl',
  'autoPrepare',
  'widgetBackgroundUpdates',
  'autoInstanceBackup',
  'wifiOnly',
  'statusProvider',
  'statusGateway',
  'inflightView',
  'adaptiveSampling',
  'recordRaw',
  'showAirlineLogos',
  'showAircraftPhotos',
] as const;

export function settingsForDataExport(settings: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of EXPORTED_SETTING_KEYS) {
    const value = settings[key];
    if (value === undefined) continue;
    if (key === 'dataBaseUrl' || key === 'overpassUrl' || key === 'relayUrl') {
      if (value === null) {
        result[key] = null;
        continue;
      }
      if (typeof value !== 'string') continue;
      try {
        result[key] = normalisePublicHttpsEndpoint(value);
      } catch {
        // A malformed custom endpoint could contain credentials or tokens; never copy it to export.
      }
      continue;
    }
    result[key] = value;
  }
  return result;
}

export interface StreamedTrack {
  track: Record<string, unknown>;
  points: AsyncIterable<Record<string, unknown>>;
}

export interface DataExportStreams {
  exportedAt: string;
  flights: AsyncIterable<Record<string, unknown>>;
  tracks: AsyncIterable<StreamedTrack>;
  settings: Record<string, unknown>;
}

/** Write valid JSON a section at a time; track points are never accumulated in an array. */
export async function writeDataExport(data: DataExportStreams, write: (chunk: string) => Promise<void>): Promise<void> {
  await write(`{"formatVersion":${DATA_EXPORT_FORMAT_VERSION},"exportedAt":${JSON.stringify(data.exportedAt)},"flights":[`);
  let first = true;
  for await (const flight of data.flights) {
    await write(`${first ? '' : ','}${JSON.stringify(flight)}`);
    first = false;
  }

  await write('],"tracks":[');
  first = true;
  for await (const item of data.tracks) {
    await write(`${first ? '' : ','}${JSON.stringify(item.track).slice(0, -1)},"points":[`);
    let firstPoint = true;
    for await (const point of item.points) {
      await write(`${firstPoint ? '' : ','}${JSON.stringify(point)}`);
      firstPoint = false;
    }
    await write(']}');
    first = false;
  }

  await write(`],"settings":${JSON.stringify(data.settings)}}`);
}
