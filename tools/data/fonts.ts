/**
 * Label fonts bundled with the app (Noto Sans, SIL OFL 1.1, from protomaps/basemaps-assets).
 * `id` is the folder name and the fontstack name used in our style: no spaces, so MapLibre's
 * percent-encoding of `{fontstack}` cannot break local file:// URLs.
 * Keep in sync with apps/mobile/src/map/fonts.ts (which `require`s each file).
 */
export const FONT_STACKS = [
  { id: 'noto-sans-regular', name: 'Noto Sans Regular' },
  { id: 'noto-sans-medium', name: 'Noto Sans Medium' },
  { id: 'noto-sans-italic', name: 'Noto Sans Italic' },
] as const;

/** Latin, Latin Extended, Greek, Cyrillic and general punctuation. */
export const FONT_RANGES = ['0-255', '256-511', '512-767', '768-1023', '1024-1279', '8192-8447'] as const;
