import { unzlibSync } from 'fflate';
import { corridorTileIds } from './corridor.ts';
import { tileIdToZxy } from './tileid.ts';

export const TERRAIN_ZOOM = 8;
export const TERRAIN_TILE_SIZE = 256;
export const TERRAIN_PACK_LIMIT_BYTES = 64 * 1024 * 1024;
/** Upper-bound planning estimate for a 256×256 RGB PNG plus compression and chunk overhead. */
export const TERRAIN_ESTIMATED_TILE_BYTES = 200 * 1024;
const MAX_PNG_PIXELS = 1024 * 1024;
const MAX_MERCATOR_LAT = 85.0511287798066;
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

export interface DecodedPng {
  width: number;
  height: number;
  channels: 3 | 4;
  pixels: Uint8Array;
}

export interface TerrainTile {
  z: number;
  x: number;
  y: number;
  width: number;
  height: number;
  elevationM: Float32Array;
}

export interface TerrainTileCoordinate {
  z: number;
  x: number;
  y: number;
}

/** Decode the non-interlaced, 8-bit RGB/RGBA PNG forms used by Terrain Tiles. */
export function decodePng(bytes: Uint8Array): DecodedPng {
  if (bytes.length < 33 || !PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) {
    throw new Error('invalid PNG signature');
  }

  let offset = PNG_SIGNATURE.length;
  let width = 0;
  let height = 0;
  let channels: 3 | 4 | null = null;
  let sawHeader = false;
  let sawEnd = false;
  const imageData: Uint8Array[] = [];

  while (offset + 12 <= bytes.length) {
    const length = readUint32(bytes, offset);
    const chunkStart = offset + 8;
    const chunkEnd = chunkStart + length;
    if (chunkEnd + 4 > bytes.length) throw new Error('truncated PNG chunk');
    const type = String.fromCharCode(bytes[offset + 4]!, bytes[offset + 5]!, bytes[offset + 6]!, bytes[offset + 7]!);
    const data = bytes.subarray(chunkStart, chunkEnd);

    if (type === 'IHDR') {
      if (sawHeader || length !== 13) throw new Error('invalid PNG header');
      width = readUint32(data, 0);
      height = readUint32(data, 4);
      const bitDepth = data[8];
      const colorType = data[9];
      const compression = data[10];
      const filter = data[11];
      const interlace = data[12];
      if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || compression !== 0 || filter !== 0 || interlace !== 0) {
        throw new Error('unsupported PNG encoding');
      }
      if (!width || !height || width * height > MAX_PNG_PIXELS) throw new Error('PNG dimensions out of range');
      channels = colorType === 2 ? 3 : 4;
      sawHeader = true;
    } else if (type === 'IDAT') {
      if (!sawHeader) throw new Error('PNG image data precedes its header');
      imageData.push(data);
    } else if (type === 'IEND') {
      sawEnd = true;
      break;
    }
    offset = chunkEnd + 4;
  }

  if (!sawHeader || !sawEnd || !channels || imageData.length === 0) throw new Error('incomplete PNG');
  const stride = width * channels;
  const expectedLength = (stride + 1) * height;
  const compressed = concatBytes(imageData);
  const scanlines = unzlibSync(compressed);
  if (scanlines.length !== expectedLength) throw new Error('PNG decompressed size mismatch');

  const pixels = new Uint8Array(stride * height);
  let sourceOffset = 0;
  for (let row = 0; row < height; row++) {
    const filterType = scanlines[sourceOffset++]!;
    const rowStart = row * stride;
    const previousStart = rowStart - stride;
    for (let column = 0; column < stride; column++) {
      const raw = scanlines[sourceOffset++]!;
      const left = column >= channels ? pixels[rowStart + column - channels]! : 0;
      const above = row > 0 ? pixels[previousStart + column]! : 0;
      const upperLeft = row > 0 && column >= channels ? pixels[previousStart + column - channels]! : 0;
      let predictor: number;
      if (filterType === 0) predictor = 0;
      else if (filterType === 1) predictor = left;
      else if (filterType === 2) predictor = above;
      else if (filterType === 3) predictor = Math.floor((left + above) / 2);
      else if (filterType === 4) predictor = paeth(left, above, upperLeft);
      else throw new Error(`unsupported PNG row filter: ${filterType}`);
      pixels[rowStart + column] = (raw + predictor) & 0xff;
    }
  }

  return { width, height, channels, pixels };
}

/** Decode one terrarium PNG tile into metre values. The source uses EPSG:3857 and 256px tiles. */
export function decodeTerrariumPng(bytes: Uint8Array, z: number, x: number, y: number): TerrainTile {
  const png = decodePng(bytes);
  if (png.width !== TERRAIN_TILE_SIZE || png.height !== TERRAIN_TILE_SIZE || png.channels < 3) {
    throw new Error('Terrarium tile must be a 256×256 RGB or RGBA PNG');
  }
  const elevationM = new Float32Array(png.width * png.height);
  for (let pixel = 0, source = 0; pixel < elevationM.length; pixel++, source += png.channels) {
    elevationM[pixel] = terrariumElevation(png.pixels[source]!, png.pixels[source + 1]!, png.pixels[source + 2]!);
  }
  return { z, x, y, width: png.width, height: png.height, elevationM };
}

/** Terrarium packs metres into RGB with a 32,768 m offset and 1/256 m fractions. */
export function terrariumElevation(red: number, green: number, blue: number): number {
  return red * 256 + green + blue / 256 - 32_768;
}

export type TerrainTileLookup = (z: number, x: number, y: number) => TerrainTile | null;

/** Bilinearly sample z/x/y terrain tiles using pixel-centre coordinates. */
export function sampleTerrainElevation(lat: number, lon: number, lookup: TerrainTileLookup, zoom = TERRAIN_ZOOM): number | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isInteger(zoom) || zoom < 0 || zoom > 22) return null;
  const n = 2 ** zoom;
  const worldPixels = n * TERRAIN_TILE_SIZE;
  const clampedLat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
  const wrappedLon = ((lon + 180) % 360 + 360) % 360 - 180;
  const pixelX = ((wrappedLon + 180) / 360) * worldPixels - 0.5;
  const latRad = (clampedLat * Math.PI) / 180;
  const pixelY = ((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * worldPixels - 0.5;
  const x0 = Math.floor(pixelX);
  const y0 = Math.floor(pixelY);
  const fx = pixelX - x0;
  const fy = pixelY - y0;
  const sample = (globalX: number, globalY: number): number | null => {
    const wrappedX = ((globalX % worldPixels) + worldPixels) % worldPixels;
    const boundedY = Math.max(0, Math.min(worldPixels - 1, globalY));
    const tileX = Math.floor(wrappedX / TERRAIN_TILE_SIZE);
    const tileY = Math.floor(boundedY / TERRAIN_TILE_SIZE);
    const tile = lookup(zoom, tileX, tileY);
    if (!tile || tile.width !== TERRAIN_TILE_SIZE || tile.height !== TERRAIN_TILE_SIZE) return null;
    const localX = wrappedX % TERRAIN_TILE_SIZE;
    const localY = boundedY % TERRAIN_TILE_SIZE;
    return tile.elevationM[localY * TERRAIN_TILE_SIZE + localX] ?? null;
  };

  const topLeft = sample(x0, y0);
  const topRight = sample(x0 + 1, y0);
  const bottomLeft = sample(x0, y0 + 1);
  const bottomRight = sample(x0 + 1, y0 + 1);
  if (topLeft === null || topRight === null || bottomLeft === null || bottomRight === null) return null;
  const upper = topLeft + (topRight - topLeft) * fx;
  const lower = bottomLeft + (bottomRight - bottomLeft) * fx;
  return upper + (lower - upper) * fy;
}

/** Select z8 tiles covering the flight path and its requested corridor width. */
export function selectTerrainTiles(
  path: readonly { lat: number; lon: number }[],
  radiusM = 100_000,
  zoom = TERRAIN_ZOOM,
): TerrainTileCoordinate[] {
  if (!path.length || !Number.isFinite(radiusM) || radiusM < 0) throw new RangeError('a valid path and radius are required');
  return corridorTileIds(path, radiusM, zoom)
    .map((id) => {
      const [z, x, y] = tileIdToZxy(id);
      return { z, x, y };
    })
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Conservative PNG size plus index overhead; use actual sizes when enforcing the cap. */
export function estimateTerrainPackBytes(tileCount: number, estimatedBytesPerTile = TERRAIN_ESTIMATED_TILE_BYTES): number {
  if (!Number.isInteger(tileCount) || tileCount < 0 || !Number.isFinite(estimatedBytesPerTile) || estimatedBytesPerTile < 0) {
    throw new RangeError('tile count and estimated tile size must be non-negative');
  }
  return Math.ceil(tileCount * estimatedBytesPerTile + (tileCount ? 1024 + tileCount * 32 : 0));
}

export interface AglTrackPoint {
  lat: number;
  lon: number;
  altGnssM: number | null;
  altMslM?: number | null;
}

/**
 * Return AGL only when the GNSS and terrain elevations share a vertical datum.
 * `geoidUndulationM` is h - H (ellipsoid minus MSL) at the point, if available.
 */
export function aglForTrackPoint(
  point: AglTrackPoint,
  terrainMslM: number | null,
  geoidUndulationM: number | null = null,
): number | null {
  if (terrainMslM === null || !Number.isFinite(terrainMslM)) return null;
  const msl = Number.isFinite(point.altMslM)
    ? point.altMslM!
    : Number.isFinite(point.altGnssM) && Number.isFinite(geoidUndulationM)
      ? point.altGnssM! - geoidUndulationM!
      : null;
  return msl === null ? null : msl - terrainMslM;
}

/** Radio-altitude display value in feet; omitted when the reading is at or above 2,500 ft. */
export function radioAltitudeFeet(aglM: number | null): number | null {
  if (aglM === null || !Number.isFinite(aglM)) return null;
  const feet = Math.max(0, aglM / 0.3048);
  return feet < 2500 ? Math.round(feet) : null;
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! * 0x1000000 + (bytes[offset + 1]! << 16) + (bytes[offset + 2]! << 8) + bytes[offset + 3]!;
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function paeth(left: number, above: number, upperLeft: number): number {
  const predictor = left + above - upperLeft;
  const leftDistance = Math.abs(predictor - left);
  const aboveDistance = Math.abs(predictor - above);
  const upperLeftDistance = Math.abs(predictor - upperLeft);
  if (leftDistance <= aboveDistance && leftDistance <= upperLeftDistance) return left;
  return aboveDistance <= upperLeftDistance ? above : upperLeft;
}
