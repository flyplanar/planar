/** Shared normalization for the offline airline database builder and its tests. */

export interface AirlineRecord {
  icao: string;
  iata: string | null;
  name: string;
  color: string | null;
  slug: string | null;
  attribution: string | null;
  active: boolean;
  preferred: boolean;
  source: 'soaring-symbols' | 'wikidata';
}

export interface WikidataSparqlResponse {
  results?: {
    bindings?: Array<{
      iata?: { value?: string };
      icao?: { value?: string };
      airlineLabel?: { value?: string };
    }>;
  };
}

const ICAO_CODE = /^[A-Z0-9]{3}$/;
const IATA_CODE = /^[A-Z0-9]{2}$/;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function code(value: unknown, pattern: RegExp): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return pattern.test(normalized) ? normalized : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function hexColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const candidate = value.trim();
  return /^#[\da-f]{6}$/i.test(candidate) ? candidate.toUpperCase() : null;
}

/** Parse the data shipped by the pinned Soaring Symbols package. */
export function parseSoaringAirlines(value: unknown): AirlineRecord[] {
  if (!Array.isArray(value)) throw new Error('Soaring Symbols airlines.json must be an array');
  const airlines: AirlineRecord[] = [];
  for (const item of value) {
    if (!record(item)) continue;
    const icao = code(item.icao, ICAO_CODE);
    const name = text(item.name);
    if (!icao || !name) continue;
    const branding = record(item.branding) ? item.branding : {};
    airlines.push({
      icao,
      iata: code(item.iata, IATA_CODE),
      name,
      color: hexColor(branding.primary_color),
      slug: text(item.slug),
      attribution: text(item.attribution),
      active: item.defunct !== true,
      preferred: item.flag_carrier === true,
      source: 'soaring-symbols',
    });
  }
  return airlines;
}

/** Parse the English labels and airline codes returned by Wikidata's SPARQL JSON format. */
export function parseWikidataAirlines(value: WikidataSparqlResponse): AirlineRecord[] {
  if (!Array.isArray(value.results?.bindings)) throw new Error('Wikidata SPARQL response has no results.bindings array');
  const airlines: AirlineRecord[] = [];
  for (const binding of value.results.bindings) {
    const icao = code(binding.icao?.value, ICAO_CODE);
    const iata = code(binding.iata?.value, IATA_CODE);
    const name = text(binding.airlineLabel?.value);
    if (!icao || !iata || !name) continue;
    airlines.push({ icao, iata, name, color: null, slug: null, attribution: null, active: true, preferred: false, source: 'wikidata' });
  }
  return airlines;
}

/**
 * Merge by ICAO. Soaring Symbols owns any code it publishes, including a deliberate null IATA
 * value; Wikidata only adds ICAO codes that are absent from that source.
 */
export function mergeAirlines(soaring: readonly AirlineRecord[], wikidata: readonly AirlineRecord[]): AirlineRecord[] {
  const coveredIcao = new Set(soaring.map((airline) => airline.icao));
  const merged = [...soaring];
  const seenWikidata = new Set<string>();
  for (const airline of wikidata) {
    if (coveredIcao.has(airline.icao)) continue;
    const key = `${airline.icao}\0${airline.iata ?? ''}\0${airline.name}`;
    if (seenWikidata.has(key)) continue;
    merged.push(airline);
    seenWikidata.add(key);
  }
  return merged.sort((a, b) => a.icao.localeCompare(b.icao) || Number(b.preferred) - Number(a.preferred) || a.name.localeCompare(b.name) || a.source.localeCompare(b.source));
}

/** IATA values shared by more than one active ICAO cannot identify a single airline. */
export function ambiguousActiveIataCodes(airlines: readonly AirlineRecord[]): Set<string> {
  const icaoByIata = new Map<string, Set<string>>();
  for (const airline of airlines) {
    if (!airline.active || !airline.iata) continue;
    const codes = icaoByIata.get(airline.iata) ?? new Set<string>();
    codes.add(airline.icao);
    icaoByIata.set(airline.iata, codes);
  }
  return new Set([...icaoByIata].filter(([, icaos]) => icaos.size > 1).map(([iata]) => iata));
}

/** Subsidiary ICAO → ICAO of the brand it flies under (easyJet Europe → easyJet). */
export type AirlineBrands = Readonly<Record<string, string>>;

export function parseAirlineBrands(value: unknown): AirlineBrands {
  if (!record(value)) throw new Error('airline-brands.json must be an object of ICAO codes');
  for (const [child, brand] of Object.entries(value)) {
    if (!ICAO_CODE.test(child) || typeof brand !== 'string' || !ICAO_CODE.test(brand)) throw new Error(`airline-brands.json: invalid entry ${child}`);
    if (brand in value) throw new Error(`airline-brands.json: ${child} points to ${brand}, itself a subsidiary`);
  }
  return value as AirlineBrands;
}

/** Subsidiaries without their own artwork take the mark and colour of their brand. */
export function applyBrands(airlines: readonly AirlineRecord[], brands: AirlineBrands): AirlineRecord[] {
  const byIcao = new Map(airlines.map((airline) => [airline.icao, airline]));
  return airlines.map((airline) => {
    const code = brands[airline.icao];
    if (!code) return airline;
    const brand = byIcao.get(code);
    if (!brand) throw new Error(`airline-brands.json: unknown brand ${code}`);
    const inherits = !airline.slug;
    return {
      ...airline,
      color: airline.color ?? brand.color,
      slug: inherits ? brand.slug : airline.slug,
      attribution: inherits ? brand.attribution : airline.attribution,
    };
  });
}

// Freight-only carriers whose name does not say "cargo": Atlas Air, Cargolux, Cargolux Italia.
const FREIGHT_ICAO = new Set(['GTI', 'CLX', 'ICV']);

/**
 * The passenger airline meant by each IATA code, as ICAO. Codes are often shared with a freight or
 * regional arm (LH: Lufthansa and Lufthansa Cargo), or with a stale Wikidata entry: the curated
 * Soaring Symbols airline, or a subsidiary listed in airline-brands.json, wins. Codes that still name several airlines are left out.
 */
export function primaryIcaoByIata(airlines: readonly AirlineRecord[], brands: AirlineBrands): Map<string, string> {
  const byIata = new Map<string, AirlineRecord[]>();
  for (const airline of airlines) {
    if (!airline.active || !airline.iata) continue;
    byIata.set(airline.iata, [...(byIata.get(airline.iata) ?? []), airline]);
  }
  const primary = new Map<string, string>();
  for (const [iata, all] of byIata) {
    const only = (rows: AirlineRecord[]) => {
      const icaos = new Set(rows.map((row) => row.icao));
      return icaos.size === 1 ? rows[0]!.icao : null;
    };
    const codes = new Set(all.map((row) => row.icao));
    const passenger = all.filter(
      (row) => !FREIGHT_ICAO.has(row.icao) && !/\bcargo\b/i.test(row.name) && !codes.has(brands[row.icao] ?? ''),
    );
    const curated = passenger.filter((row) => row.source === 'soaring-symbols' || row.icao in brands);
    const icao = only(all) ?? only(curated.length ? curated : passenger);
    if (icao) primary.set(iata, icao);
  }
  return primary;
}
