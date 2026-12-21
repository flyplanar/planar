import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { zlibSync } from 'fflate';
import {
  aglForTrackPoint,
  radioAltitudeFeet,
  decodePng,
  decodeTerrariumPng,
  estimateTerrainPackBytes,
  sampleTerrainElevation,
  selectTerrainTiles,
  terrariumElevation,
  type TerrainTile,
} from './terrain.ts';

const realTile = new Uint8Array(readFileSync(new URL('./fixtures/terrarium-z8-128-85.png', import.meta.url)));

test('decodes PNG scanline filters from a real AWS z8 tile fixture', () => {
  const png = decodePng(realTile);
  assert.equal(png.width, 256);
  assert.equal(png.height, 256);
  assert.equal(png.channels, 3);
  const tile = decodeTerrariumPng(realTile, 8, 128, 85);
  assert.equal(tile.elevationM.length, 256 * 256);
  assert.ok(tile.elevationM.every(Number.isFinite));
});

test('decodes all five PNG row filters for RGB images', () => {
  const sourceRows = [
    [1, 11, 21, 31, 41, 51, 61, 71, 81],
    [8, 18, 28, 38, 48, 58, 68, 78, 88],
    [15, 25, 35, 45, 55, 65, 75, 85, 95],
    [22, 32, 42, 52, 62, 72, 82, 92, 102],
    [29, 39, 49, 59, 69, 79, 89, 99, 109],
  ].map((row) => Uint8Array.from(row));
  const png = decodePng(makePng(sourceRows));
  assert.deepEqual([...png.pixels], sourceRows.flatMap((row) => [...row]));
});

test('decodes terrarium RGB values to metres', () => {
  assert.equal(terrariumElevation(137, 219, 68), 2523.265625);
  assert.equal(terrariumElevation(128, 0, 0), 0);
  assert.equal(terrariumElevation(0, 0, 0), -32_768);
});

test('bilinearly interpolates neighbouring terrain pixels', () => {
  const tile = blankTile(0, 0, 0, 0);
  tile.elevationM[127 * 256 + 127] = 0;
  tile.elevationM[127 * 256 + 128] = 10;
  tile.elevationM[128 * 256 + 127] = 20;
  tile.elevationM[128 * 256 + 128] = 30;
  assert.equal(sampleTerrainElevation(0, 0, () => tile, 0), 15);
});

test('selects unique z8 tiles along a flight corridor', () => {
  const selected = selectTerrainTiles([
    { lat: 48.8566, lon: 2.3522 },
    { lat: 40.6413, lon: -73.7781 },
  ]);
  assert.ok(selected.length > 10);
  assert.ok(selected.every(({ z, x, y }) => z === 8 && x >= 0 && x < 256 && y >= 0 && y < 256));
  assert.equal(new Set(selected.map(({ x, y }) => `${x}/${y}`)).size, selected.length);
});

test('estimates compressed terrain size before downloading', () => {
  assert.equal(estimateTerrainPackBytes(0), 0);
  assert.equal(estimateTerrainPackBytes(2), 2 * 200 * 1024 + 1024 + 2 * 32);
  assert.ok(estimateTerrainPackBytes(300) < 64 * 1024 * 1024);
  assert.ok(estimateTerrainPackBytes(328) > 64 * 1024 * 1024);
  assert.throws(() => estimateTerrainPackBytes(-1), RangeError);
});

test('calculates AGL only from compatible vertical datums', () => {
  const point = { lat: 45, lon: 7, altGnssM: 120, altMslM: 80 };
  assert.equal(aglForTrackPoint(point, 30), 50);
  assert.equal(aglForTrackPoint({ ...point, altMslM: null }, 30, 40), 50);
  assert.equal(aglForTrackPoint({ ...point, altMslM: null }, 30), null);
  assert.equal(aglForTrackPoint(point, null), null);
});

test('calculates AGL for a synthetic approach fix using its ellipsoid-to-MSL offset', () => {
  const geoidUndulationM = 47;
  const approachFix = {
    lat: 40.64,
    lon: -73.78,
    altGnssM: 2_310,
    altMslM: 2_263,
  };
  const terrainMslM = 310;
  assert.equal(aglForTrackPoint(approachFix, terrainMslM, geoidUndulationM), 1_953);
  assert.equal(aglForTrackPoint({ ...approachFix, altMslM: null }, terrainMslM), null);
});

test('samples terrain and calculates AGL along a synthetic JFK final-approach fixture', () => {
  const approach = [
    { lat: 40.8, lon: -74.2, altGnssM: 2_647, altMslM: 2_600 },
    { lat: 40.7, lon: -73.9, altGnssM: 847, altMslM: 800 },
    { lat: 40.6413, lon: -73.7781, altGnssM: 107, altMslM: 60 },
  ];
  const terrain = blankTile(8, 0, 0, 4);
  const agl = approach.map((point) => {
    const terrainMslM = sampleTerrainElevation(point.lat, point.lon, () => terrain);
    return aglForTrackPoint(point, terrainMslM);
  });

  assert.deepEqual(agl, [2_596, 796, 56]);
  assert.equal(radioAltitudeFeet(agl.at(-1)!), 184);
});

test('radio altitude is rounded in feet below 2,500 ft and clamped at the ground', () => {
  assert.equal(radioAltitudeFeet(100), 328);
  assert.equal(radioAltitudeFeet(0), 0);
  assert.equal(radioAltitudeFeet(-10), 0);
  assert.equal(radioAltitudeFeet(762), null);
  assert.equal(radioAltitudeFeet(null), null);
});

test('samples an actual Terrarium tile at its geographic centre', () => {
  const tile = decodeTerrariumPng(realTile, 8, 128, 85);
  const lon = ((128 + 0.5) / 256) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (85 + 0.5)) / 256))) * 180) / Math.PI;
  const sampled = sampleTerrainElevation(lat, lon, (z, x, y) => (z === 8 && x === 128 && y === 85 ? tile : null));
  assert.ok(sampled !== null && Number.isFinite(sampled));
});

function blankTile(z: number, x: number, y: number, value: number): TerrainTile {
  return { z, x, y, width: 256, height: 256, elevationM: new Float32Array(256 * 256).fill(value) };
}

function makePng(rows: Uint8Array[]): Uint8Array {
  const stride = rows[0]!.length;
  const channels = 3;
  const scanlines = new Uint8Array(rows.length * (stride + 1));
  for (let y = 0; y < rows.length; y++) {
    const filter = y;
    scanlines[y * (stride + 1)] = filter;
    for (let x = 0; x < stride; x++) {
      const current = rows[y]![x]!;
      const left = x >= channels ? rows[y]![x - channels]! : 0;
      const above = y > 0 ? rows[y - 1]![x]! : 0;
      const upperLeft = y > 0 && x >= channels ? rows[y - 1]![x - channels]! : 0;
      const predictor = filter === 0
        ? 0
        : filter === 1
          ? left
          : filter === 2
            ? above
            : filter === 3
              ? Math.floor((left + above) / 2)
              : testPaeth(left, above, upperLeft);
      scanlines[y * (stride + 1) + x + 1] = (current - predictor + 256) & 0xff;
    }
  }
  const ihdr = new Uint8Array(13);
  writeUint32(ihdr, 0, stride / channels);
  writeUint32(ihdr, 4, rows.length);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return join([
    Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlibSync(scanlines)),
    chunk('IEND', new Uint8Array()),
  ]);
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  writeUint32(out, 0, data.length);
  out.set([...type].map((c) => c.charCodeAt(0)), 4);
  out.set(data, 8);
  return out;
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function writeUint32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = Math.floor(value / 0x1000000) & 0xff;
  bytes[offset + 1] = (value >>> 16) & 0xff;
  bytes[offset + 2] = (value >>> 8) & 0xff;
  bytes[offset + 3] = value & 0xff;
}

function testPaeth(left: number, above: number, upperLeft: number): number {
  const predictor = left + above - upperLeft;
  const dl = Math.abs(predictor - left);
  const da = Math.abs(predictor - above);
  const dul = Math.abs(predictor - upperLeft);
  return dl <= da && dl <= dul ? left : da <= dul ? above : upperLeft;
}
