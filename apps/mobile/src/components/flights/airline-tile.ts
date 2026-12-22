/** Colours of the small tile that stands in for an airline without a bundled logo. */

function parseHex(color: string | null): [number, number, number] {
  const hex = color?.trim().replace(/^#/, '') ?? '';
  if (/^[\da-f]{3}$/i.test(hex)) return [...hex].map((c) => Number.parseInt(c + c, 16)) as [number, number, number];
  if (/^[\da-f]{6}$/i.test(hex)) {
    return [Number.parseInt(hex.slice(0, 2), 16), Number.parseInt(hex.slice(2, 4), 16), Number.parseInt(hex.slice(4, 6), 16)];
  }
  return [71, 85, 105];
}

function luminance([r, g, b]: [number, number, number]): number {
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Darken unusually bright brand colours until white code text meets WCAG AA contrast. */
export function whiteTextColor(color: string | null): string {
  const rgb = parseHex(color);
  while (luminance(rgb) > 0.183) {
    rgb[0] = Math.round(rgb[0] * 0.9);
    rgb[1] = Math.round(rgb[1] * 0.9);
    rgb[2] = Math.round(rgb[2] * 0.9);
  }
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
