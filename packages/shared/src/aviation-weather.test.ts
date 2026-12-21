import assert from 'node:assert/strict';
import test from 'node:test';
import { adsbRegistrationUrl, aviationWeatherUrl, decodeWeatherReport, fetchAirportWeather, fetchIncomingAircraft } from './aviation-weather.ts';

const response = (status: number, body: unknown) => ({ status, async json() { return body; } });

test('weather URLs use sorted, unique ICAO station ids and reject bad input', () => {
  assert.equal(aviationWeatherUrl('metar', ['KJFK', 'LFPG', 'KJFK']), 'https://aviationweather.gov/api/data/metar?ids=KJFK%2CLFPG&format=json');
  assert.throws(() => aviationWeatherUrl('taf', ['JFK']), /ICAO/);
});

test('weather fetch requests METAR and TAF, maps observations, and handles no-data responses', async () => {
  const requests: string[] = [];
  const weather = await fetchAirportWeather(['KJFK', 'LFPG', 'KJFK'], async (url, init) => {
    requests.push(url);
    assert.match(init.headers['User-Agent']!, /^Planar\//);
    return url.includes('/metar?')
      ? response(200, [{ icaoId: 'KJFK', rawOb: 'KJFK 211200Z 27012G20KT 10SM SCT025 18/12 A2992', obsTime: 1_798_000_000 }])
      : response(204, null);
  });
  assert.equal(requests.length, 2);
  assert.equal(weather.length, 2);
  assert.equal(weather[0]?.airport, 'KJFK');
  assert.match(weather[0]?.metar ?? '', /27012G20KT/);
  assert.equal(weather[0]?.taf, null);
  assert.equal(weather[1]?.metar, null);
});

test('METAR and TAF groups are decoded to readable English and French', () => {
  const raw = 'LFPG 211200Z 27012G20KT 9999 -SHRA BKN025 18/M02 Q1013';
  const en = decodeWeatherReport(raw, 'en').join(' · ');
  const fr = decodeWeatherReport(raw, 'fr').join(' · ');
  assert.match(en, /wind 270° at 12 kt, gusts 20 kt/);
  assert.match(en, /light rain showers/);
  assert.match(en, /broken cloud · 2,500 ft AGL/);
  assert.match(en, /dew point -2 °C/);
  assert.match(fr, /vent 270° à 12 kt, rafales 20 kt/);
  assert.match(fr, /faibles averses de pluie/);
  assert.match(fr, /couvert|nuages fragmentés/);
  assert.match(fr, /point de rosée -2 °C/);
});

test('ADS-B registration is validated and fresh position fields are normalized', async () => {
  assert.equal(adsbRegistrationUrl('g-kels'), 'https://api.adsb.lol/v2/reg/G-KELS');
  assert.throws(() => adsbRegistrationUrl('bad registration'), /Invalid/);
  const aircraft = await fetchIncomingAircraft('G-KELS', async (url) => {
    assert.equal(url, 'https://api.adsb.lol/v2/reg/G-KELS');
    return response(200, { ac: [{ r: 'G-KELS', flight: 'BAW123  ', t: 'B738', lat: 51.47, lon: -0.45, alt_baro: 35_000, gs: 452, track: 83, seen_pos: 2 }] });
  }, 1234);
  assert.deepEqual(aircraft, {
    registration: 'G-KELS', callsign: 'BAW123', type: 'B738', latitude: 51.47, longitude: -0.45,
    altitudeFt: 35_000, groundSpeedKt: 452, trackDeg: 83, positionAgeSeconds: 2, fetchedAt: 1234,
  });
});

test('ADS-B empty and rate-limited responses are handled', async () => {
  assert.equal(await fetchIncomingAircraft('N123AB', async () => response(204, null)), null);
  await assert.rejects(() => fetchIncomingAircraft('N123AB', async () => response(429, null)), /limit/);
  const onGround = await fetchIncomingAircraft('N123AB', async () => response(200, { ac: [{ r: 'N123AB', lat: 1, lon: 2, alt_baro: 'ground' }] }));
  assert.equal(onGround?.altitudeFt, null);
});
