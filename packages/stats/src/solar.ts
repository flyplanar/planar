/**
 * NOAA solar position, sunrise/sunset and in-flight daylight exposure calculations.
 * Based on the NOAA Global Monitoring Laboratory solar calculator equations
 * (Jean Meeus, Astronomical Algorithms; U.S. Government public domain).
 */
import { interpolateGreatCircle, type LatLon } from '@planar/shared';
import { MAX_GAP_S } from './track.ts';

export const NOAA_SOLAR_URL = 'https://gml.noaa.gov/grad/solcalc/calcdetails.html';
export const NOAA_SOLAR_SOURCE = 'NOAA Global Monitoring Laboratory Solar Calculator';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const MS_PER_DAY = 86_400_000;
const J2000_JD = 2_451_545;
const UNIX_EPOCH_JD = 2_440_587.5;

/** Sun disk upper-limb zenith with average atmospheric refraction (90°50'). */
export const SUNRISE_ELEVATION_DEG = -0.833;
/** Civil twilight ends when the Sun center is 6° below the horizon. */
export const CIVIL_TWILIGHT_ELEVATION_DEG = -6;

/** Max sample spacing along a track/route when integrating daylight and finding events (ms). */
const SAMPLE_STEP_MS = 5 * 60_000;
const BISECTION_STEPS = 10;

export type LightPhase = 'day' | 'twilight' | 'night';

export interface SolarPosition {
  elevationDeg: number;
  azimuthDeg: number;
  declinationDeg: number;
  eqOfTimeMin: number;
}

export interface SolarEvents {
  sunriseMs: number | null;
  sunsetMs: number | null;
  solarNoonMs: number;
  polar: 'day' | 'night' | null;
}

export interface SolarTransition {
  kind: 'sunrise' | 'sunset';
  t: number;
  lat: number;
  lon: number;
}

export interface FlightSolarExposure {
  dayS: number;
  twilightS: number;
  nightS: number;
  totalS: number;
  events: SolarTransition[];
}

function julianCentury(timestampMs: number): number {
  const jd = timestampMs / MS_PER_DAY + UNIX_EPOCH_JD;
  return (jd - J2000_JD) / 36_525;
}

function wrapDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function solarGeometry(tCentury: number): { declinationRad: number; eqOfTimeMin: number } {
  const l0 = wrapDeg(280.46646 + tCentury * (36_000.76983 + tCentury * 0.0003032));
  const m = 357.52911 + tCentury * (35_999.05029 - 0.0001537 * tCentury);
  const mRad = m * DEG;
  const e = 0.016708634 - tCentury * (0.000042037 + 0.0000001267 * tCentury);
  const sunEqCenter =
    Math.sin(mRad) * (1.914602 - tCentury * (0.004817 + 0.000014 * tCentury)) +
    Math.sin(2 * mRad) * (0.019993 - 0.000101 * tCentury) +
    Math.sin(3 * mRad) * 0.000289;
  const sunTrueLong = l0 + sunEqCenter;
  const omega = 125.04 - 1_934.136 * tCentury;
  const sunAppLong = sunTrueLong - 0.00569 - 0.00478 * Math.sin(omega * DEG);

  const meanObliq =
    23 + (26 + (21.448 - tCentury * (46.815 + tCentury * (0.00059 - tCentury * 0.001813))) / 60) / 60;
  const obliqCorr = meanObliq + 0.00256 * Math.cos(omega * DEG);
  const obliqRad = obliqCorr * DEG;

  const sinDecl = Math.sin(obliqRad) * Math.sin(sunAppLong * DEG);
  const declinationRad = Math.asin(Math.max(-1, Math.min(1, sinDecl)));

  const y = Math.tan(obliqRad / 2) ** 2;
  const l0Rad = l0 * DEG;
  const eqOfTimeMin =
    4 *
    RAD *
    (y * Math.sin(2 * l0Rad) -
      2 * e * Math.sin(mRad) +
      4 * e * y * Math.sin(mRad) * Math.cos(2 * l0Rad) -
      0.5 * y * y * Math.sin(4 * l0Rad) -
      1.25 * e * e * Math.sin(2 * mRad));

  return { declinationRad, eqOfTimeMin };
}

/** Sun elevation and azimuth at a given UTC timestamp and geographic coordinate. */
export function solarPosition(timestampMs: number, point: LatLon): SolarPosition {
  const { declinationRad, eqOfTimeMin } = solarGeometry(julianCentury(timestampMs));
  const date = new Date(timestampMs);
  const utcMinutes =
    date.getUTCHours() * 60 +
    date.getUTCMinutes() +
    date.getUTCSeconds() / 60 +
    date.getUTCMilliseconds() / 60_000;
  const trueSolarTimeMin = ((utcMinutes + eqOfTimeMin + 4 * point.lon) % 1_440 + 1_440) % 1_440;
  const hourAngleDeg = trueSolarTimeMin / 4 < 0 ? trueSolarTimeMin / 4 + 180 : trueSolarTimeMin / 4 - 180;
  const hourAngleRad = hourAngleDeg * DEG;
  const latRad = Math.max(-89.999, Math.min(89.999, point.lat)) * DEG;

  const cosZenith = Math.max(
    -1,
    Math.min(1, Math.sin(latRad) * Math.sin(declinationRad) + Math.cos(latRad) * Math.cos(declinationRad) * Math.cos(hourAngleRad)),
  );
  const zenithRad = Math.acos(cosZenith);
  const elevationDeg = 90 - zenithRad * RAD;

  const sinZenith = Math.sin(zenithRad);
  let azimuthDeg = 0;
  if (sinZenith > 1e-9) {
    const cosAz = Math.max(
      -1,
      Math.min(1, (Math.sin(latRad) * cosZenith - Math.sin(declinationRad)) / (Math.cos(latRad) * sinZenith)),
    );
    const angleDeg = Math.acos(cosAz) * RAD;
    azimuthDeg = hourAngleDeg > 0 ? wrapDeg(angleDeg + 180) : wrapDeg(540 - angleDeg);
  }

  return { elevationDeg, azimuthDeg, declinationDeg: declinationRad * RAD, eqOfTimeMin };
}

/** Classifies a solar elevation angle into daylight, civil twilight or night. */
export function lightPhaseForElevation(elevationDeg: number): LightPhase {
  if (elevationDeg >= SUNRISE_ELEVATION_DEG) return 'day';
  if (elevationDeg >= CIVIL_TWILIGHT_ELEVATION_DEG) return 'twilight';
  return 'night';
}

/** UTC sunrise, sunset and solar noon for the UTC calendar day containing timestampMs. */
export function solarEventsForUtcDay(timestampMs: number, point: LatLon): SolarEvents {
  const date = new Date(timestampMs);
  const midnightUtc = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const latRad = Math.max(-89.999, Math.min(89.999, point.lat)) * DEG;

  const noonEstimate = midnightUtc + (720 - 4 * point.lon) * 60_000;
  const noonGeom = solarGeometry(julianCentury(noonEstimate));
  const solarNoonMin = 720 - 4 * point.lon - noonGeom.eqOfTimeMin;
  const solarNoonMs = midnightUtc + solarNoonMin * 60_000;

  const { declinationRad } = solarGeometry(julianCentury(solarNoonMs));
  const cosHa =
    Math.cos((90 - SUNRISE_ELEVATION_DEG) * DEG) / (Math.cos(latRad) * Math.cos(declinationRad)) -
    Math.tan(latRad) * Math.tan(declinationRad);

  if (cosHa < -1) return { sunriseMs: null, sunsetMs: null, solarNoonMs, polar: 'day' };
  if (cosHa > 1) return { sunriseMs: null, sunsetMs: null, solarNoonMs, polar: 'night' };

  const hourAngleDeg = Math.acos(cosHa) * RAD;
  const firstRise = midnightUtc + (solarNoonMin - 4 * hourAngleDeg) * 60_000;
  const firstSet = midnightUtc + (solarNoonMin + 4 * hourAngleDeg) * 60_000;

  const riseGeom = solarGeometry(julianCentury(firstRise));
  const riseNoon = 720 - 4 * point.lon - riseGeom.eqOfTimeMin;
  const riseCosHa = Math.max(
    -1,
    Math.min(
      1,
      Math.cos((90 - SUNRISE_ELEVATION_DEG) * DEG) / (Math.cos(latRad) * Math.cos(riseGeom.declinationRad)) -
        Math.tan(latRad) * Math.tan(riseGeom.declinationRad),
    ),
  );
  const sunriseMs = midnightUtc + (riseNoon - 4 * Math.acos(riseCosHa) * RAD) * 60_000;

  const setGeom = solarGeometry(julianCentury(firstSet));
  const setNoon = 720 - 4 * point.lon - setGeom.eqOfTimeMin;
  const setCosHa = Math.max(
    -1,
    Math.min(
      1,
      Math.cos((90 - SUNRISE_ELEVATION_DEG) * DEG) / (Math.cos(latRad) * Math.cos(setGeom.declinationRad)) -
        Math.tan(latRad) * Math.tan(setGeom.declinationRad),
    ),
  );
  const sunsetMs = midnightUtc + (setNoon + 4 * Math.acos(setCosHa) * RAD) * 60_000;

  return { sunriseMs, sunsetMs, solarNoonMs, polar: null };
}

function refineCrossing(a: LatLon & { t: number }, b: LatLon & { t: number }, rise: boolean): SolarTransition {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < BISECTION_STEPS; i++) {
    const mid = (lo + hi) / 2;
    const t = a.t + (b.t - a.t) * mid;
    const p = interpolateGreatCircle(a, b, mid);
    const above = solarPosition(t, p).elevationDeg >= SUNRISE_ELEVATION_DEG;
    if (above === rise) hi = mid;
    else lo = mid;
  }
  const f = (lo + hi) / 2;
  const p = interpolateGreatCircle(a, b, f);
  return { kind: rise ? 'sunrise' : 'sunset', t: Math.round(a.t + (b.t - a.t) * f), lat: p.lat, lon: p.lon };
}

/**
 * Integrates daylight, civil twilight and night duration along a recorded track, skipping gaps
 * longer than MAX_GAP_S just like summarizeTrack. Subdivides long spans along great circles.
 */
export function flightSolarExposure(points: readonly (LatLon & { t: number })[]): FlightSolarExposure {
  let dayS = 0;
  let twilightS = 0;
  let nightS = 0;
  const events: SolarTransition[] = [];

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const spanMs = b.t - a.t;
    if (spanMs <= 0 || spanMs / 1000 > MAX_GAP_S) continue;
    const steps = Math.max(1, Math.ceil(spanMs / SAMPLE_STEP_MS));
    let prevSample: LatLon & { t: number } = a;
    let prevElev = solarPosition(a.t, a).elevationDeg;
    for (let s = 1; s <= steps; s++) {
      const f = s / steps;
      const curPoint = s === steps ? b : interpolateGreatCircle(a, b, f);
      const curT = a.t + spanMs * f;
      const curSample = { lat: curPoint.lat, lon: curPoint.lon, t: curT };
      const curElev = solarPosition(curT, curPoint).elevationDeg;

      const midF = (s - 0.5) / steps;
      const midPoint = interpolateGreatCircle(a, b, midF);
      const midT = a.t + spanMs * midF;
      const phase = lightPhaseForElevation(solarPosition(midT, midPoint).elevationDeg);
      const dtS = spanMs / steps / 1000;
      if (phase === 'day') dayS += dtS;
      else if (phase === 'twilight') twilightS += dtS;
      else nightS += dtS;

      const wasDay = prevElev >= SUNRISE_ELEVATION_DEG;
      const isDay = curElev >= SUNRISE_ELEVATION_DEG;
      if (wasDay !== isDay) events.push(refineCrossing(prevSample, curSample, isDay));

      prevSample = curSample;
      prevElev = curElev;
    }
  }

  return { dayS, twilightS, nightS, totalS: dayS + twilightS + nightS, events };
}

/** Convenience estimator along a great-circle route when no recorded track points exist. */
export function estimateRouteSolarExposure(
  departure: LatLon,
  arrival: LatLon,
  departureMs: number,
  durationS: number,
): FlightSolarExposure {
  if (!Number.isFinite(durationS) || durationS <= 0) {
    return { dayS: 0, twilightS: 0, nightS: 0, totalS: 0, events: [] };
  }
  const steps = Math.max(2, Math.ceil((durationS * 1000) / SAMPLE_STEP_MS));
  const samples: (LatLon & { t: number })[] = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const p = interpolateGreatCircle(departure, arrival, f);
    samples.push({ lat: p.lat, lon: p.lon, t: departureMs + f * durationS * 1000 });
  }
  return flightSolarExposure(samples);
}
