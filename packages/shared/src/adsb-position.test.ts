import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADSB_CORRELATION_MAX_AGE_SECONDS,
  adsbCallsignUrl,
  adsbRegistrationUrl,
  correlateGpsAdsbPosition,
  fetchAircraftByCallsign,
  fetchIncomingAircraft,
  fetchTrackedAircraft,
} from './adsb-position.ts';

const response = (status: number, body: unknown) => ({ status, async json() { return body; } });

test('ADS-B registration is validated and fresh position fields are normalized', async () => {
  assert.equal(adsbRegistrationUrl('g-kels'), 'https://api.adsb.lol/v2/reg/G-KELS');
  assert.throws(() => adsbRegistrationUrl('bad registration'), /Invalid/);
  const aircraft = await fetchIncomingAircraft('G-KELS', async (url) => {
    assert.equal(url, 'https://api.adsb.lol/v2/reg/G-KELS');
    return response(200, { ac: [{ r: 'G-KELS', flight: 'BAW123  ', t: 'B738', lat: 51.47, lon: -0.45, alt_baro: 35_000, gs: 452, track: 83, seen_pos: 2 }] });
  }, 1234);
  assert.deepEqual(aircraft, {
    registration: 'G-KELS', callsign: 'BAW123', type: 'B738', latitude: 51.47, longitude: -0.45,
    altitudeFt: 35_000, groundSpeedKt: 452, trackDeg: 83, onGround: false, verticalRateFpm: null, positionAgeSeconds: 2, fetchedAt: 1234,
  });
});

test('ADS-B empty and rate-limited responses are handled', async () => {
  assert.equal(await fetchIncomingAircraft('N123AB', async () => response(204, null)), null);
  await assert.rejects(() => fetchIncomingAircraft('N123AB', async () => response(429, null)), /limit/);
  const onGround = await fetchIncomingAircraft('N123AB', async () => response(200, { ac: [{ r: 'N123AB', lat: 1, lon: 2, alt_baro: 'ground' }] }));
  assert.equal(onGround?.altitudeFt, null);
});

test('callsign lookups use an exact normalized ICAO callsign match', async () => {
  assert.equal(adsbCallsignUrl('baw123'), 'https://api.adsb.lol/v2/callsign/BAW123');
  assert.throws(() => adsbCallsignUrl('BA 123'), /Invalid/);
  const aircraft = await fetchAircraftByCallsign('BAW123', async (url) => {
    assert.equal(url, 'https://api.adsb.lol/v2/callsign/BAW123');
    return response(200, { ac: [
      { r: 'G-TEST', flight: 'BAW124  ', lat: 51.5, lon: -0.5 },
      { r: 'G-KELS', flight: 'BAW123  ', lat: 51.47, lon: -0.45, seen_pos: 2 },
    ] });
  }, 1234);
  assert.equal(aircraft?.registration, 'G-KELS');
  assert.equal(aircraft?.callsign, 'BAW123');
  assert.equal(aircraft?.positionAgeSeconds, 2);
});

test('registration takes priority and callsign is only used when registration is absent', async () => {
  const calls: string[] = [];
  const get = async (url: string) => {
    calls.push(url);
    return response(url.includes('/reg/') ? 204 : 200, { ac: [{ flight: 'BAW123', lat: 51.47, lon: -0.45 }] });
  };
  assert.equal(await fetchTrackedAircraft({ registration: 'G-KELS', callsign: 'BAW123' }, get), null);
  assert.deepEqual(calls, ['https://api.adsb.lol/v2/reg/G-KELS']);
  await fetchTrackedAircraft({ callsign: 'BAW123' }, get);
  assert.deepEqual(calls, ['https://api.adsb.lol/v2/reg/G-KELS', 'https://api.adsb.lol/v2/callsign/BAW123']);
});

test('GNSS and ADS-B positions are compared separately and marked stale by fix age', () => {
  const now = 1_000_000;
  const correlation = correlateGpsAdsbPosition(
    { lat: 0, lon: 0, t: now - 20_000 },
    { latitude: 0, longitude: 0.1, positionAgeSeconds: 10, fetchedAt: now - 10_000 },
    now,
  );
  assert.ok(Math.abs(correlation.separationM - 11_119.5) < 10);
  assert.equal(correlation.gpsAgeSeconds, 20);
  assert.equal(correlation.adsbAgeSeconds, 20);
  assert.equal(correlation.fresh, true);

  const stale = correlateGpsAdsbPosition(
    { lat: 0, lon: 0, t: now - (ADSB_CORRELATION_MAX_AGE_SECONDS + 1) * 1000 },
    { latitude: 0, longitude: 0, positionAgeSeconds: null, fetchedAt: now - 5_000 },
    now,
  );
  assert.equal(stale.fresh, false);
});

test('ADS-B age keeps advancing after a response is fetched', () => {
  const fetchedAt = 1_000_000;
  const adsb = { latitude: 0, longitude: 0, positionAgeSeconds: 2, fetchedAt };
  const gps = { lat: 0, lon: 0, t: fetchedAt };

  assert.equal(correlateGpsAdsbPosition(gps, adsb, fetchedAt + 80_000).adsbAgeSeconds, 82);
  assert.equal(correlateGpsAdsbPosition(gps, adsb, fetchedAt + 80_000).fresh, true);
  assert.equal(correlateGpsAdsbPosition(gps, adsb, fetchedAt + 100_000).adsbAgeSeconds, 102);
  assert.equal(correlateGpsAdsbPosition(gps, adsb, fetchedAt + 100_000).fresh, false);
});
