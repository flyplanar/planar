import type { LayerSpecification, StyleSpecification } from '@maplibre/maplibre-react-native';
import { layers, namedFlavor } from '@protomaps/basemaps';
import type { Scheme } from '@/theme/tokens';
import { FONT_STACK_BY_NAME } from './fonts';
import type { OfflineMap } from './offline-assets';

export const BASEMAP_SOURCE = 'protomaps';
const ATTRIBUTION = '© OpenStreetMap contributors · Protomaps';

/** Replace Protomaps fontstack names by our bundled, space-free ids (see fonts.ts). */
function remapFonts(value: unknown): unknown {
  if (typeof value === 'string') return FONT_STACK_BY_NAME[value] ?? value;
  if (Array.isArray(value)) return value.map(remapFonts);
  return value;
}

/**
 * Offline basemap style. No sprite is bundled yet, so icon layers (POIs, shields) are dropped;
 * text-only labels are kept.
 */
export function buildBasemapStyle(map: OfflineMap, scheme: Scheme, lang: string): StyleSpecification {
  const base = layers(BASEMAP_SOURCE, namedFlavor(scheme === 'dark' ? 'dark' : 'light'), { lang });
  const kept: LayerSpecification[] = [];
  for (const layer of base) {
    if (layer.type === 'symbol') {
      const layout = { ...(layer.layout ?? {}) } as Record<string, unknown>;
      if (layout['icon-image'] !== undefined) {
        if (layout['text-field'] === undefined) continue;
        delete layout['icon-image'];
      }
      if (layout['text-font'] !== undefined) layout['text-font'] = remapFonts(layout['text-font']);
      kept.push({ ...layer, layout } as LayerSpecification);
    } else {
      kept.push(layer);
    }
  }
  return {
    version: 8,
    glyphs: map.glyphsUrl,
    sources: {
      [BASEMAP_SOURCE]: { type: 'vector', url: map.worldUrl, attribution: ATTRIBUTION },
    },
    layers: kept,
  };
}
