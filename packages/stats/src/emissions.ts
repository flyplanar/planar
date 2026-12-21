/**
 * Estimated passenger flight CO₂e emissions using UK DESNZ 2026 conversion factors
 * ("Greenhouse gas reporting: conversion factors 2026", © Crown copyright 2026, Open Government
 * Licence v3.0). Factors are kg CO₂e per passenger-km and already include the 8% uplift that
 * DESNZ applies to great-circle distances for indirect routing, delays and circling
 * (methodology paper 2026, §8.37–8.38) — do not add a second uplift.
 */
import type { DocumentedConstant } from './constants.ts';

/** Publication page of the 2026 release (published 11 June 2026, flat file updated July 2026). */
export const DESNZ_2026_URL = 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026';
export const OGL_V3_URL = 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/';
export const DESNZ_2026_SOURCE = 'UK DESNZ GHG Conversion Factors 2026 (OGL v3.0)';
export const DESNZ_UPLIFT_PCT = 8;
/**
 * Only used when the non-UK end of a UK flight has no known country. DESNZ 2026 §8.8 calls this
 * former distance split "relatively simplistic"; the region rule below is the current definition.
 */
export const LEGACY_LONG_HAUL_THRESHOLD_KM = 3_700;

/**
 * "United Kingdom" for the domestic category: DESNZ 2026 §8.8 includes the Isle of Man and the
 * Channel Islands but excludes Gibraltar.
 */
export const DESNZ_UK_COUNTRIES: ReadonlySet<string> = new Set(['GB', 'IM', 'JE', 'GG']);

/**
 * Destinations that make a UK flight short-haul, per DESNZ 2026 §8.9 (aligned with the CAA dataset):
 * Europe, excluding Moldova and Ukraine but including Gibraltar, Greenland and Turkey, and North
 * Africa (Algeria, Egypt, Libya, Morocco, Tunisia). Everything else — the Americas, Asia including
 * Russia, the rest of Africa, Australasia, Moldova and Ukraine — is long-haul. The paper does not
 * list European countries one by one; this set is the usual geographic Europe (ISO 3166-1 alpha-2,
 * microstates and dependencies included). The South Caucasus (AM, AZ, GE) and Russia are counted in
 * Asia, so long-haul; Cyprus is counted in Europe.
 */
export const DESNZ_SHORT_HAUL_COUNTRIES: ReadonlySet<string> = new Set([
  // Europe
  'AD', 'AL', 'AT', 'AX', 'BA', 'BE', 'BG', 'BY', 'CH', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FO', 'FR', 'GI', 'GL', 'GR',
  'HR', 'HU', 'IE', 'IS', 'IT', 'LI', 'LT', 'LU', 'LV', 'MC', 'ME', 'MK', 'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'RS', 'SE', 'SI',
  'SJ', 'SK', 'SM', 'TR', 'VA', 'XK',
  // North Africa
  'DZ', 'EG', 'LY', 'MA', 'TN',
]);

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
  /** Distance the factor is applied to: the great circle, or the recorded track without the 8% uplift. */
  distanceKm: number;
  /** Distance as given (great circle or recorded track). */
  inputDistanceKm: number;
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

const isUk = (code: string | null): boolean => code !== null && DESNZ_UK_COUNTRIES.has(code);

/**
 * Selects the matching DESNZ 2026 category from the ISO 3166-1 alpha-2 countries of both ends.
 * UK flights follow the methodology's own definitions (§8.8–8.9): domestic when both ends are in
 * the UK, Isle of Man or Channel Islands; short-haul to Europe or North Africa; long-haul otherwise.
 * The distance only decides when the other end of a UK flight is unknown. Flights with no UK end
 * (or without country codes) use the "International, to/from non-UK" average-passenger factor.
 */
export function emissionCategory(
  distanceKm: number,
  departureCountry?: string | null,
  arrivalCountry?: string | null,
): FlightEmissionCategory {
  const dep = normalizeCountry(departureCountry);
  const arr = normalizeCountry(arrivalCountry);
  if (!isUk(dep) && !isUk(arr)) return 'international';
  const other = isUk(dep) ? arr : dep;
  if (other === null) return distanceKm >= LEGACY_LONG_HAUL_THRESHOLD_KM ? 'long-haul' : 'short-haul';
  if (isUk(other)) return 'domestic';
  return DESNZ_SHORT_HAUL_COUNTRIES.has(other) ? 'short-haul' : 'long-haul';
}

export function estimateFlightEmissions(input: FlightEmissionsInput): FlightEmissions {
  const safeDistanceM = Number.isFinite(input.distanceM) && input.distanceM > 0 ? input.distanceM : 0;
  const inputDistanceKm = safeDistanceM / 1000;
  const distanceBasis: DistanceBasis = input.distanceBasis ?? 'great-circle';
  // A recorded track already is the indirect path the 8% uplift stands for: take it back out.
  const distanceKm = distanceBasis === 'recorded-track' ? inputDistanceKm / (1 + DESNZ_UPLIFT_PCT / 100) : inputDistanceKm;
  const category = emissionCategory(distanceKm, input.departureCountry, input.arrivalCountry);
  const factor = DESNZ_2026_FACTORS[category];
  const factorWithoutRf = factor.withoutRf.value;
  const factorWithRf = factor.withRf.value;
  return {
    category,
    distanceBasis,
    distanceKm,
    inputDistanceKm,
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
