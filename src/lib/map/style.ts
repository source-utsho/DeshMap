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
    layer = { ...layer, minzoom: 5 };
    paint['text-color'] = palette.labelRegion;
  }
  if (layer.id === 'places_subplace') layout['text-max-width'] = 8;

  return { ...layer, layout, paint } as LayerSpecification;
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

function ownLayers(palette: MapPalette): { anchorAreas: LayerSpecification; anchorMarks: LayerSpecification; fades: LayerSpecification[]; dots: LayerSpecification } {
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
    dots: {
      id: DOTS_LAYER,
      type: 'circle',
      source: BASEMAP_SOURCE,
      'source-layer': 'places',
      maxzoom: 8,
      filter: ['==', ['get', 'kind'], 'locality'],
      paint: {
        'circle-radius': ['case', ['==', ['get', 'capital'], 'yes'], 3.5, 2.25],
        'circle-color': palette.halo,
        'circle-stroke-color': palette.labelCity,
        'circle-stroke-width': ['case', ['==', ['get', 'capital'], 'yes'], 2, 1.25],
        'circle-opacity': ['interpolate', ['linear'], ['zoom'], 7.5, 1, 8, 0],
        'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 7.5, 1, 8, 0],
      },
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
      layers.push(...own.fades, own.anchorMarks, own.dots);
      marksPlaced = true;
    }
    layers.push(original.type === 'symbol' ? restyleLabel(original, options, palette) : restyleLine(original, palette));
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
    },
    layers,
  };
}
