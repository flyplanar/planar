import type { LayerSpecification, StyleSpecification } from '@maplibre/maplibre-react-native';
import { layers } from '@protomaps/basemaps';
import type { Scheme } from '@/theme/tokens';
import { basemapFlavor } from './flavor';
import { FONT_STACK_BY_NAME } from './fonts';
import { DETAIL_MIN_ZOOM, DETAIL_SOURCE, DETAIL_TILES_URL, detailLayers, WORLD_MAX_ZOOM } from './detail-style';
import type { OfflineMap } from './offline-assets';

export const BASEMAP_SOURCE = 'protomaps';
export const CORRIDOR_SOURCE = 'corridor';
const ATTRIBUTION = '© OpenStreetMap contributors · Protomaps';

/**
 * Replace Protomaps fontstack names by our bundled, space-free ids (see fonts.ts), anywhere in a
 * value: `text-font` itself, and the per-section `{ "text-font": … }` overrides that
 * @protomaps/basemaps puts inside `format` expressions in `text-field`.
 */
export function remapFonts(value: unknown): unknown {
  if (typeof value === 'string') return FONT_STACK_BY_NAME[value] ?? value;
  if (Array.isArray(value)) return value.map(remapFonts);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, remapFonts(v)]));
  }
  return value;
}

export interface StylePacks {
  /** pmtiles:// URL of the downloaded world pack (z0–6), replacing the bundled z0–5 map. */
  world?: string | null;
  /** pmtiles:// URL of a flight's corridor pack (z7–10). */
  corridor?: string | null;
  /** Online: read the detailed map over the network once zoomed in. */
  detail?: boolean;
}

/** Corridor tiles only exist from this zoom: below it the world map is enough. */
export const CORRIDOR_MIN_ZOOM = 7;

function basemapLayers(source: string, scheme: Scheme, lang: string): LayerSpecification[] {
  const kept: LayerSpecification[] = [];
  for (const layer of layers(source, basemapFlavor(scheme), { lang })) {
    if (layer.type === 'symbol') {
      // The basemap style normally relies on its remote sprite for POI symbols. Keep the offline
      // map self-contained by drawing a small native circle for the same filtered POI features.
      if (layer['source-layer'] === 'pois') {
        kept.push({
          id: `${source}-poi-markers`,
          type: 'circle',
          source,
          'source-layer': 'pois',
          ...(layer.filter ? { filter: layer.filter } : {}),
          paint: {
            'circle-radius': 2.5,
            'circle-color': scheme === 'dark' ? '#f4cc63' : '#2e6f95',
            'circle-stroke-color': scheme === 'dark' ? '#171a20' : '#ffffff',
            'circle-stroke-width': 1,
          },
        } as LayerSpecification);
      }
      const layout = { ...(layer.layout ?? {}) } as Record<string, unknown>;
      // No sprite is bundled yet: icon-only labels go, text and the POI circles above remain.
      if (layout['icon-image'] !== undefined) {
        if (layout['text-field'] === undefined) continue;
        delete layout['icon-image'];
      }
      kept.push({ ...layer, layout: remapFonts(layout) } as LayerSpecification);
    } else {
      kept.push(layer as LayerSpecification);
    }
  }
  return kept;
}

/**
 * Offline style with up to three Protomaps sources: the world (bundled z0–5, or the downloaded
 * z0–6 pack, overzoomed beyond) and a flight corridor (z7–10) drawn over it. Outside the corridor
 * the world map stays visible; symbol collisions hide labels duplicated by both sources. Online,
 * the detailed map takes over once zoomed in.
 */
export function buildBasemapStyle(map: OfflineMap, scheme: Scheme, lang: string, packs: StylePacks = {}): StyleSpecification {
  const world = basemapLayers(BASEMAP_SOURCE, scheme, lang);
  const isSymbol = (l: LayerSpecification) => l.type === 'symbol';
  const sources: StyleSpecification['sources'] = {
    [BASEMAP_SOURCE]: { type: 'vector', url: packs.world ?? map.worldUrl, attribution: ATTRIBUTION },
  };
  let ordered = world;
  if (packs.corridor) {
    sources[CORRIDOR_SOURCE] = { type: 'vector', url: packs.corridor, attribution: ATTRIBUTION };
    const corridor = basemapLayers(CORRIDOR_SOURCE, scheme, lang)
      .filter((l) => l.type !== 'background')
      .map((l) => ({ ...l, id: `${CORRIDOR_SOURCE}-${l.id}`, minzoom: Math.max(l.minzoom ?? 0, CORRIDOR_MIN_ZOOM) }) as LayerSpecification);
    ordered = [
      ...world.filter((l) => !isSymbol(l)),
      ...corridor.filter((l) => !isSymbol(l)),
      ...world.filter(isSymbol),
      ...corridor.filter(isSymbol),
    ];
  }
  if (packs.detail) {
    sources[DETAIL_SOURCE] = { type: 'vector', url: DETAIL_TILES_URL };
    const { background, earth } = basemapFlavor(scheme);
    const detail = detailLayers(basemapFlavor(scheme), lang);
    const until = (l: LayerSpecification, zoom: number) => ({ ...l, maxzoom: Math.min(l.maxzoom ?? 24, zoom) }) as LayerSpecification;
    ordered = [
      // Land everywhere under the detailed map, which only draws the water.
      ...ordered
        .filter((l) => !isSymbol(l) && (l.minzoom ?? 0) < WORLD_MAX_ZOOM)
        .map((l) =>
          l.type === 'background'
            ? ({ ...l, paint: { ...l.paint, 'background-color': ['step', ['zoom'], background, WORLD_MAX_ZOOM, earth] } } as LayerSpecification)
            : until(l, WORLD_MAX_ZOOM),
        ),
      ...detail.filter((l) => !isSymbol(l)),
      ...ordered.filter(isSymbol).filter((l) => (l.minzoom ?? 0) < DETAIL_MIN_ZOOM).map((l) => until(l, DETAIL_MIN_ZOOM)),
      ...detail.filter(isSymbol),
    ];
  }
  return { version: 8, glyphs: map.glyphsUrl, sources, layers: ordered };
}
