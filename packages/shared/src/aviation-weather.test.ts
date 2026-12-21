import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeMetar, decodeTaf } from './aviation-weather.ts';
import { AviationWeatherError, aviationWeatherUrl, fetchAviationWeather } from './aviation-weather-api.ts';

const response = (status: number, body: unknown) => ({ status, async json() { return body; } });
const texts = (lines: { text: string }[]) => lines.map((item) => item.text).join(' · ');

test('weather URLs target the AWC Data API with one ICAO station and reject other codes', () => {
  assert.equal(aviationWeatherUrl('metar', 'lfpg'), 'https://aviationweather.gov/api/data/metar?ids=LFPG&format=json');
  assert.equal(aviationWeatherUrl('taf', 'KJFK'), 'https://aviationweather.gov/api/data/taf?ids=KJFK&format=json');
  assert.throws(() => aviationWeatherUrl('taf', 'JFK'), AviationWeatherError);
});

test('METAR groups are decoded to readable English and French, keeping each raw group', () => {
  const raw = 'METAR LFPG 211200Z 27012G20KT 9999 -SHRA BKN025 18/M02 Q1013 NOSIG';
  const en = decodeMetar(raw, 'en');
  const fr = decodeMetar(raw, 'fr');
  assert.equal(en.station, 'LFPG');
  assert.equal(en.observedAt, '211200Z');
  assert.match(texts(en.lines), /Wind: from 270° at 12 kt, gusting 20 kt/);
  assert.match(texts(en.lines), /light rain showers/);
  assert.match(texts(en.lines), /broken clouds at 2,500 ft/);
  assert.match(texts(en.lines), /dew point -2°C/);
  assert.match(texts(en.lines), /Pressure: 1013 hPa/);
  assert.match(texts(fr.lines), /Vent : du 270° à 12 kt, rafales à 20 kt/);
  assert.match(texts(fr.lines), /faibles averses de pluie/);
  assert.match(texts(fr.lines), /point de rosée -2°C/);
  assert.deepEqual(en.lines.map((item) => item.raw).slice(0, 3), ['27012G20KT', '9999', '-SHRA']);
});

test('U.S. METAR visibility, altimeter and remarks are handled', () => {
  const decoded = decodeMetar('KJFK 211200Z 27012KT 1 1/2SM BR SCT025 18/12 A2992 RMK AO2', 'en');
  const text = texts(decoded.lines);
  assert.match(text, /Visibility: 1\.5 mi/);
  assert.match(text, /mist/);
  assert.match(text, /1013 hPa \(29\.92 inHg\)/);
  assert.doesNotMatch(text, /AO2/);
});

test('TAF change groups become segments with readable periods', () => {
  const taf = decodeTaf('TAF AMD LFPG 211334Z 2113/2218 24010KT 9999 BKN040 BECMG 2117/2119 3000 -RADZ TEMPO 2120/2123 RA PROB30 TEMPO 2201/2203 TSRA', 'fr');
  assert.equal(taf.station, 'LFPG');
  assert.equal(taf.issuedAt, '211334Z');
  assert.equal(taf.validPeriod, '2113/2218');
  assert.equal(taf.segments.length, 4);
  assert.equal(taf.segments[0]?.periodText, 'du 21 à 13:00Z au 22 à 18:00Z');
  assert.equal(taf.segments[1]?.modifierText, 'devenant');
  assert.deepEqual(taf.segments[3]?.modifiers, ['PROB30', 'TEMPO']);
  assert.match(texts(taf.segments[3]!.conditions), /orages avec pluie/);
});

test('weather fetch reads METAR and TAF and treats 204 as no current report', async () => {
  const requests: string[] = [];
  const weather = await fetchAviationWeather('KJFK', {
    language: 'en',
    get: async (url, init) => {
      requests.push(url);
      assert.match(init.headers['User-Agent']!, /^Planar/);
      return url.includes('/metar?')
        ? response(200, [{ icaoId: 'KJFK', rawOb: 'KJFK 211200Z 27012G20KT 10SM SCT025 18/12 A2992' }])
        : response(204, null);
    },
  });
  assert.equal(requests.length, 2);
  assert.equal(weather.icaoId, 'KJFK');
  assert.match(weather.metar?.raw ?? '', /27012G20KT/);
  assert.equal(weather.metar?.decoded.station, 'KJFK');
  assert.equal(weather.taf, null);
});

test('weather fetch reports HTTP and format errors', async () => {
  await assert.rejects(() => fetchAviationWeather('LFPG', { get: async () => response(500, { error: 'down' }) }), (error: unknown) => {
    assert.ok(error instanceof AviationWeatherError);
    assert.equal(error.kind, 'http');
    assert.equal(error.status, 500);
    return true;
  });
  await assert.rejects(() => fetchAviationWeather('LFPG', { get: async () => response(200, { not: 'an array' }) }), /JSON array/);
});
