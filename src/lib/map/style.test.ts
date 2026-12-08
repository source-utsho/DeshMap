import { describe, expect, it } from 'vitest';
import { basemapTileUrl, BANGLADESH_BBOX, BASEMAP_BBOX, BASEMAP_Z6_BBOX, CAMERA_BBOX, insideBBox } from './config';
import { TOKENS } from '../design/tokens';
import { MAP_PALETTES } from './palette';
import { ANCHOR_AREAS, ANCHOR_MARKS, buildBasemapStyle, fontStack, labelExpression } from './style';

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
