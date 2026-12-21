/** Unit conversions and display preferences. Pure: formatting with Intl stays in the app. */

export const SPEED_UNITS = ['kmh', 'kt', 'mph'] as const;
export type SpeedUnit = (typeof SPEED_UNITS)[number];
export const ALTITUDE_UNITS = ['m', 'ft'] as const;
export type AltitudeUnit = (typeof ALTITUDE_UNITS)[number];
export const VERTICAL_SPEED_UNITS = ['mps', 'fpm'] as const;
export type VerticalSpeedUnit = (typeof VERTICAL_SPEED_UNITS)[number];

const MPS_TO: Record<SpeedUnit, number> = { kmh: 3.6, kt: 3600 / 1852, mph: 3600 / 1609.344 };
const M_TO: Record<AltitudeUnit, number> = { m: 1, ft: 1 / 0.3048 };
const MPS_TO_VERTICAL_SPEED: Record<VerticalSpeedUnit, number> = { mps: 1, fpm: 60 / 0.3048 };

export const convertSpeed = (mps: number, unit: SpeedUnit): number => mps * MPS_TO[unit];
export const convertAltitude = (m: number, unit: AltitudeUnit): number => m * M_TO[unit];
export const convertVerticalSpeed = (mps: number, unit: VerticalSpeedUnit): number => mps * MPS_TO_VERTICAL_SPEED[unit];

/** 16-point compass label for a heading in degrees. */
export function compassPoint(deg: number): string {
  const points = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const i = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return points[i]!;
}
