/**
 * Geometry and palette of the onboarding flight. `page` runs from 0 (climb at sunrise) through
 * 1 (cruise at noon), 2 (night, seen from space) and 3 (dusk, back near the ground, where the user's own
 * instance stands) to 4 (sunset, on the way home): every element
 * of the sky is a function of it, so the scene follows the finger between pages.
 */
import { Skia, type SkPath } from '@shopify/react-native-skia';

export const PAGES = [0, 1, 2, 3, 4];
export const LAST_PAGE = PAGES.length - 1;

/** Top, middle and bottom of the sky. The bottom stays dark enough for white text. */
export const SKY = [
  ['#FFB24D', '#FF6F61', '#8E2C63'],
  ['#0B4FC4', '#1FB4E8', '#0A4FA8'],
  ['#03060F', '#0B1730', '#152C55'],
  ['#141B47', '#5B3A86', '#1E1A45'],
  ['#3B2A7A', '#E0567A', '#4A1B4F'],
] as const;

export const CLOUD_BACK = ['#FF9E86', '#A9E2FA', '#1C3464', '#4C3F86', '#B4527F'];
export const CLOUD_FRONT = ['#FFD3B0', '#FFFFFF', '#27457F', '#6E5AA6', '#EE8FA0'];

/** Deterministic noise, so the sky is the same at every launch. */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Flat-bottomed cumulus along a baseline, drawn twice so the layer can scroll endlessly. */
export function cloudLayer(tile: number, count: number, size: number, seed: number): SkPath {
  const rnd = random(seed);
  const builder = Skia.PathBuilder.Make();
  const step = tile / count;
  for (let i = 0; i < count; i++) {
    const x = step * (i + 0.15 + rnd() * 0.5);
    const y = rnd() * size * 1.2;
    const width = size * (1.7 + rnd() * 1.3);
    const puffs = 3 + Math.floor(rnd() * 2);
    const bumps: { x: number; r: number }[] = [];
    for (let p = 0; p < puffs; p++) {
      const at = (p + 0.5) / puffs;
      // Taller in the middle, never the same height twice.
      bumps.push({ x: x + width * (0.14 + at * 0.72), r: size * (0.24 + 0.36 * Math.sin(at * Math.PI) + rnd() * 0.1) });
    }
    for (const offset of [0, tile]) {
      const base = size * 0.44;
      builder.addRRect(Skia.RRectXY(Skia.XYWHRect(x + offset, y - base / 2, width, base), base / 2, base / 2));
      for (const bump of bumps) builder.addCircle(bump.x + offset, y + base / 2 - bump.r, bump.r);
    }
  }
  return builder.build();
}

export function starField(width: number, height: number, count: number) {
  const rnd = random(77);
  return Array.from({ length: count }, () => ({ x: rnd() * width, y: rnd() * height }));
}

const svg = (d: string): SkPath => {
  const path = Skia.Path.MakeFromSVGString(d);
  if (!path) throw new Error('invalid onboarding path');
  return path;
};

/** Side view of the plane, nose to the right, in a 124 × 60 box centred on (62, 26). */
export const PLANE = {
  body: svg('M2 21 C3 17 12 15 28 15 L94 15 C107 15 118 20 121 26 C118 32 107 36 93 36 L34 36 C16 36 4 28 2 21 Z'),
  belly: svg('M6 27 C30 32 90 32 119 28 C114 33 106 36 93 36 L34 36 C20 36 11 32 6 27 Z'),
  fin: svg('M10 17 L1 -6 C1 -8 2 -9 4 -9 L14 -9 C16 -9 17 -8 18 -7 L36 15.5 L28 16 Z'),
  tail: svg('M12 21 L-5 15 C-7 14 -6 12 -4 12 L4 12 L28 20 Z'),
  wing: svg('M50 27 L25 50 C24 52 25 53 27 53 L36 53 C38 53 39 52 41 51 L80 28 Z'),
  engine: svg('M52 37 L66 37 C69 37 70 39 70 40.5 C70 42 69 44 66 44 L54 44 C51 44 50 42 50 40.5 C50 39 50 37 52 37 Z'),
  cockpit: svg('M103 18.6 L110 21.6 C111 22.2 111 23 110 23 L102 23 C101 23 100.5 22.5 100.7 21.8 L101.4 19.4 C101.6 18.5 102 18.2 103 18.6 Z'),
  windows: (() => {
    const builder = Skia.PathBuilder.Make();
    for (let x = 36; x <= 92; x += 6) builder.addRRect(Skia.RRectXY(Skia.XYWHRect(x, 20, 2.8, 4), 1.4, 1.4));
    return builder.build();
  })(),
};

export interface CabinWindow {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  centerX: number;
  centerY: number;
}

export function cabinWindow(screenWidth: number, screenHeight: number): CabinWindow {
  const width = Math.min(screenWidth * 0.56, 260, screenHeight * 0.31);
  const height = width * 1.42;
  const centerX = screenWidth / 2;
  const centerY = screenHeight * 0.385;
  return { x: centerX - width / 2, y: centerY - height / 2, width, height, radius: width * 0.46, centerX, centerY };
}
