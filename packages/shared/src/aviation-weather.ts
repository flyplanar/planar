/** Small, dependency-free AviationWeather.gov client and METAR/TAF text decoder. */
export type WeatherLocale = 'en' | 'fr';

export interface AirportWeather {
  airport: string;
  metar: string | null;
  metarObservedAt: number | null;
  taf: string | null;
}

export type WeatherFetch = (url: string, init: { headers: Record<string, string> }) => Promise<{ status: number; json(): Promise<unknown> }>;

export function aviationWeatherUrl(product: 'metar' | 'taf', airports: readonly string[]): string {
  const ids = [...new Set(airports.map((code) => code.trim().toUpperCase()).filter((code) => /^[A-Z0-9]{4}$/.test(code)))].sort();
  if (!ids.length) throw new Error('At least one ICAO airport code is required');
  return `https://aviationweather.gov/api/data/${product}?ids=${encodeURIComponent(ids.join(','))}&format=json`;
}

function rows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object') : [];
}

function rowAirport(row: Record<string, unknown>): string | null {
  const code = row.icaoId ?? row.icao_id ?? row.station_id;
  return typeof code === 'string' ? code.toUpperCase() : null;
}

function reportText(row: Record<string, unknown>, key: 'rawOb' | 'rawTAF'): string | null {
  const value = row[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function reportTime(row: Record<string, unknown>): number | null {
  const value = row.obsTime ?? row.observationTime ?? row.reportTime;
  if (typeof value === 'number' && Number.isFinite(value)) return value < 10_000_000_000 ? value * 1000 : value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export async function fetchAirportWeather(airports: readonly string[], get: WeatherFetch): Promise<AirportWeather[]> {
  const ids = [...new Set(airports.map((code) => code.trim().toUpperCase()).filter((code) => /^[A-Z0-9]{4}$/.test(code)))].sort();
  if (!ids.length) return [];
  const request = async (product: 'metar' | 'taf') => {
    const response = await get(aviationWeatherUrl(product, ids), {
      headers: { Accept: 'application/json', 'User-Agent': 'Planar/1.0 (mobile aviation weather)' },
    });
    if (response.status === 204) return [];
    if (response.status < 200 || response.status >= 300) throw new Error(`Aviation weather request failed (${response.status})`);
    return rows(await response.json());
  };
  const [metars, tafs] = await Promise.all([request('metar'), request('taf')]);
  const metarByAirport = new Map(metars.flatMap((row) => {
    const airport = rowAirport(row);
    return airport ? [[airport, row] as const] : [];
  }));
  const tafByAirport = new Map(tafs.flatMap((row) => {
    const airport = rowAirport(row);
    return airport ? [[airport, row] as const] : [];
  }));
  return ids.map((airport) => {
    const metar = metarByAirport.get(airport);
    return {
      airport,
      metar: metar ? reportText(metar, 'rawOb') : null,
      metarObservedAt: metar ? reportTime(metar) : null,
      taf: reportText(tafByAirport.get(airport) ?? {}, 'rawTAF'),
    };
  });
}

const PHENOMENA: Record<string, Record<WeatherLocale, string>> = {
  RA: { en: 'rain', fr: 'pluie' },
  DZ: { en: 'drizzle', fr: 'bruine' },
  SN: { en: 'snow', fr: 'neige' },
  SG: { en: 'snow grains', fr: 'neige en grains' },
  PL: { en: 'ice pellets', fr: 'granules de glace' },
  GR: { en: 'hail', fr: 'grêle' },
  GS: { en: 'small hail', fr: 'petite grêle' },
  TS: { en: 'thunderstorm', fr: 'orage' },
  SH: { en: 'showers', fr: 'averses' },
  FG: { en: 'fog', fr: 'brouillard' },
  BR: { en: 'mist', fr: 'brume' },
  HZ: { en: 'haze', fr: 'brume sèche' },
  FU: { en: 'smoke', fr: 'fumée' },
  FZ: { en: 'freezing', fr: 'verglaçant' },
  VA: { en: 'volcanic ash', fr: 'cendres volcaniques' },
  DU: { en: 'dust', fr: 'poussière' },
  SA: { en: 'sand', fr: 'sable' },
  SQ: { en: 'squalls', fr: 'grains' },
  FC: { en: 'funnel cloud or tornado', fr: 'trombe ou tornade' },
};

function decodeWeatherGroup(group: string, locale: WeatherLocale): string | null {
  const body = group.replace(/^[+-]/, '').replace(/^VC/, '');
  if (body.includes('SHRA')) {
    const phrase = locale === 'fr' ? 'averses de pluie' : 'rain showers';
    return `${group.startsWith('-') ? (locale === 'fr' ? 'faibles ' : 'light ') : group.startsWith('+') ? (locale === 'fr' ? 'fortes ' : 'heavy ') : ''}${phrase}`;
  }
  const found = Object.keys(PHENOMENA).filter((code) => body.includes(code)).map((code) => PHENOMENA[code]![locale]);
  if (!found.length) return null;
  const intensity = group.startsWith('-') ? (locale === 'fr' ? 'faible ' : 'light ') : group.startsWith('+') ? (locale === 'fr' ? 'forte ' : 'heavy ') : '';
  return intensity + found.join(locale === 'fr' ? ' et ' : ' and ');
}

/** Decodes the commonly useful METAR/TAF groups without changing or hiding the source string. */
export function decodeWeatherReport(raw: string, locale: WeatherLocale): string[] {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  const result: string[] = [];
  const wind = tokens.find((token) => /^(?:\d{3}|VRB)\d{2,3}(?:G\d{2,3})?(?:KT|MPS|KPH)$/.test(token));
  if (wind) {
    const match = /^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS|KPH)$/.exec(wind)!;
    const units = match[4] === 'KT' ? 'kt' : match[4] === 'MPS' ? 'm/s' : 'km/h';
    const heading = match[1] === 'VRB' ? (locale === 'fr' ? 'direction variable' : 'variable direction') : `${match[1]}°`;
    const calm = match[2] === '00' && match[1] === '000';
    if (calm) result.push(locale === 'fr' ? 'vent calme' : 'calm wind');
    else {
      const gust = match[3] ? (locale === 'fr' ? `, rafales ${match[3]} ${units}` : `, gusts ${match[3]} ${units}`) : '';
      result.push(locale === 'fr' ? `vent ${heading} à ${match[2]} ${units}${gust}` : `wind ${heading} at ${match[2]} ${units}${gust}`);
    }
  }

  if (tokens.includes('CAVOK')) result.push(locale === 'fr' ? 'visibilité ≥ 10 km, pas de nuage bas significatif' : 'visibility ≥ 10 km, no significant low cloud');
  else {
    const statuteMiles = /(?:^|\s)(M|P)?(?:(\d+)\s+)?(?:(\d+)\/(\d+))?SM(?:\s|$)/.exec(` ${raw} `);
    if (statuteMiles) {
      const miles = (Number(statuteMiles[2] ?? 0) + (statuteMiles[4] ? Number(statuteMiles[3]) / Number(statuteMiles[4]) : 0)) * (statuteMiles[1] === 'M' ? 0.9 : 1);
      const km = miles * 1.60934;
      result.push(locale === 'fr' ? `visibilité ${statuteMiles[1] === 'M' ? '< ' : statuteMiles[1] === 'P' ? '> ' : ''}${km.toFixed(1)} km` : `visibility ${statuteMiles[1] === 'M' ? '< ' : statuteMiles[1] === 'P' ? '> ' : ''}${km.toFixed(1)} km`);
    } else {
      const metric = tokens.find((token) => /^\d{4}$/.test(token));
      if (metric) result.push(locale === 'fr' ? `visibilité ${metric === '9999' ? '≥ 10 km' : `${Number(metric) / 1000} km`}` : `visibility ${metric === '9999' ? '≥ 10 km' : `${Number(metric) / 1000} km`}`);
    }
  }

  for (const token of tokens) {
    const weather = decodeWeatherGroup(token, locale);
    if (weather) result.push(weather);
  }
  const cloudNames: Record<string, Record<WeatherLocale, string>> = {
    FEW: { en: 'few clouds', fr: 'quelques nuages' },
    SCT: { en: 'scattered clouds', fr: 'nuages épars' },
    BKN: { en: 'broken cloud', fr: 'nuages fragmentés' },
    OVC: { en: 'overcast', fr: 'couvert' },
    VV: { en: 'vertical visibility', fr: 'visibilité verticale' },
  };
  for (const token of tokens) {
    const cloud = /^(FEW|SCT|BKN|OVC|VV)(\d{3}|\/\/\/)$/.exec(token);
    if (cloud) {
      const feet = Number(cloud[2]) * 100;
      result.push(`${cloudNames[cloud[1]!]![locale]}${cloud[2] === '///' ? '' : ` · ${feet.toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-US')} ft AGL`}`);
    }
  }
  const temperature = tokens.find((token) => /^M?\d{2}\/M?\d{2}$/.test(token));
  if (temperature) {
    const [temp, dew] = temperature.split('/');
    const degrees = (value: string) => value.startsWith('M') ? -Number(value.slice(1)) : Number(value);
    result.push(locale === 'fr' ? `${degrees(temp!)} °C, point de rosée ${degrees(dew!)} °C` : `${degrees(temp!)} °C, dew point ${degrees(dew!)} °C`);
  }
  const altimeter = tokens.find((token) => /^(?:A\d{4}|Q\d{4})$/.test(token));
  if (altimeter) {
    const hpa = altimeter.startsWith('Q') ? Number(altimeter.slice(1)) : Number(altimeter.slice(1)) / 100 * 33.8638866667;
    result.push(locale === 'fr' ? `pression ${Math.round(hpa)} hPa` : `pressure ${Math.round(hpa)} hPa`);
  }
  return result;
}

export interface IncomingAircraft {
  registration: string;
  callsign: string | null;
  type: string | null;
  latitude: number;
  longitude: number;
  altitudeFt: number | null;
  groundSpeedKt: number | null;
  trackDeg: number | null;
  positionAgeSeconds: number | null;
  fetchedAt: number;
}

export function adsbRegistrationUrl(registration: string): string {
  const normalized = registration.trim().toUpperCase();
  if (!/^[A-Z0-9-]{2,8}$/.test(normalized)) throw new Error('Invalid aircraft registration');
  return `https://api.adsb.lol/v2/reg/${encodeURIComponent(normalized)}`;
}

export async function fetchIncomingAircraft(
  registration: string,
  get: (url: string, init: { headers: Record<string, string> }) => Promise<{ status: number; json(): Promise<unknown> }>,
  now = Date.now(),
): Promise<IncomingAircraft | null> {
  const response = await get(adsbRegistrationUrl(registration), { headers: { Accept: 'application/json' } });
  if (response.status === 204 || response.status === 404) return null;
  if (response.status === 429) throw new Error('ADS-B request limit reached');
  if (response.status < 200 || response.status >= 300) throw new Error(`ADS-B request failed (${response.status})`);
  const body = await response.json();
  const aircraft = body && typeof body === 'object' && Array.isArray((body as { ac?: unknown }).ac) ? (body as { ac: unknown[] }).ac : [];
  const normalized = registration.trim().toUpperCase();
  const candidates = aircraft.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object');
  const item = candidates.find((candidate) => String(candidate.r ?? '').trim().toUpperCase() === normalized);
  if (!item || typeof item.lat !== 'number' || typeof item.lon !== 'number' || !Number.isFinite(item.lat) || !Number.isFinite(item.lon)) return null;
  const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;
  const altitude = item.alt_baro === 'ground' ? null : number(item.alt_baro);
  return {
    registration: normalized,
    callsign: typeof item.flight === 'string' ? item.flight.trim() || null : null,
    type: typeof item.t === 'string' ? item.t.trim() || null : null,
    latitude: item.lat,
    longitude: item.lon,
    altitudeFt: altitude,
    groundSpeedKt: number(item.gs),
    trackDeg: number(item.track),
    positionAgeSeconds: number(item.seen_pos) ?? number(item.seen),
    fetchedAt: now,
  };
}
