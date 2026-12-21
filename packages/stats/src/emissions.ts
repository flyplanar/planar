/**
 * Estimated passenger flight CO₂e emissions using UK DESNZ 2026 conversion factors
 * (Open Government Licence v3.0). Factors are kg CO₂e per passenger-km and already
 * include the standard 8% uplift for indirect routing and circling when applied to
 * great-circle distances — do not add a second uplift.
 */
import type { DocumentedConstant } from './constants.ts';

export const DESNZ_2026_URL = 'https://www.gov.uk/government/collections/government-conversion-factors-for-company-reporting';
export const DESNZ_2026_SOURCE = 'UK DESNZ GHG Conversion Factors 2026 (OGL v3.0)';
export const DESNZ_LONG_HAUL_THRESHOLD_KM = 3_700;
export const DESNZ_UPLIFT_PCT = 8;

export type FlightEmissionCategory = 'domestic' | 'short-haul' | 'long-haul' | 'international';
export type DistanceBasis = 'great-circle' | 'recorded-track';

export interface EmissionFactor {
  /** Direct CO₂, CH₄ and N₂O per passenger-km (without radiative forcing). */
  withoutRf: DocumentedConstant;
  /** Including high-altitude radiative forcing (≈1.7× on CO₂ only). */
  withRf: DocumentedConstant;
}

/**
 * Average-passenger factors (kg CO₂e / passenger-km) from the 2026 Business travel – air
 * dataset published by the UK Department for Energy Security and Net Zero.
 */
export const DESNZ_2026_FACTORS: Readonly<Record<FlightEmissionCategory, EmissionFactor>> = {
  domestic: {
    withoutRf: { value: 0.13552, unit: 'kg CO2e/pkm', source: `${DESNZ_2026_SOURCE}, domestic average passenger, without RF` },
    withRf: { value: 0.22928, unit: 'kg CO2e/pkm', source: `${DESNZ_2026_SOURCE}, domestic average passenger, with RF` },
  },
  'short-haul': {
    withoutRf: { value: 0.07559, unit: 'kg CO2e/pkm', source: `${DESNZ_2026_SOURCE}, short-haul average passenger, without RF` },
    withRf: { value: 0.12786, unit: 'kg CO2e/pkm', source: `${DESNZ_2026_SOURCE}, short-haul average passenger, with RF` },
  },
  'long-haul': {
    withoutRf: { value: 0.09043, unit: 'kg CO2e/pkm', source: `${DESNZ_2026_SOURCE}, long-haul average passenger, without RF` },
    withRf: { value: 0.15282, unit: 'kg CO2e/pkm', source: `${DESNZ_2026_SOURCE}, long-haul average passenger, with RF` },
  },
  international: {
    withoutRf: { value: 0.08420, unit: 'kg CO2e/pkm', source: `${DESNZ_2026_SOURCE}, international (non-UK) average passenger, without RF` },
    withRf: { value: 0.14253, unit: 'kg CO2e/pkm', source: `${DESNZ_2026_SOURCE}, international (non-UK) average passenger, with RF` },
  },
};

export interface FlightEmissionsInput {
  distanceM: number;
  distanceBasis?: DistanceBasis;
  departureCountry?: string | null;
  arrivalCountry?: string | null;
}

export interface FlightEmissions {
  category: FlightEmissionCategory;
  distanceBasis: DistanceBasis;
  distanceKm: number;
  /** Primary estimate without radiative forcing (kg CO₂e). */
  co2eKg: number;
  /** Secondary estimate including high-altitude radiative forcing (kg CO₂e). */
  co2eWithRfKg: number;
  factorWithoutRf: number;
  factorWithRf: number;
  /** Effective ratio withRf / withoutRf (slightly below 1.7 because RF applies to CO₂ only). */
  rfRatio: number;
  includesUpliftPct: number;
  source: string;
}

function normalizeCountry(code: string | null | undefined): string | null {
  const cleaned = code?.trim().toUpperCase();
  return cleaned ? cleaned : null;
}

/**
 * Selects the matching DESNZ 2026 category. Flights outside the UK (or without country codes)
 * use the official "International, to/from non-UK" average-passenger factor.
 */
export function emissionCategory(
  distanceKm: number,
  departureCountry?: string | null,
  arrivalCountry?: string | null,
): FlightEmissionCategory {
  const dep = normalizeCountry(departureCountry);
  const arr = normalizeCountry(arrivalCountry);
  const involvesUk = dep === 'GB' || arr === 'GB';
  if (!involvesUk) return 'international';
  if (distanceKm >= DESNZ_LONG_HAUL_THRESHOLD_KM) return 'long-haul';
  if (dep === 'GB' && arr === 'GB') return 'domestic';
  return 'short-haul';
}

export function estimateFlightEmissions(input: FlightEmissionsInput): FlightEmissions {
  const safeDistanceM = Number.isFinite(input.distanceM) && input.distanceM > 0 ? input.distanceM : 0;
  const distanceKm = safeDistanceM / 1000;
  const distanceBasis: DistanceBasis = input.distanceBasis ?? 'great-circle';
  const category = emissionCategory(distanceKm, input.departureCountry, input.arrivalCountry);
  const factor = DESNZ_2026_FACTORS[category];
  const factorWithoutRf = factor.withoutRf.value;
  const factorWithRf = factor.withRf.value;
  return {
    category,
    distanceBasis,
    distanceKm,
    co2eKg: distanceKm * factorWithoutRf,
    co2eWithRfKg: distanceKm * factorWithRf,
    factorWithoutRf,
    factorWithRf,
    rfRatio: factorWithRf / factorWithoutRf,
    includesUpliftPct: DESNZ_UPLIFT_PCT,
    source: DESNZ_2026_SOURCE,
  };
}

export interface EmissionsTotals {
  distanceKm: number;
  co2eKg: number;
  co2eWithRfKg: number;
}

export function totalEmissions(items: readonly FlightEmissions[]): EmissionsTotals {
  return items.reduce<EmissionsTotals>(
    (acc, item) => ({
      distanceKm: acc.distanceKm + item.distanceKm,
      co2eKg: acc.co2eKg + item.co2eKg,
      co2eWithRfKg: acc.co2eWithRfKg + item.co2eWithRfKg,
    }),
    { distanceKm: 0, co2eKg: 0, co2eWithRfKg: 0 },
  );
}
