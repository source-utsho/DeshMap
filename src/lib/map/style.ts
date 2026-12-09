// The basemap style: Protomaps' layers (schema v4) restyled to DeshMap's palette and relabelled.
//
// Labels and fonts — the part that is not obvious:
//   • The tiles carry `name` (the local name; Bangla for places in Bangladesh, with `script` set to
//     "Bengali") and `name:en`. There is no `name:bn` in this extract, but it is asked for first so
//     a later extract that has it just works.
//   • There is no `glyphs` URL and no sprite. MapLibre GL JS 6 then draws every label in the
//     browser, a grapheme cluster at a time, through the browser's own text engine — which is what
//     shapes Bangla conjuncts (ক্ষ, ত্র, ন্দ্র) correctly. A glyph server cannot: it serves one
//     codepoint at a time.
//   • `text-font` names the CSS families the page already loaded through next/font, so the map
//     downloads no font of its own. MapLibre reads the weight out of the first name in the stack
//     ("… Medium" → 500); that first name is not a real family and exists only to say the weight.
//     The engine waits for the real families to load before creating the map.
//   • No icons: place dots are a circle layer, POIs and road shields are left out
//     (docs/DESIGN.md "The map": no POI clutter).
//
// Bangladesh first: the camera always shows a good deal of India, Bhutan and Myanmar around the
// country. Below zoom 8 places abroad are drawn in a quieter ink, at the smallest size, and only
// after every place in Bangladesh has found its room; at the country view only the largest city
// abroad (Kolkata) is named at all, and states abroad wait until zoom 7.

import { layers as protomapsLayers, type Flavor } from '@protomaps/basemaps';
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { Lang } from '../i18n/lang';
import type { Theme } from '../theme';
import { BASEMAP_BBOX, BASEMAP_MAX_ZOOM, BASEMAP_SOURCE, BASEMAP_Z6_BBOX, type BBox } from './config';
import { MAP_PALETTES, type MapPalette } from './palette';

export interface MapFonts {
  /** CSS family of Noto Sans Bengali as loaded by the page. */
  bn: string;
  /** CSS family of Inter as loaded by the page. */
  latin: string;
}

export interface BasemapStyleOptions {
  theme: Theme;
  lang: Lang;
  /** Tile URL template, e.g. "/basemap/bd-20261208/{z}/{x}/{y}.mvt". */
  tiles: string;
  fonts: MapFonts;
}

/** Invisible layers that mark where DeshMap's data goes: areas under the roads, marks over them, both under the labels. */
export const ANCHOR_AREAS = 'dm-anchor-areas';
export const ANCHOR_MARKS = 'dm-anchor-marks';

const MASK_SOURCE = 'dm-extent';
const MASK_LAYER = 'dm-extent-fade';
const MASK_Z6_SOURCE = 'dm-extent-z6';
const MASK_Z6_LAYER = 'dm-extent-fade-z6';
const DOTS_LAYER = 'places_locality_dot';
const CAPITALS_SOURCE = 'dm-division-capitals';
export const LOCALITY_LAYER = 'places_locality';
export const ABROAD_LAYER = 'places_locality_abroad';
export const CAPITALS_LAYER = 'places_locality_capitals';
const CAPITALS_DOTS_LAYER = 'places_locality_capitals_dot';

/**
 * "This place is in Bangladesh", for labels. The tiles do not say which country a place is in, but
 * the script of its local name does: Bangladesh's places are named in Bengali script, the places
 * across the border in Latin (India), Burmese or Tibetan. Checked against the country's outline for
 * every locality and region in the extract's zoom 6–8 tiles (308 names): the script was right for
 * all of them, where a simplified outline misplaced two border towns (Baghmara, Belonia). From
 * zoom 8 villages with only a Latin name appear inside Bangladesh, so it is used below zoom 8 only.
 */
const IN_BANGLADESH: ExpressionSpecification = ['==', ['get', 'script'], 'Bengali'];
const ABROAD_UNTIL_ZOOM = 8;
/** At the country view, the one foreign city still named (Kolkata, rank 14) is a landmark. */
const ABROAD_COUNTRY_VIEW_MIN_RANK = 13;

/**
 * Below zoom 6 the tiles hold only six of the eight division capitals (Sylhet and Mymensingh start
 * at zoom 7), so at the country view Bangladesh is named by these eight instead: the same
 * OpenStreetMap names and positions the zoom-8 tiles give. From zoom 6 the tiles have them all.
 */
const CAPITALS_UNTIL_ZOOM = 6;
/**
 * `labelLeft`: the name goes to the left of the dot first. Chattogram and Sylhet sit at the east
 * edge of a phone's country view, where a name on the right runs off the screen.
 */
export const DIVISION_CAPITALS: { en: string; bn: string; at: [number, number]; rank: number; capital: string; minZoom: number; labelLeft?: boolean }[] = [
  { en: 'Dhaka', bn: 'ঢাকা', at: [90.389, 23.7643], rank: 14, capital: 'yes', minZoom: 4 },
  { en: 'Chattogram', bn: 'চট্টগ্রাম', at: [91.8344, 22.3339], rank: 12, capital: '4', minZoom: 4, labelLeft: true },
  { en: 'Khulna', bn: 'খুলনা', at: [89.5636, 22.817], rank: 12, capital: '4', minZoom: 6 },
  { en: 'Rajshahi', bn: 'রাজশাহী', at: [88.592, 24.3715], rank: 11, capital: '4', minZoom: 6 },
  { en: 'Barishal', bn: 'বরিশাল', at: [90.3708, 22.7046], rank: 10, capital: '4', minZoom: 6 },
  { en: 'Rangpur', bn: 'রংপুর', at: [89.2416, 25.7569], rank: 10, capital: '4', minZoom: 6 },
  { en: 'Sylhet', bn: 'সিলেট', at: [91.8684, 24.8992], rank: 10, capital: '4', minZoom: 7, labelLeft: true },
  { en: 'Mymensingh', bn: 'ময়মনসিংহ', at: [90.4099, 24.7481], rank: 10, capital: '4', minZoom: 7 },
];

function divisionCapitals() {
  return {
    type: 'FeatureCollection' as const,
    features: DIVISION_CAPITALS.map((c) => ({
      type: 'Feature' as const,
      // The same properties the tiles carry, so the label layer's expressions read them unchanged.
      properties: { kind: 'locality', name: c.bn, 'name:en': c.en, script: 'Bengali', population_rank: c.rank, capital: c.capital, min_zoom: c.minZoom, label_left: c.labelLeft === true },
      geometry: { type: 'Point' as const, coordinates: c.at },
    })),
  };
}

/** Not drawn: they need a sprite, or they are clutter. */
const DROPPED = new Set(['address_label', 'roads_oneway', 'roads_shields', 'pois']);

function flavor(p: MapPalette): Flavor {
  return {
    background: p.paper,
    earth: p.paper,
    park_a: p.park,
    park_b: p.park,
    hospital: p.landuse,
    industrial: p.landuse,
    school: p.landuse,
    wood_a: p.forest,
    wood_b: p.forest,
    pedestrian: p.landuse,
    scrub_a: p.grass,
    scrub_b: p.grass,
    glacier: p.paper,
    sand: p.sand,
    beach: p.sand,
    aerodrome: p.landuse,
    runway: p.roadMajor,
    water: p.water,
    zoo: p.park,
    military: p.landuse,

    tunnel_other_casing: p.roadCasing,
    tunnel_minor_casing: p.roadCasing,
    tunnel_link_casing: p.roadCasing,
    tunnel_major_casing: p.roadCasing,
    tunnel_highway_casing: p.roadCasing,
    tunnel_other: p.roadMinor,
    tunnel_minor: p.roadMinor,
    tunnel_link: p.roadMinor,
    tunnel_major: p.roadMajor,
    tunnel_highway: p.roadHighway,

    pier: p.roadMinor,
    buildings: p.buildings,

    minor_service_casing: p.roadCasing,
    minor_casing: p.roadCasing,
    link_casing: p.roadCasing,
    major_casing_late: p.roadCasing,
    highway_casing_late: p.roadCasing,
    other: p.roadMinor,
    minor_service: p.roadMinor,
    minor_a: p.roadMinor,
    minor_b: p.roadMinor,
    link: p.roadMajor,
    major_casing_early: p.roadCasing,
    major: p.roadMajor,
    highway_casing_early: p.roadCasing,
    highway: p.roadHighway,

    railway: p.rail,
    boundaries: p.boundary,

    bridges_other_casing: p.roadCasing,
    bridges_minor_casing: p.roadCasing,
    bridges_link_casing: p.roadCasing,
    bridges_major_casing: p.roadCasing,
    bridges_highway_casing: p.roadCasing,
    bridges_other: p.roadMinor,
    bridges_minor: p.roadMinor,
    bridges_link: p.roadMajor,
    bridges_major: p.roadMajor,
    bridges_highway: p.roadHighway,

    roads_label_minor: p.labelRoad,
    roads_label_minor_halo: p.halo,
    roads_label_major: p.labelRoad,
    roads_label_major_halo: p.halo,
    ocean_label: p.labelWater,
    subplace_label: p.labelSubplace,
    subplace_label_halo: p.halo,
    city_label: p.labelCity,
    city_label_halo: p.halo,
    state_label: p.labelRegion,
    state_label_halo: p.halo,
    country_label: p.labelCountry,

    address_label: p.labelRoad,
    address_label_halo: p.halo,

    landcover: {
      barren: p.paper,
      farmland: p.farmland,
      forest: p.forest,
      glacier: p.paper,
      grassland: p.grass,
      scrub: p.grass,
      urban_area: p.urban,
    },
  };
}

/**
 * Which name a label shows. Bangla: the Bangla name where the map has one, otherwise the English
 * name rather than a third script (Bhutan and Myanmar are named in their own scripts in the tiles).
 * English: the English name, falling back to the local one rather than to nothing.
 */
export function labelExpression(lang: Lang): ExpressionSpecification {
  if (lang === 'bn') {
    return [
      'case',
      ['has', 'name:bn'],
      ['get', 'name:bn'],
      ['==', ['get', 'script'], 'Bengali'],
      ['get', 'name'],
      ['has', 'name:en'],
      ['get', 'name:en'],
      ['coalesce', ['get', 'name'], ''],
    ];
  }
  return ['coalesce', ['get', 'name:en'], ['get', 'name'], ''];
}

type Weight = 'Regular' | 'Medium' | 'Semibold';

/** See the note at the top of this file: the first entry only carries the weight. */
export function fontStack(fonts: MapFonts, weight: Weight): string[] {
  return [`DeshMap ${weight}`, fonts.latin, fonts.bn];
}

/**
 * Bangla is never set below 13px (docs/DESIGN.md "Type"); the same floor is kept in English so the
 * two maps have the same rhythm.
 */
const TEXT_SIZES: Record<string, ExpressionSpecification | number> = {
  water_waterway_label: 13,
  roads_labels_minor: 13,
  roads_labels_major: 13,
  water_label_ocean: ['interpolate', ['linear'], ['zoom'], 5, 13, 10, 15],
  earth_label_islands: 13,
  water_label_lakes: 13,
  places_subplace: ['interpolate', ['linear'], ['zoom'], 11, 13, 14, 14, 18, 18],
  places_region: ['interpolate', ['linear'], ['zoom'], 5, 13, 8, 16],
  places_country: ['interpolate', ['linear'], ['zoom'], 5, ['case', ['>=', ['get', 'population_rank'], 10], 17, 13], 8, 22],
  places_locality: [
    'interpolate',
    ['linear'],
    ['zoom'],
    5,
    ['case', ['>=', ['get', 'population_rank'], 13], 16, 13],
    7,
    ['case', ['>=', ['get', 'population_rank'], 12], 17, ['>=', ['get', 'population_rank'], 10], 14, 13],
    9,
    ['case', ['>=', ['get', 'population_rank'], 11], 19, ['>=', ['get', 'population_rank'], 9], 15, 13],
    12,
    ['case', ['>=', ['get', 'population_rank'], 9], 20, 15],
    15,
    ['case', ['>=', ['get', 'population_rank'], 8], 22, 16],
  ],
};

const LABEL_WEIGHT: Record<string, Weight> = {
  places_country: 'Semibold',
  places_locality: 'Medium',
  places_region: 'Medium',
};

function restyleLabel(layer: LayerSpecification, options: BasemapStyleOptions, palette: MapPalette): LayerSpecification {
  if (layer.type !== 'symbol') return layer;
  const layout: Record<string, unknown> = { ...layer.layout };
  const paint: Record<string, unknown> = { ...layer.paint };

  layout['text-field'] = labelExpression(options.lang);
  layout['text-font'] = fontStack(options.fonts, LABEL_WEIGHT[layer.id] ?? 'Regular');
  if (TEXT_SIZES[layer.id] !== undefined) layout['text-size'] = TEXT_SIZES[layer.id];
  // Letter-spacing tears the headstroke that joins Bangla letters; upper-casing shouts.
  delete layout['text-letter-spacing'];
  delete layout['text-transform'];
  // No sprite is loaded, so no layer may ask for an icon.
  for (const key of Object.keys(layout)) if (key.startsWith('icon-')) delete layout[key];
  paint['text-halo-width'] = 1.5;
  paint['text-halo-blur'] = 0.5;

  if (layer.id === 'places_locality') {
    // The dot under a city name is the circle layer below; at low zoom the name stands beside it.
    layout['text-variable-anchor'] = ['step', ['zoom'], ['literal', ['left', 'right', 'bottom', 'top']], 8, ['literal', ['center']]];
    layout['text-radial-offset'] = 0.45;
  }
  if (layer.id === 'places_region') {
    // Protomaps shows the state's abbreviation at low zoom; a division's name is more use than "DA".
    // States abroad (Tripura, Mizoram, …) wait until the map is close enough to need them.
    // (Protomaps writes this filter in the legacy syntax, which cannot be mixed with expressions.)
    layer = { ...layer, minzoom: 5, filter: ['all', ['==', ['get', 'kind'], 'region'], ['any', ['>=', ['zoom'], 7], IN_BANGLADESH]] } as LayerSpecification;
    paint['text-color'] = palette.labelRegion;
  }
  if (layer.id === 'places_country') {
    paint['text-color'] = ['case', IN_BANGLADESH, palette.labelCountry, palette.labelAbroad];
  }
  if (layer.id === 'places_subplace') layout['text-max-width'] = 8;

  return { ...layer, layout, paint } as LayerSpecification;
}

type SymbolLayer = Extract<LayerSpecification, { type: 'symbol' }>;

/**
 * Protomaps' one locality layer becomes three, top to bottom (the top one places its labels first):
 * the division capitals at the country view, the localities of Bangladesh, the localities abroad.
 */
function localityLayers(restyled: SymbolLayer, options: BasemapStyleOptions, palette: MapPalette): LayerSpecification[] {
  const isLocality: ExpressionSpecification = ['==', ['get', 'kind'], 'locality'];
  const home: SymbolLayer = {
    ...restyled,
    filter: ['all', isLocality, ['any', ['>=', ['zoom'], ABROAD_UNTIL_ZOOM], ['all', ['>=', ['zoom'], CAPITALS_UNTIL_ZOOM], IN_BANGLADESH]]],
  };
  // The same four places for a name as the tiles' localities get, in the order each capital prefers.
  const r = 0.45;
  const nameRight = ['left', [r, 0], 'right', [-r, 0], 'bottom', [0, -r], 'top', [0, r]];
  const nameLeft = ['right', [-r, 0], 'left', [r, 0], 'bottom', [0, -r], 'top', [0, r]];
  const capitalsLayout: Record<string, unknown> = { ...restyled.layout };
  delete capitalsLayout['text-variable-anchor'];
  delete capitalsLayout['text-radial-offset'];
  const capitals = {
    id: CAPITALS_LAYER,
    type: 'symbol',
    source: CAPITALS_SOURCE,
    maxzoom: CAPITALS_UNTIL_ZOOM,
    layout: { ...capitalsLayout, 'text-variable-anchor-offset': ['case', ['==', ['get', 'label_left'], true], ['literal', nameLeft], ['literal', nameRight]] },
    paint: restyled.paint,
  } as SymbolLayer;
  const abroad: SymbolLayer = {
    ...restyled,
    id: ABROAD_LAYER,
    maxzoom: ABROAD_UNTIL_ZOOM,
    filter: ['all', isLocality, ['!', IN_BANGLADESH], ['any', ['>=', ['zoom'], CAPITALS_UNTIL_ZOOM], ['>=', ['get', 'population_rank'], ABROAD_COUNTRY_VIEW_MIN_RANK]]],
    layout: { ...restyled.layout, 'text-size': 13, 'text-font': fontStack(options.fonts, 'Regular') },
    paint: { ...restyled.paint, 'text-color': palette.labelAbroad },
  };
  return [abroad, home, capitals];
}

/**
 * Minor roads, paths and their paper-coloured casings wait until zoom 11 (DESIGN "The map": roads
 * recede). At 9-10, where a district or an upazila is framed, they made a dense white mesh over the
 * place shading, in the same ink and weight as the place outlines, so where one upazila ends and the
 * next begins could not be seen (review round 3: Kapasia and Sreepur on a 1440 px screen).
 */
export const QUIET_ROADS_MINZOOM = 11;
const QUIET_ROAD = /^roads_(?:tunnels_|bridges_)?(?:minor|other|minor_service)(?:_casing)?$/;
// The main roads below the highways (Protomaps' major_road holds Bangladesh's many tertiary roads,
// a mesh of its own at zoom 9-10) fade in over the place shading instead of covering it.
const FADED_ROAD = /^roads_(?:tunnels_|bridges_)?(?:major|link)(?:_casing(?:_early|_late)?)?$/;
export const ROAD_FADE: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 9.5, 0.3, 11.5, 1];

export function quietRoad(layer: LayerSpecification): LayerSpecification {
  if (layer.type !== 'line') return layer;
  if (QUIET_ROAD.test(layer.id) && (layer.minzoom ?? 0) < QUIET_ROADS_MINZOOM) return { ...layer, minzoom: QUIET_ROADS_MINZOOM } as LayerSpecification;
  if (FADED_ROAD.test(layer.id)) return { ...layer, paint: { ...layer.paint, 'line-opacity': ROAD_FADE } } as LayerSpecification;
  return layer;
}

function restyleLine(layer: LayerSpecification, palette: MapPalette): LayerSpecification {
  if (layer.id === 'boundaries_country') {
    return { ...layer, paint: { 'line-color': palette.boundaryCountry, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1, 10, 1.6] } } as LayerSpecification;
  }
  if (layer.id === 'boundaries') {
    return {
      ...layer,
      paint: { 'line-color': palette.boundary, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.6, 10, 0.9], 'line-dasharray': [3, 2] },
    } as LayerSpecification;
  }
  return layer;
}

interface ExtentFade {
  type: 'FeatureCollection';
  features: { type: 'Feature'; properties: { step: number }; geometry: { type: 'Polygon'; coordinates: number[][][] } }[];
}

/** A rectangle with a rectangular hole: everything outside `hole` as far as `outer`. */
function frame(outer: BBox, hole: BBox): number[][][] {
  const [w, s, e, n] = outer;
  const [hw, hs, he, hn] = hole;
  return [
    [
      [w, s],
      [e, s],
      [e, n],
      [w, n],
      [w, s],
    ],
    [
      [hw, hs],
      [hw, hn],
      [he, hn],
      [he, hs],
      [hw, hs],
    ],
  ];
}

const FADE_STEPS = 4;
/** Width of one step of the fade, in degrees: about 2 km at street zooms, 8 km at zoom 6. */
export const FADE_STEP_DEGREES = { detail: 0.02, z6: 0.075 };

/**
 * The extract is a box around Bangladesh, so beyond it the map would stop dead along a tile edge.
 * These nested frames lay paper over the outside and let the last few kilometres inside the box
 * fade into it, like the margin of a printed sheet. Each box is wider than the country by more
 * than the fade, so nothing in Bangladesh is dimmed.
 */
function extentFade(box: BBox, stepDegrees: number): ExtentFade {
  const world: BBox = [-180, -85, 180, 85];
  const [w, s, e, n] = box;
  const features: ExtentFade['features'] = [];
  for (let i = 0; i <= FADE_STEPS; i++) {
    const inset = i * stepDegrees;
    features.push({
      type: 'Feature',
      // Each frame adds the same share of paper; stacked, they reach full cover at the box's edge.
      properties: { step: i },
      geometry: { type: 'Polygon', coordinates: frame(world, [w + inset, s + inset, e - inset, n - inset]) },
    });
  }
  return { type: 'FeatureCollection', features };
}

function ownLayers(palette: MapPalette): { anchorAreas: LayerSpecification; anchorMarks: LayerSpecification; fades: LayerSpecification[]; dots: LayerSpecification[] } {
  const anchor = (id: string): LayerSpecification => ({ id, type: 'background', layout: { visibility: 'none' }, paint: { 'background-opacity': 0 } });
  return {
    anchorAreas: anchor(ANCHOR_AREAS),
    anchorMarks: anchor(ANCHOR_MARKS),
    // One fade per tile level that ends inside the camera's reach: zoom-6 tiles (drawn from zoom 6
    // to 7) and the extract's own box (from zoom 7). Zoom-5 tiles reach further than the camera goes.
    fades: [
      { id: MASK_Z6_LAYER, source: MASK_Z6_SOURCE, minzoom: 6, maxzoom: 7 },
      { id: MASK_LAYER, source: MASK_SOURCE, minzoom: 7 },
    ].map((fade) => ({
      ...fade,
      type: 'fill',
      paint: {
        'fill-color': palette.paper,
        'fill-antialias': false,
        // The outermost frame is solid paper. The inner ones overlap, so the cover thins out in
        // steps towards the inside (4, 3, 2, then 1 frame deep).
        'fill-opacity': ['case', ['==', ['get', 'step'], 0], 1, 0.45],
      },
    })) as LayerSpecification[],
    // The dot beside a place's name until zoom 8, for the same places the labels name (above).
    dots: [
      {
        ...dot(palette),
        id: DOTS_LAYER,
        source: BASEMAP_SOURCE,
        'source-layer': 'places',
        maxzoom: 8,
        filter: [
          'all',
          ['==', ['get', 'kind'], 'locality'],
          ['any', ['>=', ['zoom'], CAPITALS_UNTIL_ZOOM], ['all', ['!', IN_BANGLADESH], ['>=', ['get', 'population_rank'], ABROAD_COUNTRY_VIEW_MIN_RANK]]],
        ],
      },
      { ...dot(palette), id: CAPITALS_DOTS_LAYER, source: CAPITALS_SOURCE, maxzoom: CAPITALS_UNTIL_ZOOM },
    ] as LayerSpecification[],
  };
}

function dot(palette: MapPalette) {
  return {
    type: 'circle' as const,
    paint: {
      'circle-radius': ['case', ['==', ['get', 'capital'], 'yes'], 3.5, 2.25],
      'circle-color': palette.halo,
      'circle-stroke-color': ['case', IN_BANGLADESH, palette.labelCity, palette.labelAbroad],
      'circle-stroke-width': ['case', ['==', ['get', 'capital'], 'yes'], 2, 1.25],
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], 7.5, 1, 8, 0],
      'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 7.5, 1, 8, 0],
    },
  };
}

/** The whole style: one vector source, Protomaps' layers in DeshMap's colours, labels in the page's language. */
export function buildBasemapStyle(options: BasemapStyleOptions): StyleSpecification {
  const palette = MAP_PALETTES[options.theme];
  // Any Latin-script language gives Protomaps' label layers; the text itself is replaced below.
  const base = protomapsLayers(BASEMAP_SOURCE, flavor(palette), { lang: 'en' }) as unknown as LayerSpecification[];
  const own = ownLayers(palette);

  const layers: LayerSpecification[] = [];
  let areasPlaced = false;
  let marksPlaced = false;
  for (const original of base) {
    if (DROPPED.has(original.id)) continue;
    if (!areasPlaced && original.id.startsWith('roads_tunnels_')) {
      layers.push(own.anchorAreas);
      areasPlaced = true;
    }
    if (!marksPlaced && original.type === 'symbol') {
      layers.push(...own.fades, own.anchorMarks, ...own.dots);
      marksPlaced = true;
    }
    if (original.id === LOCALITY_LAYER) {
      layers.push(...localityLayers(restyleLabel(original, options, palette) as SymbolLayer, options, palette));
      continue;
    }
    layers.push(original.type === 'symbol' ? restyleLabel(original, options, palette) : quietRoad(restyleLine(original, palette)));
  }

  return {
    version: 8,
    name: `DeshMap ${options.theme} ${options.lang}`,
    sources: {
      [BASEMAP_SOURCE]: {
        type: 'vector',
        tiles: [options.tiles],
        minzoom: 0,
        maxzoom: BASEMAP_MAX_ZOOM,
        bounds: BASEMAP_BBOX,
      },
      [MASK_SOURCE]: { type: 'geojson', data: extentFade(BASEMAP_BBOX, FADE_STEP_DEGREES.detail) },
      [MASK_Z6_SOURCE]: { type: 'geojson', data: extentFade(BASEMAP_Z6_BBOX, FADE_STEP_DEGREES.z6) },
      [CAPITALS_SOURCE]: { type: 'geojson', data: divisionCapitals() },
    },
    layers,
  };
}
