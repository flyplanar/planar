/**
 * Physical and reference constants used by the "fun stats".
 * Every constant carries its source so the app can show a "how it's computed" card.
 */
export interface DocumentedConstant {
  value: number;
  unit: string;
  source: string;
}

export const EARTH_EQUATOR_CIRCUMFERENCE: DocumentedConstant = {
  value: 40_075_017,
  unit: 'm',
  source: 'WGS 84 equatorial circumference',
};

export const EARTH_MOON_MEAN_DISTANCE: DocumentedConstant = {
  value: 384_400_000,
  unit: 'm',
  source: 'NASA Moon fact sheet, mean semi-major axis',
};

export const EARTH_SUN_MEAN_DISTANCE: DocumentedConstant = {
  value: 149_597_870_700,
  unit: 'm',
  source: 'IAU 2012 astronomical unit',
};

export const SPEED_OF_LIGHT: DocumentedConstant = {
  value: 299_792_458,
  unit: 'm/s',
  source: 'SI definition',
};

export const STANDARD_GRAVITY: DocumentedConstant = {
  value: 9.806_65,
  unit: 'm/s²',
  source: 'CGPM 1901 standard gravity',
};

export const ISS_ORBITAL_PERIOD: DocumentedConstant = {
  value: 92.9 * 60,
  unit: 's',
  source: 'NASA, typical ISS orbital period (~92–93 min, varies with altitude)',
};
