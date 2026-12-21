import assert from 'node:assert/strict';
import test from 'node:test';
import { adsbRegistrationUrl, fetchIncomingAircraft } from './adsb-position.ts';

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
    altitudeFt: 35_000, groundSpeedKt: 452, trackDeg: 83, positionAgeSeconds: 2, fetchedAt: 1234,
  });
});

test('ADS-B empty and rate-limited responses are handled', async () => {
  assert.equal(await fetchIncomingAircraft('N123AB', async () => response(204, null)), null);
  await assert.rejects(() => fetchIncomingAircraft('N123AB', async () => response(429, null)), /limit/);
  const onGround = await fetchIncomingAircraft('N123AB', async () => response(200, { ac: [{ r: 'N123AB', lat: 1, lon: 2, alt_baro: 'ground' }] }));
  assert.equal(onGround?.altitudeFt, null);
});
