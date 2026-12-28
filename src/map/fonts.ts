/**
 * Label glyphs bundled with the app. Generated files (git-ignored) come from
 * tools/data/build-world-map.ts; keep this list in sync with tools/data/fonts.ts.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
export const FONT_STACK_IDS = ['noto-sans-regular', 'noto-sans-medium', 'noto-sans-italic'] as const;
export type FontStackId = (typeof FONT_STACK_IDS)[number];

/** Fontstack names used by @protomaps/basemaps → our space-free ids. */
export const FONT_STACK_BY_NAME: Record<string, FontStackId> = {
  'Noto Sans Regular': 'noto-sans-regular',
  'Noto Sans Medium': 'noto-sans-medium',
  'Noto Sans Italic': 'noto-sans-italic',
  // Not bundled (Devanagari script): fall back to the regular face so the label still renders.
  'Noto Sans Devanagari Regular v1': 'noto-sans-regular',
};

export const GLYPH_FILES: { stack: FontStackId; range: string; asset: number }[] = [
  { stack: 'noto-sans-regular', range: '0-255', asset: require('../../assets/map/fonts/noto-sans-regular/0-255.pbf') },
  { stack: 'noto-sans-regular', range: '256-511', asset: require('../../assets/map/fonts/noto-sans-regular/256-511.pbf') },
  { stack: 'noto-sans-regular', range: '512-767', asset: require('../../assets/map/fonts/noto-sans-regular/512-767.pbf') },
  { stack: 'noto-sans-regular', range: '768-1023', asset: require('../../assets/map/fonts/noto-sans-regular/768-1023.pbf') },
  { stack: 'noto-sans-regular', range: '1024-1279', asset: require('../../assets/map/fonts/noto-sans-regular/1024-1279.pbf') },
  { stack: 'noto-sans-regular', range: '8192-8447', asset: require('../../assets/map/fonts/noto-sans-regular/8192-8447.pbf') },
  { stack: 'noto-sans-medium', range: '0-255', asset: require('../../assets/map/fonts/noto-sans-medium/0-255.pbf') },
  { stack: 'noto-sans-medium', range: '256-511', asset: require('../../assets/map/fonts/noto-sans-medium/256-511.pbf') },
  { stack: 'noto-sans-medium', range: '512-767', asset: require('../../assets/map/fonts/noto-sans-medium/512-767.pbf') },
  { stack: 'noto-sans-medium', range: '768-1023', asset: require('../../assets/map/fonts/noto-sans-medium/768-1023.pbf') },
  { stack: 'noto-sans-medium', range: '1024-1279', asset: require('../../assets/map/fonts/noto-sans-medium/1024-1279.pbf') },
  { stack: 'noto-sans-medium', range: '8192-8447', asset: require('../../assets/map/fonts/noto-sans-medium/8192-8447.pbf') },
  { stack: 'noto-sans-italic', range: '0-255', asset: require('../../assets/map/fonts/noto-sans-italic/0-255.pbf') },
  { stack: 'noto-sans-italic', range: '256-511', asset: require('../../assets/map/fonts/noto-sans-italic/256-511.pbf') },
  { stack: 'noto-sans-italic', range: '512-767', asset: require('../../assets/map/fonts/noto-sans-italic/512-767.pbf') },
  { stack: 'noto-sans-italic', range: '768-1023', asset: require('../../assets/map/fonts/noto-sans-italic/768-1023.pbf') },
  { stack: 'noto-sans-italic', range: '1024-1279', asset: require('../../assets/map/fonts/noto-sans-italic/1024-1279.pbf') },
  { stack: 'noto-sans-italic', range: '8192-8447', asset: require('../../assets/map/fonts/noto-sans-italic/8192-8447.pbf') },
];

export const WORLD_MAP_ASSET: number = require('../../assets/map/world.pmtiles');
