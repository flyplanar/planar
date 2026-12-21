declare module 'shpjs' {
  export interface FeatureCollection {
    type: 'FeatureCollection';
    features: Array<{
      geometry: { type: string; coordinates: unknown } | null;
      properties: Record<string, unknown> | null;
    }>;
  }

  export function parseZip(buffer: Uint8Array): Promise<FeatureCollection | FeatureCollection[]>;
}
