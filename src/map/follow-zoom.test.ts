import assert from 'node:assert/strict';
import { test } from 'node:test';
import { followZoom } from './follow-zoom.ts';

const OPO = { lat: 41.2481, lon: -8.6814 };
const NCE = { lat: 43.6584, lon: 7.2159 };
const ends = [OPO, NCE];
const HALF = 150;
/** Point at a fraction of the way; a straight line is close enough here. */
const at = (f: number) => ({ lat: OPO.lat + (NCE.lat - OPO.lat) * f, lon: OPO.lon + (NCE.lon - OPO.lon) * f });

test('close on the airport while taxiing, wide in cruise', () => {
  assert.ok(followZoom(OPO, 8, ends, HALF) > 12.5);
  assert.equal(followZoom(at(0.5), 240, ends, HALF), 5.5);
});

test('zooms out steadily after take-off and in again before landing', () => {
  const out = [0, 0.005, 0.02, 0.05, 0.1].map((f) => followZoom(at(f), 120, ends, HALF));
  const back = [0.9, 0.95, 0.98, 0.995, 1].map((f) => followZoom(at(f), 120, ends, HALF));
  for (let i = 1; i < out.length; i++) {
    assert.ok(out[i]! < out[i - 1]!);
    assert.ok(back[i]! > back[i - 1]!);
  }
});

test('the airport stays in sight during the climb', () => {
  const here = at(0.05);
  const metresPerPt = (78_271.517 * Math.cos((here.lat * Math.PI) / 180)) / 2 ** followZoom(here, 150, ends, HALF);
  const kmFromOpo = 67; // 5 % of the 1,329 km
  assert.ok((kmFromOpo * 1000) / metresPerPt < HALF);
});

test('close after landing away from the planned airports', () => {
  assert.ok(followZoom(at(0.5), 6, ends, HALF) > 12.5);
});

test('without a flight the speed decides, and nothing known means the cruise view', () => {
  assert.ok(followZoom(OPO, 5, [], HALF) > 12.5);
  assert.equal(followZoom(OPO, 240, [], HALF), 5.5);
  assert.equal(followZoom(OPO, null, [], HALF), 5.5);
});
