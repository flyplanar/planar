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

