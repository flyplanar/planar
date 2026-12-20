/**
 * International Standard Atmosphere, troposphere only (valid up to 11 km — far above any
 * cabin altitude). Used to turn cabin pressure into a "cabin altitude".
 */

export const ISA_SEA_LEVEL_HPA = 1013.25;
const EXPONENT = 0.190_263; // R·L / (g·M)
const SCALE_M = 44_330.77; // T0 / L

/** Pressure altitude in metres for a static pressure in hPa. */
export function pressureAltitudeM(pressureHpa: number): number {
  if (!(pressureHpa > 0)) throw new RangeError(`invalid pressure ${pressureHpa}`);
  return SCALE_M * (1 - (pressureHpa / ISA_SEA_LEVEL_HPA) ** EXPONENT);
}

/** Inverse of {@link pressureAltitudeM}. */
export function pressureAtAltitudeHpa(altitudeM: number): number {
  return ISA_SEA_LEVEL_HPA * (1 - altitudeM / SCALE_M) ** (1 / EXPONENT);
}

export const M_PER_FT = 0.3048;
