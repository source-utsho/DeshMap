import { describe, expect, it } from 'vitest';
import { basemapTileUrl, BANGLADESH_BBOX, BASEMAP_BBOX, BASEMAP_Z6_BBOX, CAMERA_BBOX, insideBBox } from './config';
import { contrast, TOKENS } from '../design/tokens';
import { MAP_PALETTES } from './palette';
import { ABROAD_LAYER, ANCHOR_AREAS, ANCHOR_MARKS, buildBasemapStyle, CAPITALS_LAYER, DIVISION_CAPITALS, fontStack, labelExpression, LOCALITY_LAYER, QUIET_ROADS_MINZOOM, ROAD_FADE } from './style';

/**
 * Just enough of MapLibre's expression language to evaluate the label filters and colours here:
 * `all`, `any`, `!`, `==`, `>=`, `<`, `get`, `zoom`, `case`. Anything else fails the test loudly.
 */
function evaluate(expr: unknown, props: Record<string, unknown>, zoom: number): unknown {
  if (!Array.isArray(expr)) return expr;
  const [op, ...args] = expr as [string, ...unknown[]];
  const ev = (e: unknown) => evaluate(e, props, zoom);
  switch (op) {
    case 'all':
      return args.every((a) => ev(a) === true);
    case 'any':
      return args.some((a) => ev(a) === true);
    case '!':
      return !ev(args[0]);
    case '==':
      return ev(args[0]) === ev(args[1]);
    case '>=':
      return (ev(args[0]) as number) >= (ev(args[1]) as number);
    case '<':
      return (ev(args[0]) as number) < (ev(args[1]) as number);
    case 'get':
      return props[args[0] as string] ?? null;
    case 'literal':
      return args[0];
    case 'zoom':
      return zoom;
    case 'case': {
      for (let i = 0; i + 1 < args.length; i += 2) if (ev(args[i]) === true) return ev(args[i + 1]);
      return ev(args[args.length - 1]);
    }
    default:
      throw new Error(`evaluate: ${op} not supported here`);
  }
}

/** Every colour an expression can produce. */
function colours(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value) && value[0] === 'case') return value.slice(1).filter((_, i, a) => i % 2 === 1 || i === a.length - 1).flatMap(colours);
  throw new Error(`colours: ${JSON.stringify(value)}`);
}

const fonts = { bn: 'fontBn', latin: 'fontLatin' };
const tiles = '/basemap/bd-20261208/{z}/{x}/{y}.mvt';
const build = (theme: 'light' | 'dark', lang: 'bn' | 'en') => buildBasemapStyle({ theme, lang, tiles, fonts });

describe('buildBasemapStyle', () => {
  const style = build('light', 'bn');
  const symbols = style.layers.filter((l) => l.type === 'symbol');

  it('asks no third-party host for anything: no glyph server, no sprite, same-origin tiles', () => {
    expect(style.glyphs).toBeUndefined();
    expect(style.sprite).toBeUndefined();
    expect(JSON.stringify(style)).not.toMatch(/https?:\/\//);
    expect(style.sources.basemap).toMatchObject({ type: 'vector', tiles: [tiles], maxzoom: 14 });
  });

  // Review round 3: at zoom 9-10 minor roads hid the place outlines under a white mesh.
  it('draws minor roads, paths and their casings only from zoom 11; main roads from the start', () => {
    const byId = new Map(style.layers.map((l) => [l.id, l]));
    for (const id of ['roads_minor', 'roads_minor_casing', 'roads_other', 'roads_minor_service', 'roads_tunnels_minor', 'roads_bridges_minor_casing']) {
      expect(byId.get(id)?.minzoom, id).toBeGreaterThanOrEqual(QUIET_ROADS_MINZOOM);
    }
    for (const id of ['roads_major', 'roads_highway', 'roads_major_casing_early']) expect(byId.get(id)?.minzoom ?? 0, id).toBeLessThan(QUIET_ROADS_MINZOOM);
    // the main roads below the highways fade in instead of covering the shading at zoom 9-10
    for (const id of ['roads_major', 'roads_major_casing_early', 'roads_link']) expect(byId.get(id)?.paint, id).toMatchObject({ 'line-opacity': ROAD_FADE });
    expect((byId.get('roads_highway')?.paint as Record<string, unknown>)['line-opacity']).toBeUndefined();
  });

  it('never asks for an icon (there is no sprite to take it from)', () => {
    for (const layer of style.layers) {
      const layout = (layer.layout ?? {}) as Record<string, unknown>;
      expect(Object.keys(layout).filter((k) => k.startsWith('icon-')), layer.id).toEqual([]);
    }
  });

  it('leaves out POIs, shields and house numbers', () => {
    const ids = style.layers.map((l) => l.id);
    for (const dropped of ['pois', 'roads_shields', 'roads_oneway', 'address_label']) expect(ids).not.toContain(dropped);
    for (const kept of ['earth', 'water', 'roads_major', 'boundaries_country', 'places_locality', 'places_country']) expect(ids).toContain(kept);
  });

  it('labels every symbol layer in the page language with the page fonts', () => {
    expect(symbols.length).toBeGreaterThanOrEqual(8);
    for (const layer of symbols) {
      const layout = layer.layout as Record<string, unknown>;
      expect(layout['text-field'], layer.id).toEqual(labelExpression('bn'));
      const font = layout['text-font'] as string[];
      expect(font.slice(1), layer.id).toEqual(['fontLatin', 'fontBn']);
      expect(font[0], layer.id).toMatch(/^DeshMap (Regular|Medium|Semibold)$/);
    }
    for (const layer of build('light', 'en').layers.filter((l) => l.type === 'symbol')) {
      expect((layer.layout as Record<string, unknown>)['text-field'], layer.id).toEqual(labelExpression('en'));
    }
  });

  it('never letter-spaces or upper-cases a label', () => {
    for (const layer of symbols) {
      const layout = layer.layout as Record<string, unknown>;
      expect(layout['text-letter-spacing'], layer.id).toBeUndefined();
      expect(layout['text-transform'], layer.id).toBeUndefined();
    }
  });

  it('never sets a label below 13px', () => {
    const smallest = (value: unknown): number => {
      if (typeof value === 'number') return value;
      if (!Array.isArray(value)) return Number.POSITIVE_INFINITY;
      const [op, ...rest] = value as [string, ...unknown[]];
      if (op === 'interpolate') return Math.min(...rest.slice(2).filter((_, i) => i % 2 === 1).map(smallest));
      if (op === 'case') return Math.min(...rest.filter((_, i) => i % 2 === 1 || i === rest.length - 1).map(smallest));
      if (op === 'step') return Math.min(...rest.slice(1).filter((_, i) => i % 2 === 0).map(smallest));
      return Number.POSITIVE_INFINITY;
    };
    for (const layer of symbols) {
      const size = (layer.layout as Record<string, unknown>)['text-size'];
      expect(smallest(size), layer.id).toBeGreaterThanOrEqual(13);
      expect(smallest(size), layer.id).toBeLessThan(40);
    }
  });

  it('places the anchors for data layers: areas under the roads, marks over them, both under every label', () => {
    const ids = style.layers.map((l) => l.id);
    const areas = ids.indexOf(ANCHOR_AREAS);
    const marks = ids.indexOf(ANCHOR_MARKS);
    const firstRoad = ids.findIndex((id) => id.startsWith('roads_tunnels_'));
    const lastRoadLine = style.layers.findLastIndex((l) => l.id.startsWith('roads_') && l.type === 'line');
    const firstSymbol = style.layers.findIndex((l) => l.type === 'symbol');
    expect(areas).toBeGreaterThan(ids.indexOf('water'));
    expect(areas).toBeLessThan(firstRoad);
    expect(marks).toBeGreaterThan(lastRoadLine);
    expect(marks).toBeLessThan(firstSymbol);
  });

  it('uses the palette of the theme', () => {
    const paint = (s: typeof style, id: string) => s.layers.find((l) => l.id === id)?.paint as Record<string, unknown>;
    expect(paint(style, 'earth')['fill-color']).toBe(MAP_PALETTES.light.paper);
    expect(paint(style, 'water')['fill-color']).toBe(MAP_PALETTES.light.water);
    const dark = build('dark', 'bn');
    expect(paint(dark, 'earth')['fill-color']).toBe(MAP_PALETTES.dark.paper);
    expect(paint(dark, 'places_locality')['text-color']).toBe(MAP_PALETTES.dark.labelCity);
    expect(paint(dark, 'places_locality')['text-halo-color']).toBe(MAP_PALETTES.dark.halo);
  });

  it('uses the same paper colour as the page shows before the map loads', () => {
    expect(MAP_PALETTES.light.paper).toBe(TOKENS.light['map-paper']);
    expect(MAP_PALETTES.dark.paper).toBe(TOKENS.dark['map-paper']);
  });

  it('fades the map into paper only outside the extract, never over Bangladesh', () => {
    type Fade = { data: { features: { geometry: { coordinates: number[][][] } }[] } };
    const features = [...(style.sources['dm-extent'] as Fade).data.features, ...(style.sources['dm-extent-z6'] as Fade).data.features];
    expect(features).toHaveLength(10);
    for (const feature of features) {
      const hole = feature.geometry.coordinates[1];
      const west = Math.min(...hole.map((c) => c[0]));
      const east = Math.max(...hole.map((c) => c[0]));
      const south = Math.min(...hole.map((c) => c[1]));
      const north = Math.max(...hole.map((c) => c[1]));
      expect(west).toBeLessThan(BANGLADESH_BBOX[0]);
      expect(south).toBeLessThan(BANGLADESH_BBOX[1]);
      expect(east).toBeGreaterThan(BANGLADESH_BBOX[2]);
      expect(north).toBeGreaterThan(BANGLADESH_BBOX[3]);
      expect(west).toBeGreaterThanOrEqual(BASEMAP_Z6_BBOX[0]);
      expect(north).toBeLessThanOrEqual(BASEMAP_Z6_BBOX[3]);
    }
    const layer = (id: string) => style.layers.find((l) => l.id === id);
    expect(layer('dm-extent-fade')).toMatchObject({ minzoom: 7 });
    expect(layer('dm-extent-fade-z6')).toMatchObject({ minzoom: 6, maxzoom: 7 });
  });
});

describe('labels: Bangladesh first', () => {
  const style = build('light', 'bn');
  const layer = (id: string) => style.layers.find((l) => l.id === id) as { filter?: unknown; minzoom?: number; maxzoom?: number; source?: string } | undefined;
  /** Whether a layer would draw a place from the tiles at this (tile) zoom. */
  const draws = (id: string, props: Record<string, unknown>, zoom: number) => {
    const l = layer(id)!;
    if (l.minzoom !== undefined && zoom < l.minzoom) return false;
    if (l.maxzoom !== undefined && zoom >= l.maxzoom) return false;
    return l.filter === undefined || evaluate(l.filter, props, zoom) === true;
  };
  // As the tiles have them (see the extract's zoom-5 and zoom-6 tiles).
  const kolkata = { kind: 'locality', name: 'Kolkata', population_rank: 14 };
  const krishnanagar = { kind: 'locality', name: 'Krishnanagar', population_rank: 9 };
  const khulna = { kind: 'locality', name: 'খুলনা', script: 'Bengali', population_rank: 12 };
  const tripura = { kind: 'region', name: 'Tripura' };

  it('names Bangladesh by its eight division capitals at the country view, from its own small source', () => {
    expect(DIVISION_CAPITALS.map((c) => c.en)).toEqual(['Dhaka', 'Chattogram', 'Khulna', 'Rajshahi', 'Barishal', 'Rangpur', 'Sylhet', 'Mymensingh']);
    for (const c of DIVISION_CAPITALS) expect(insideBBox(c.at, BANGLADESH_BBOX), c.en).toBe(true);
    expect(layer(CAPITALS_LAYER)).toMatchObject({ source: 'dm-division-capitals', maxzoom: 6 });
    // The tiles' own Bangladesh localities take over from zoom 6, where all eight are in them.
    expect(draws(LOCALITY_LAYER, khulna, 5)).toBe(false);
    expect(draws(LOCALITY_LAYER, khulna, 6)).toBe(true);
    expect(draws(LOCALITY_LAYER, { ...khulna, script: undefined }, 8)).toBe(true);
  });

  it('puts the names of the capitals at the east edge to the left of their dots, so they stay on a phone screen', () => {
    const capitals = style.layers.find((l) => l.id === CAPITALS_LAYER)!;
    const offsets = (capitals.layout as Record<string, unknown>)['text-variable-anchor-offset'];
    // [anchor, offset, anchor, offset, …]: the first anchor is the one tried first.
    const first = (props: Record<string, unknown>) => (evaluate(offsets, props, 5) as unknown[])[0];
    expect(first({ label_left: true })).toBe('right');
    expect(first({ label_left: false })).toBe('left');
    expect(DIVISION_CAPITALS.filter((c) => c.labelLeft).map((c) => c.en)).toEqual(['Chattogram', 'Sylhet']);
  });

  it('keeps places abroad quiet: only Kolkata at the country view, the rest from zoom 6, states from zoom 7', () => {
    expect(draws(ABROAD_LAYER, kolkata, 5)).toBe(true);
    expect(draws(ABROAD_LAYER, krishnanagar, 5)).toBe(false);
    expect(draws(ABROAD_LAYER, krishnanagar, 6)).toBe(true);
    expect(draws(LOCALITY_LAYER, krishnanagar, 6)).toBe(false);
    expect(draws(ABROAD_LAYER, khulna, 6)).toBe(false);
    expect(draws('places_region', tripura, 6)).toBe(false);
    expect(draws('places_region', tripura, 7)).toBe(true);
  });

  it('places every Bangladesh label before any label abroad, and draws those abroad smaller and quieter', () => {
    const ids = style.layers.map((l) => l.id);
    // MapLibre places labels from the top layer down: the later in the list, the earlier placed.
    expect(ids.indexOf(ABROAD_LAYER)).toBeLessThan(ids.indexOf(LOCALITY_LAYER));
    expect(ids.indexOf(LOCALITY_LAYER)).toBeLessThan(ids.indexOf(CAPITALS_LAYER));
    const abroad = style.layers.find((l) => l.id === ABROAD_LAYER)!;
    expect((abroad.layout as Record<string, unknown>)['text-size']).toBe(13);
    expect((abroad.paint as Record<string, unknown>)['text-color']).toBe(MAP_PALETTES.light.labelAbroad);
    const country = style.layers.find((l) => l.id === 'places_country')!;
    const ink = (props: Record<string, unknown>) => evaluate((country.paint as Record<string, unknown>)['text-color'], props, 5);
    expect(ink({ name: 'বাংলাদেশ', script: 'Bengali' })).toBe(MAP_PALETTES.light.labelCountry);
    expect(ink({ name: 'भारत', script: 'Devanagari' })).toBe(MAP_PALETTES.light.labelAbroad);
  });

  // docs/DESIGN.md: AA for every text pair. A map label is drawn on its own halo.
  it.each(['light', 'dark'] as const)('every label is AA against its halo and the paper, %s', (theme) => {
    const palette = MAP_PALETTES[theme];
    for (const l of build(theme, 'bn').layers) {
      if (l.type !== 'symbol') continue;
      const paint = l.paint as Record<string, unknown>;
      for (const ink of colours(paint['text-color'])) {
        expect(contrast(ink, paint['text-halo-color'] as string), `${l.id} ${ink}`).toBeGreaterThanOrEqual(4.5);
        if (!l.id.startsWith('water_')) expect(contrast(ink, palette.paper), `${l.id} ${ink} on paper`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe('labelExpression', () => {
  it('prefers Bangla, then a Bengali-script local name, then English, in bn', () => {
    expect(labelExpression('bn')).toEqual([
      'case',
      ['has', 'name:bn'],
      ['get', 'name:bn'],
      ['==', ['get', 'script'], 'Bengali'],
      ['get', 'name'],
      ['has', 'name:en'],
      ['get', 'name:en'],
      ['coalesce', ['get', 'name'], ''],
    ]);
  });
  it('prefers English, then the local name, in en', () => {
    expect(labelExpression('en')).toEqual(['coalesce', ['get', 'name:en'], ['get', 'name'], '']);
  });
});

describe('fontStack', () => {
  it('says the weight in the first name and then lists the page fonts', () => {
    expect(fontStack(fonts, 'Medium')).toEqual(['DeshMap Medium', 'fontLatin', 'fontBn']);
  });
});

describe('config', () => {
  it('builds the tile URL from the settings', () => {
    expect(basemapTileUrl({})).toBe('/basemap/bd-20261208/{z}/{x}/{y}.mvt');
    expect(basemapTileUrl({ DESHMAP_BASEMAP_URL: '/tiles/', DESHMAP_BASEMAP_TILESET: 'bd-20270101' })).toBe('/tiles/bd-20270101/{z}/{x}/{y}.mvt');
  });
  it('keeps the country inside the extract and the extract inside the camera bounds', () => {
    expect(insideBBox([BANGLADESH_BBOX[0], BANGLADESH_BBOX[1]], BASEMAP_BBOX)).toBe(true);
    expect(insideBBox([BANGLADESH_BBOX[2], BANGLADESH_BBOX[3]], BASEMAP_BBOX)).toBe(true);
    expect(insideBBox([BASEMAP_BBOX[0], BASEMAP_BBOX[1]], CAMERA_BBOX)).toBe(true);
    expect(insideBBox([BASEMAP_BBOX[2], BASEMAP_BBOX[3]], CAMERA_BBOX)).toBe(true);
    expect(insideBBox([90.4, 23.8], BANGLADESH_BBOX)).toBe(true); // Dhaka
    expect(insideBBox([88.36, 22.57], BANGLADESH_BBOX)).toBe(true); // the box also takes in Kolkata: a box, not the border
    expect(insideBBox([77.2, 28.6], BANGLADESH_BBOX)).toBe(false); // Delhi
  });
});
