/**
 * Small, dependency-free readers for the common body of an ICAO METAR and TAF.
 *
 * These functions keep the original code on every decoded line so a screen can show it as
 * supporting detail. Times remain in UTC; a report does not include enough information to
 * resolve its day-of-month against a calendar month by itself.
 */

export type WeatherLanguage = 'en' | 'fr';

export type WeatherLineKind = 'wind' | 'visibility' | 'weather' | 'clouds' | 'temperature' | 'pressure' | 'note';

export interface DecodedWeatherLine {
  kind: WeatherLineKind;
  raw: string;
  text: string;
}

export interface DecodedMetar {
  station: string | null;
  /** Raw DDHHMMZ report time. */
  observedAt: string | null;
  lines: DecodedWeatherLine[];
}

export interface DecodedTafSegment {
  /** Raw FMddhhmm or ddhh/ddhh period, if present. */
  rawPeriod: string | null;
  periodText: string | null;
  modifiers: string[];
  modifierText: string | null;
  conditions: DecodedWeatherLine[];
}

export interface DecodedTaf {
  station: string | null;
  /** Raw DDHHMMZ issue time. */
  issuedAt: string | null;
  /** Raw DDHH/DDHH validity interval. */
  validPeriod: string | null;
  segments: DecodedTafSegment[];
}

type PhrasePair = readonly [en: string, fr: string];

const pick = (language: WeatherLanguage, pair: PhrasePair): string => pair[language === 'fr' ? 1 : 0];
const line = (kind: WeatherLineKind, raw: string, text: string): DecodedWeatherLine => ({ kind, raw, text });
/** "Wind: …" in English, "Vent : …" in French (typographic space before the colon). */
const labelled = (language: WeatherLanguage, label: PhrasePair, value: string): string => `${pick(language, label)}${language === 'fr' ? ' : ' : ': '}${value}`;
const feet = (value: number, language: WeatherLanguage): string => value.toLocaleString(language === 'fr' ? 'fr-FR' : 'en-US');

const WEATHER_CODES: Record<string, PhrasePair> = {
  DZ: ['drizzle', 'bruine'],
  RA: ['rain', 'pluie'],
  SN: ['snow', 'neige'],
  SG: ['snow grains', 'neige en grains'],
  IC: ['ice crystals', 'cristaux de glace'],
  PL: ['ice pellets', 'granules de glace'],
  GR: ['hail', 'grêle'],
  GS: ['small hail or snow pellets', 'petite grêle ou neige roulée'],
  UP: ['unknown precipitation', 'précipitation indéterminée'],
  BR: ['mist', 'brume'],
  FG: ['fog', 'brouillard'],
  FU: ['smoke', 'fumée'],
  VA: ['volcanic ash', 'cendres volcaniques'],
  DU: ['widespread dust', 'poussière généralisée'],
  SA: ['sand', 'sable'],
  HZ: ['haze', 'brume sèche'],
  PY: ['spray', 'embruns'],
  PO: ['dust or sand whirls', 'tourbillons de poussière ou de sable'],
  SQ: ['squalls', 'grains'],
  FC: ['funnel cloud or tornado', 'trombe ou tornade'],
  SS: ['sandstorm', 'tempête de sable'],
  DS: ['duststorm', 'tempête de poussière'],
};

const DESCRIPTORS: Record<string, PhrasePair> = {
  MI: ['shallow', 'mince'],
  PR: ['partial', 'partiel'],
  BC: ['patches of', 'bancs de'],
  DR: ['low drifting', 'chassé au sol'],
  BL: ['blowing', 'soulevé par le vent'],
  SH: ['showers of', 'averses de'],
  TS: ['thunderstorms with', 'orages avec'],
  FZ: ['freezing', 'verglaçant'],
};

const WEATHER_PHRASES: Record<string, PhrasePair> = {
  NOSIG: ['No significant change expected', 'Pas de changement significatif prévu'],
  NSW: ['No significant weather', 'Pas de phénomène météo significatif'],
};

const SKY_COVER: Record<string, PhrasePair> = {
  SKC: ['Clear sky', 'Ciel dégagé'],
  CLR: ['Clear below 12,000 ft', 'Ciel dégagé sous 12 000 ft'],
  NSC: ['No significant clouds', 'Pas de nuages significatifs'],
  NCD: ['No clouds detected', 'Aucun nuage détecté'],
};

const CLOUD_COVER: Record<string, PhrasePair> = {
  FEW: ['few clouds', 'quelques nuages'],
  SCT: ['scattered clouds', 'nuages épars'],
  BKN: ['broken clouds', 'nuages fragmentés'],
  OVC: ['overcast', 'ciel couvert'],
};

function parseTemperature(raw: string): number | null {
  if (raw === '//' || raw === '///') return null;
  const sign = raw.startsWith('M') ? -1 : 1;
  return sign * Number(raw.replace(/^M/, ''));
}

function formatDayTime(day: string, hour: string, language: WeatherLanguage, minute = '00'): string {
  return language === 'fr' ? `${day} à ${hour}:${minute}Z` : `day ${day} at ${hour}:${minute}Z`;
}

function formatPeriod(raw: string, language: WeatherLanguage): string | null {
  const from = raw.match(/^(\d{2})(\d{2})\/(\d{2})(\d{2})$/);
  if (from) {
    const start = formatDayTime(from[1]!, from[2]!, language);
    const end = formatDayTime(from[3]!, from[4]!, language);
    return language === 'fr' ? `du ${start} au ${end}` : `from ${start} to ${end}`;
  }
  const since = raw.match(/^FM(\d{2})(\d{2})(\d{2})$/);
  if (since) return language === 'fr' ? `à partir du ${formatDayTime(since[1]!, since[2]!, language, since[3]!)}` : `from ${formatDayTime(since[1]!, since[2]!, language, since[3]!)}`;
  return null;
}

function formatModifiers(modifiers: readonly string[], language: WeatherLanguage): string | null {
  if (modifiers.length === 0) return null;
  const phrases: Record<string, PhrasePair> = {
    TEMPO: ['temporary', 'temporairement'],
    BECMG: ['becoming', 'devenant'],
    INTER: ['intermittently', 'par intermittence'],
    PROB30: ['30% probability', 'probabilité de 30 %'],
    PROB40: ['40% probability', 'probabilité de 40 %'],
  };
  return modifiers.map((modifier) => {
    const phrase = phrases[modifier];
    return phrase ? pick(language, phrase) : modifier;
  }).join(language === 'fr' ? ', ' : ', ');
}

function decodeWind(raw: string, language: WeatherLanguage): DecodedWeatherLine | null {
  const match = raw.match(/^(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?(KT|MPS|KMH)$/);
  if (!match) return null;
  const [, direction, speed, gust, unit] = match;
  const unitText = unit === 'KT' ? 'kt' : unit === 'MPS' ? 'm/s' : 'km/h';
  const wind = direction === 'VRB'
    ? (language === 'fr' ? `direction variable à ${Number(speed)} ${unitText}` : `variable direction at ${Number(speed)} ${unitText}`)
    : direction === '000' && Number(speed) === 0
      ? (language === 'fr' ? 'calme' : 'calm')
      : (language === 'fr' ? `du ${direction}° à ${Number(speed)} ${unitText}` : `from ${direction}° at ${Number(speed)} ${unitText}`);
  const gustText = gust
    ? (language === 'fr' ? `, rafales à ${Number(gust)} ${unitText}` : `, gusting ${Number(gust)} ${unitText}`)
    : '';
  return line('wind', raw, labelled(language, ['Wind', 'Vent'], `${wind}${gustText}`));
}

function decodeWindVariation(raw: string, language: WeatherLanguage): DecodedWeatherLine | null {
  const match = raw.match(/^(\d{3})V(\d{3})$/);
  if (!match) return null;
  const from = Number(match[1]);
  const to = Number(match[2]);
  if (from > 360 || to > 360) return null;
  return line('wind', raw, language === 'fr'
    ? `Direction du vent variable entre ${from}° et ${to}°`
    : `Wind direction variable between ${from}° and ${to}°`);
}

function parseStatuteMiles(raw: string): { amount: number; bound: 'at least' | 'less than' | null; label: string } | null {
  const value = raw.match(/^([PM]?)(\d+(?:\.\d+)?|\d\/\d)SM$/);
  if (!value) return null;
  const [, prefix, amountText] = value;
  const amount = amountText!.includes('/')
    ? Number(amountText!.split('/')[0]) / Number(amountText!.split('/')[1])
    : Number(amountText);
  if (!Number.isFinite(amount)) return null;
  return { amount, bound: prefix === 'P' ? 'at least' : prefix === 'M' ? 'less than' : null, label: raw };
}

function decodeVisibility(raw: string, next: string | undefined, language: WeatherLanguage): { decoded: DecodedWeatherLine; consumedNext: boolean } | null {
  if (raw === 'CAVOK') {
    return { decoded: line('visibility', raw, pick(language, ['Visibility 10 km or more; no significant weather or low cloud', 'Visibilité d’au moins 10 km, sans phénomène significatif ni nuage bas'])), consumedNext: false };
  }
  let statute = parseStatuteMiles(raw);
  let source = raw;
  let consumedNext = false;
  if (!statute && /^\d$/.test(raw) && next && /^(?:\d\/\d)SM$/.test(next)) {
    const combined = `${raw} ${next}`.match(/^(\d+) (\d+\/\d)SM$/);
    if (combined) {
      const fraction = combined[2]!.split('/');
      const amount = Number(combined[1]) + Number(fraction[0]) / Number(fraction[1]);
      statute = { amount, bound: null, label: `${raw} ${next}` };
      source = `${raw} ${next}`;
      consumedNext = true;
    }
  }
  if (statute) {
    const converted = `${statute.amount.toFixed(2).replace(/\.?0+$/, '')} mi`;
    const bound = statute.bound === 'at least'
      ? (language === 'fr' ? 'au moins ' : 'at least ')
      : statute.bound === 'less than'
        ? (language === 'fr' ? 'moins de ' : 'less than ')
        : '';
    return {
      decoded: line('visibility', source, labelled(language, ['Visibility', 'Visibilité'], `${bound}${converted}`)),
      consumedNext,
    };
  }
  const metric = raw.match(/^(\d{4})(NDV|NE|NW|SE|SW|N|E|S|W)?$/);
  if (metric) {
    const meters = Number(metric[1]);
    const suffix = metric[2];
    const description = meters === 0
      ? pick(language, ['less than 50 m', 'moins de 50 m'])
      : meters === 9999
        ? pick(language, ['10 km or more', '10 km ou plus'])
        : `${(meters / 1000).toFixed(meters % 1000 === 0 ? 0 : 1).replace('.', language === 'fr' ? ',' : '.')} km`;
    const directions: Record<string, PhrasePair> = {
      N: ['north', 'au nord'],
      NE: ['northeast', 'au nord-est'],
      E: ['east', 'à l’est'],
      SE: ['southeast', 'au sud-est'],
      S: ['south', 'au sud'],
      SW: ['southwest', 'au sud-ouest'],
      W: ['west', 'à l’ouest'],
      NW: ['northwest', 'au nord-ouest'],
    };
    const visibilityLabel: PhrasePair = suffix && suffix !== 'NDV' ? ['Minimum visibility', 'Visibilité minimale'] : ['Visibility', 'Visibilité'];
    const directionalText = suffix === 'NDV'
      ? pick(language, ['; no directional variation', '; sans variation directionnelle'])
      : suffix
        ? language === 'fr'
          ? ` ${pick(language, directions[suffix]!)}`
          : ` to the ${pick(language, directions[suffix]!)}`
        : '';
    return {
      decoded: line('visibility', raw, labelled(language, visibilityLabel, `${description}${directionalText}`)),
      consumedNext: false,
    };
  }
  // ICAO reports RVR in metres without a unit suffix; U.S. reports append FT.
  // P/M bound the value and U/D/N report the recent tendency.
  const rvr = raw.match(/^R(\d{2}[LCR]?)\/(P|M)?(\d{4})(?:V(P|M)?(\d{4}))?(FT)?([UDN])?$/);
  if (rvr) {
    const formatValue = (bound: string | undefined, value: string) => `${bound === 'P' ? '>' : bound === 'M' ? '<' : ''}${Number(value)}`;
    const value = formatValue(rvr[2], rvr[3]!);
    const variation = rvr[5] ? `–${formatValue(rvr[4], rvr[5])}` : '';
    const unit = rvr[6] ? 'ft' : 'm';
    const tendency = rvr[7]
      ? ` (${pick(language, rvr[7] === 'U'
        ? ['increasing', 'en hausse']
        : rvr[7] === 'D'
          ? ['decreasing', 'en baisse']
          : ['no distinct tendency', 'sans tendance nette'])})`
      : '';
    const text = language === 'fr'
      ? `Portée visuelle piste ${rvr[1]} : ${value}${variation} ${unit}${tendency}`
      : `Runway ${rvr[1]} visual range: ${value}${variation} ${unit}${tendency}`;
    return { decoded: line('visibility', raw, text), consumedNext: false };
  }
  return null;
}

function describeWeather(raw: string, language: WeatherLanguage): string | null {
  const direct = WEATHER_PHRASES[raw];
  if (direct) return pick(language, direct);
  const match = raw.match(/^([+-]?|VC)?(MI|PR|BC|DR|BL|SH|TS|FZ)?((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS)+)?$/);
  if (!match) return null;
  const [, intensity, descriptor, sequence] = match;
  if (!sequence && descriptor !== 'TS' && descriptor !== 'SH') return null;
  const parts: string[] = [];
  if (sequence) {
    for (let index = 0; index < sequence.length;) {
      const code = sequence.slice(index, index + 2);
      const phrase = WEATHER_CODES[code];
      if (!phrase) return null;
      parts.push(pick(language, phrase));
      index += 2;
    }
  }
  const isLight = intensity === '-';
  const isHeavy = intensity === '+';
  let result = parts.join(language === 'fr' ? ' et ' : ' and ');
  if (!sequence && descriptor === 'SH') result = language === 'fr' ? 'averses' : 'showers';
  else if (!sequence && descriptor === 'TS') result = language === 'fr' ? 'orages' : 'thunderstorms';
  else if (descriptor === 'SH') result = language === 'fr' ? `averses de ${result}` : `${result} showers`;
  else if (descriptor === 'TS') result = language === 'fr' ? `orages avec ${result}` : `thunderstorms with ${result}`;
  else if (descriptor === 'FZ') result = language === 'fr' ? `${result} verglaçante` : `freezing ${result}`;
  else if (descriptor) result = `${pick(language, DESCRIPTORS[descriptor]!)} ${result}`;
  if (intensity === 'VC') result = language === 'fr' ? `${result} à proximité` : `${result} nearby`;
  else if (isLight) result = language === 'fr' ? `${descriptor === 'SH' || descriptor === 'TS' ? 'faibles' : 'faible'} ${result}` : `light ${result}`;
  else if (isHeavy) result = language === 'fr' ? `${descriptor === 'SH' || descriptor === 'TS' ? 'fortes' : 'forte'} ${result}` : `heavy ${result}`;
  return result;
}

function decodeCloud(raw: string, language: WeatherLanguage): DecodedWeatherLine | null {
  const sky = SKY_COVER[raw];
  if (sky) return line('clouds', raw, pick(language, sky));
  const vertical = raw.match(/^VV(\d{3}|\/\/\/)$/);
  if (vertical) {
    const height = vertical[1] === '///' ? null : Number(vertical[1]) * 100;
    return line('clouds', raw, height === null
      ? pick(language, ['Vertical visibility unknown', 'Visibilité verticale inconnue'])
      : labelled(language, ['Vertical visibility', 'Visibilité verticale'], `${feet(height, language)} ft`));
  }
  const layer = raw.match(/^(FEW|SCT|BKN|OVC)(\d{3}|\/\/\/)?(CB|TCU)?$/);
  if (!layer) return null;
  const [, amount, height, type] = layer;
  const coverage = pick(language, CLOUD_COVER[amount!]!);
  const heightText = height && height !== '///'
    ? `${language === 'fr' ? 'à' : 'at'} ${feet(Number(height) * 100, language)} ft`
    : '';
  const typeText = type === 'CB' ? (language === 'fr' ? ' cumulonimbus' : ' cumulonimbus') : type === 'TCU' ? ' TCU' : '';
  return line('clouds', raw, `${coverage}${heightText ? ` ${heightText}` : ''}${typeText}`);
}

function decodeTemperature(raw: string, language: WeatherLanguage): DecodedWeatherLine | null {
  const match = raw.match(/^(M?\d{2}|\/\/)\/(M?\d{2}|\/\/)$/);
  if (!match) return null;
  const temperature = parseTemperature(match[1]!);
  const dewpoint = parseTemperature(match[2]!);
  const parts = [
    temperature === null ? null : `${language === 'fr' ? 'température' : 'temperature'} ${temperature}°C`,
    dewpoint === null ? null : `${language === 'fr' ? 'point de rosée' : 'dew point'} ${dewpoint}°C`,
  ].filter(Boolean);
  return line('temperature', raw, parts.length ? labelled(language, ['Air', 'Air'], parts.join(', ')) : pick(language, ['Temperature unavailable', 'Température indisponible']));
}

function decodePressure(raw: string, language: WeatherLanguage): DecodedWeatherLine | null {
  const qnh = raw.match(/^Q(\d{4})$/);
  if (qnh) return line('pressure', raw, labelled(language, ['Pressure', 'Pression'], `${Number(qnh[1])} hPa`));
  const altimeter = raw.match(/^A(\d{4})$/);
  if (altimeter) {
    const inHg = Number(altimeter[1]) / 100;
    const hPa = Math.round(inHg * 33.8638866667);
    return line('pressure', raw, labelled(language, ['Pressure', 'Pression'], `${hPa} hPa (${inHg.toFixed(2)} inHg)`));
  }
  return null;
}

function decodeToken(raw: string, next: string | undefined, language: WeatherLanguage): { lines: DecodedWeatherLine[]; consumedNext: boolean } {
  const wind = decodeWind(raw, language);
  if (wind) return { lines: [wind], consumedNext: false };
  const windVariation = decodeWindVariation(raw, language);
  if (windVariation) return { lines: [windVariation], consumedNext: false };
  const visibility = decodeVisibility(raw, next, language);
  if (visibility) return { lines: [visibility.decoded], consumedNext: visibility.consumedNext };
  const weather = describeWeather(raw, language);
  if (weather) return { lines: [line('weather', raw, weather)], consumedNext: false };
  const cloud = decodeCloud(raw, language);
  if (cloud) return { lines: [cloud], consumedNext: false };
  const temperature = decodeTemperature(raw, language);
  if (temperature) return { lines: [temperature], consumedNext: false };
  const pressure = decodePressure(raw, language);
  if (pressure) return { lines: [pressure], consumedNext: false };
  if (raw === 'AUTO') return { lines: [line('note', raw, pick(language, ['Automated observation', 'Observation automatique']))], consumedNext: false };
  if (raw === 'COR' || raw === 'AMD') return { lines: [line('note', raw, pick(language, ['Corrected report', 'Bulletin corrigé']))], consumedNext: false };
  return { lines: [], consumedNext: false };
}

function splitReport(raw: string): string[] {
  return raw.trim().split(/\s+/).map((token) => token.replace(/=$/, '')).filter(Boolean);
}

function isStation(token: string): boolean {
  return /^[A-Z]{4}$/.test(token) && token !== 'AUTO' && token !== 'NIL';
}

function isIssueTime(token: string): boolean {
  return /^\d{6}Z$/.test(token);
}

function isRange(token: string): boolean {
  return /^\d{4}\/\d{4}$/.test(token);
}

/** Decode the common METAR body into concise French or English phrases. */
export function decodeMetar(raw: string, language: WeatherLanguage = 'en'): DecodedMetar {
  const tokens = splitReport(raw);
  const station = tokens.find(isStation) ?? null;
  const observedAt = tokens.find(isIssueTime) ?? null;
  const lines: DecodedWeatherLine[] = [];
  let inRemarks = false;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!;
    if (token === 'RMK') inRemarks = true;
    if (inRemarks || token === 'METAR' || token === 'SPECI' || token === station || token === observedAt || token === 'COR') continue;
    const decoded = decodeToken(token, tokens[index + 1], language);
    lines.push(...decoded.lines);
    if (decoded.consumedNext) index++;
  }
  return { station, observedAt, lines };
}

/** Decode the prevailing and temporary groups of a TAF while retaining their UTC code periods. */
export function decodeTaf(raw: string, language: WeatherLanguage = 'en'): DecodedTaf {
  const tokens = splitReport(raw);
  const station = tokens.find(isStation) ?? null;
  const issuedAt = tokens.find(isIssueTime) ?? null;
  const validPeriod = tokens.find(isRange) ?? null;
  const segments: DecodedTafSegment[] = [{
    rawPeriod: validPeriod,
    periodText: validPeriod ? formatPeriod(validPeriod, language) : null,
    modifiers: [],
    modifierText: null,
    conditions: [],
  }];
  let active = segments[0]!;
  let inRemarks = false;

  for (const token of tokens) {
    if (token === 'RMK') inRemarks = true;
    if (inRemarks || token === 'TAF' || token === 'COR' || token === 'AMD' || token === station || token === issuedAt || token === validPeriod) continue;

    const from = token.match(/^FM\d{6}$/);
    if (from) {
      active = { rawPeriod: token, periodText: formatPeriod(token, language), modifiers: [], modifierText: null, conditions: [] };
      segments.push(active);
      continue;
    }

    if (/^(?:TEMPO|BECMG|INTER|PROB(?:30|40))$/.test(token)) {
      if (active.rawPeriod === null && active.conditions.length === 0 && active.modifiers.length > 0) {
        active.modifiers.push(token);
        active.modifierText = formatModifiers(active.modifiers, language);
      } else {
        active = { rawPeriod: null, periodText: null, modifiers: [token], modifierText: formatModifiers([token], language), conditions: [] };
        segments.push(active);
      }
      continue;
    }

    if (isRange(token)) {
      if (active.rawPeriod === null && active.modifiers.length > 0) {
        active.rawPeriod = token;
        active.periodText = formatPeriod(token, language);
      }
      continue;
    }

    const decoded = decodeToken(token, undefined, language);
    active.conditions.push(...decoded.lines);
  }

  return { station, issuedAt, validPeriod, segments };
}
