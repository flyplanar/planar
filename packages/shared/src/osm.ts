/**
 * Airport plans from OpenStreetMap (J1b): runways, taxiways, aprons, terminals, gates and stands
 * around one airport, fetched with one Overpass query when a flight is prepared, and converted
 * to GeoJSON for MapLibre. Data © OpenStreetMap contributors, ODbL.
 */

export const AEROWAY_KINDS = [
  'runway',
  'taxiway',
  'taxilane',
  'apron',
  'terminal',
  'hangar',
  'gate',
  'parking_position',
  'holding_position',
] as const;
export type AerowayKind = (typeof AEROWAY_KINDS)[number];

const POLYGON_KINDS = new Set<string>(['apron', 'terminal', 'hangar']);

export const DEFAULT_OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

/** Overpass QL for every aeroway feature within `radiusM` of the airport reference point. */
export function airportPlanQuery(lat: number, lon: number, radiusM = 5_000): string {
  const kinds = AEROWAY_KINDS.join('|');
  const r = Math.round(radiusM);
  return `[out:json][timeout:90];nwr["aeroway"~"^(${kinds})$"](around:${r},${lat.toFixed(6)},${lon.toFixed(6)});out geom;`;
}

interface OverpassPoint {
  lat: number;
  lon: number;
}

interface OverpassMember {
  type: 'node' | 'way' | 'relation';
  role: string;
  geometry?: OverpassPoint[];
}

export interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: OverpassPoint[];
  members?: OverpassMember[];
}

export interface AirportPlanProperties {
  aeroway: AerowayKind;
  ref: string | null;
  name: string | null;
  /** Width in metres for runways/taxiways, when mapped. */
  width: number | null;
}

/** Minimal GeoJSON (RFC 7946) types, structurally compatible with @types/geojson. */
type Position = [number, number];
export type PlanGeometry =
  | { type: 'Point'; coordinates: Position }
  | { type: 'LineString'; coordinates: Position[] }
  | { type: 'Polygon'; coordinates: Position[][] }
  | { type: 'MultiPolygon'; coordinates: Position[][][] };

export interface AirportPlanFeature {
  type: 'Feature';
  id: string;
  properties: AirportPlanProperties;
  geometry: PlanGeometry;
}

export interface AirportPlan {
  type: 'FeatureCollection';
  features: AirportPlanFeature[];
}

type Ring = Position[];

const toCoords = (pts: readonly OverpassPoint[]): Ring => pts.map((p) => [p.lon, p.lat]);
const same = (a: [number, number], b: [number, number]) => a[0] === b[0] && a[1] === b[1];
const isClosed = (r: Ring) => r.length >= 4 && same(r[0]!, r[r.length - 1]!);

/** Join open way segments end to end into closed rings (multipolygon outers). */
export function assembleRings(segments: readonly Ring[]): Ring[] {
  const rings: Ring[] = [];
  const open: Ring[] = [];
  for (const s of segments) (isClosed(s) ? rings : open).push([...s]);
  while (open.length) {
    let current = open.shift()!;
    let grew = true;
    while (!isClosed(current) && grew) {
      grew = false;
      for (let i = 0; i < open.length; i++) {
        const s = open[i]!;
        const end = current[current.length - 1]!;
        const start = current[0]!;
        if (same(end, s[0]!)) current = current.concat(s.slice(1));
        else if (same(end, s[s.length - 1]!)) current = current.concat([...s].reverse().slice(1));
        else if (same(start, s[s.length - 1]!)) current = s.concat(current.slice(1));
        else if (same(start, s[0]!)) current = [...s].reverse().concat(current.slice(1));
        else continue;
        open.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (isClosed(current)) rings.push(current);
  }
  return rings;
}

function parseWidth(v: string | undefined): number | null {
  if (!v) return null;
  const n = Number.parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Convert an Overpass `out geom` response to the GeoJSON drawn by the app. */
export function overpassToAirportPlan(elements: readonly OverpassElement[]): AirportPlan {
  const features: AirportPlan['features'] = [];
  for (const el of elements) {
    const kind = el.tags?.aeroway;
    if (!kind || !(AEROWAY_KINDS as readonly string[]).includes(kind)) continue;
    const properties: AirportPlanProperties = {
      aeroway: kind as AerowayKind,
      ref: el.tags?.ref ?? null,
      name: el.tags?.name ?? null,
      width: parseWidth(el.tags?.width),
    };
    let geometry: PlanGeometry | null = null;
    if (el.type === 'node' && el.lat !== undefined && el.lon !== undefined) {
      geometry = { type: 'Point', coordinates: [el.lon, el.lat] };
    } else if (el.type === 'way' && el.geometry && el.geometry.length >= 2) {
      const coords = toCoords(el.geometry);
      geometry = POLYGON_KINDS.has(kind) && isClosed(coords) ? { type: 'Polygon', coordinates: [coords] } : { type: 'LineString', coordinates: coords };
    } else if (el.type === 'relation' && el.members) {
      const outers = el.members.filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry && m.geometry.length >= 2);
      const rings = assembleRings(outers.map((m) => toCoords(m.geometry!)));
      if (rings.length) geometry = { type: 'MultiPolygon', coordinates: rings.map((r) => [r]) };
    }
    if (geometry) features.push({ type: 'Feature', id: `${el.type}/${el.id}`, properties, geometry });
  }
  return { type: 'FeatureCollection', features };
}
