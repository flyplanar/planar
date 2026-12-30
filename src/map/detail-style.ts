import type { LayerSpecification } from '@maplibre/maplibre-react-native';
import type { Flavor } from '@protomaps/basemaps';

/**
 * Detailed map read online once zoomed in: streets, buildings and airports down to the gates.
 * OpenFreeMap serves OpenStreetMap data in the OpenMapTiles schema, free of charge and without a key.
 */
export const DETAIL_SOURCE = 'detail';
export const DETAIL_TILES_URL = 'https://tiles.openfreemap.org/planet';
/** The detailed map starts here, over the offline world map… */
export const DETAIL_MIN_ZOOM = 8;
/** …which stops here: enlarged this far, its coasts no longer match. */
export const WORLD_MAX_ZOOM = 9;
/** Tiles stop at zoom 14 and stay sharp beyond, being vectors. */
export const DETAIL_MAX_ZOOM = 19;

const REGULAR = ['noto-sans-regular'];
const MEDIUM = ['noto-sans-medium'];
const ITALIC = ['noto-sans-italic'];

const classIs = (...classes: string[]) => ['in', ['get', 'class'], ['literal', classes]];
/** Line width doubling with each zoom level, so that it keeps its size on the ground. */
const width = (...stops: number[]) => ['interpolate', ['exponential', 1.6], ['zoom'], ...stops];

/** Layers of the detailed map, in the colours of the offline one. */
export function detailLayers(flavor: Flavor, lang: string): LayerSpecification[] {
  // Only Latin, Greek and Cyrillic glyphs are bundled: `name:latin` comes before the local name.
  const name = ['coalesce', ['get', `name:${lang}`], ['get', 'name:latin'], ['get', 'name']];
  const fill = (id: string, layer: string, color: string, filter?: unknown, minzoom = DETAIL_MIN_ZOOM) => ({
    id,
    type: 'fill',
    'source-layer': layer,
    minzoom,
    filter: ['all', ['==', ['geometry-type'], 'Polygon'], ...(filter ? [filter] : [])],
    paint: { 'fill-color': color },
  });
  const line = (id: string, layer: string, color: string, lineWidth: unknown, filter?: unknown, minzoom = DETAIL_MIN_ZOOM) => ({
    id,
    type: 'line',
    'source-layer': layer,
    minzoom,
    filter: ['all', ['==', ['geometry-type'], 'LineString'], ...(filter ? [filter] : [])],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': lineWidth },
  });
  const label = (id: string, layer: string, color: string, halo: string, layout: object, filter?: unknown, minzoom = DETAIL_MIN_ZOOM) => ({
    id,
    type: 'symbol',
    'source-layer': layer,
    minzoom,
    ...(filter ? { filter } : {}),
    layout: { 'text-field': name, 'text-font': REGULAR, 'text-size': 12, 'text-max-width': 8, ...layout },
    paint: { 'text-color': color, 'text-halo-color': halo, 'text-halo-width': 1.2 },
  });

  const layers = [
    fill('landcover-farmland', 'landcover', flavor.landcover?.farmland ?? flavor.earth, classIs('farmland')),
    fill('landcover-grass', 'landcover', flavor.park_a, classIs('grass', 'wetland')),
    fill('landcover-wood', 'landcover', flavor.wood_a, classIs('wood')),
    fill('landcover-sand', 'landcover', flavor.sand, classIs('sand')),
    fill('landcover-ice', 'landcover', flavor.glacier, classIs('ice')),
    fill('landuse-town', 'landuse', flavor.landcover?.urban_area ?? flavor.earth, classIs('residential', 'suburb', 'neighbourhood', 'commercial', 'retail')),
    fill('landuse-industrial', 'landuse', flavor.industrial, classIs('industrial', 'railway', 'quarry')),
    fill('landuse-hospital', 'landuse', flavor.hospital, classIs('hospital')),
    fill('landuse-school', 'landuse', flavor.school, classIs('school', 'university', 'college')),
    fill('aerodrome', 'aeroway', flavor.aerodrome, classIs('aerodrome', 'heliport'), 10),
    fill('water', 'water', flavor.water, ['!=', ['get', 'brunnel'], 'tunnel']),
    line('waterway', 'waterway', flavor.water, width(8, 0.5, 14, 3, 19, 20), ['!=', ['get', 'brunnel'], 'tunnel']),
    line('boundary', 'boundary', flavor.boundaries, 1, ['all', ['<=', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]]),

    fill('apron', 'aeroway', flavor.pedestrian, classIs('apron'), 11),
    fill('taxiway-area', 'aeroway', flavor.runway, classIs('taxiway', 'taxilane'), 11),
    fill('runway-area', 'aeroway', flavor.runway, classIs('runway', 'helipad'), 10),
    line('taxiway', 'aeroway', flavor.runway, width(11, 0.6, 14, 4, 19, 60), classIs('taxiway', 'taxilane'), 11),
    line('runway', 'aeroway', flavor.runway, width(10, 1.5, 14, 11, 19, 180), classIs('runway'), 10),

    line('road-path', 'transportation', flavor.other, width(14, 0.6, 19, 6), classIs('path', 'track'), 14),
    line('road-service', 'transportation', flavor.minor_service, width(13, 0.6, 19, 14), classIs('service'), 13),
    line('road-minor', 'transportation', flavor.minor_a, width(12, 0.6, 14, 2.5, 19, 34), classIs('minor', 'busway'), 12),
    line('road-medium', 'transportation', flavor.major, width(9, 0.5, 14, 4, 19, 44), classIs('secondary', 'tertiary'), 9),
    line('road-major', 'transportation', flavor.major, width(8, 0.8, 14, 5.5, 19, 56), classIs('primary', 'trunk')),
    line('road-motorway', 'transportation', flavor.highway, width(8, 1.2, 14, 7, 19, 70), classIs('motorway')),
    line('rail', 'transportation', flavor.railway, width(10, 0.5, 14, 1.2, 19, 4), classIs('rail', 'transit'), 10),
    fill('building', 'building', flavor.buildings, undefined, 13),

    label('water-name', 'water_name', flavor.ocean_label, flavor.water, { 'text-font': ITALIC }, undefined, 9),
    label('road-name', 'transportation_name', flavor.roads_label_minor, flavor.roads_label_minor_halo, { 'symbol-placement': 'line', 'text-size': 11 }, classIs('minor', 'service', 'tertiary'), 15),
    label('road-major-name', 'transportation_name', flavor.roads_label_major, flavor.roads_label_major_halo, { 'symbol-placement': 'line', 'text-size': 11.5 }, classIs('motorway', 'trunk', 'primary', 'secondary'), 13),
    label('place-local', 'place', flavor.subplace_label, flavor.subplace_label_halo, { 'text-size': 12, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] }, classIs('village', 'hamlet', 'suburb', 'quarter', 'neighbourhood'), 11),
    label('place-town', 'place', flavor.city_label, flavor.city_label_halo, { 'text-size': 13, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] }, classIs('town')),
    label('place-city', 'place', flavor.city_label, flavor.city_label_halo, { 'text-font': MEDIUM, 'text-size': 15, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] }, classIs('city')),
    label(
      'airport-name',
      'aerodrome_label',
      flavor.city_label,
      flavor.city_label_halo,
      { 'text-font': MEDIUM, 'text-field': ['concat', name, '\n', ['get', 'iata']] },
      ['all', ['has', 'iata'], ['!=', ['get', 'iata'], '']],
      9,
    ),
    label(
      'gate',
      'aeroway',
      flavor.city_label,
      flavor.city_label_halo,
      { 'text-font': MEDIUM, 'text-field': ['get', 'ref'], 'text-size': 11 },
      ['all', ['==', ['geometry-type'], 'Point'], classIs('gate'), ['has', 'ref']],
      15,
    ),
  ];
  return layers.map((l) => ({ ...l, id: `${DETAIL_SOURCE}-${l.id}`, source: DETAIL_SOURCE }) as unknown as LayerSpecification);
}
