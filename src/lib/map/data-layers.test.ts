import { describe, expect, it } from 'vitest';
import { addDataLayers, applyDataState, CHIP_LAYERS, chipLayout, chipSortKey, LAYERS, ROAD_WIDTHS, roadWidth, SOURCES } from './data-layers';
import { frameMaxZoom } from './tiers';

const state = { filters: {}, theme: 'light' as const, fonts: { regular: ['Noto Sans Regular'], semibold: ['Noto Sans Semibold'] } as never };

// Review round 1 (9 Dec 2026): a chip allowed to move a whole chip-width sideways stood on the
// neighbouring place (Dhaka's number over Khulna, district numbers over India), and a tap there
// chose the wrong place.
describe('chip placement', () => {
  it('a division’s or a smaller place’s chip may step half a line up or down, never sideways', () => {
    const local = chipLayout(state, 'local');
    expect(local['text-variable-anchor']).toEqual(['center', 'top', 'bottom']);
    expect(JSON.stringify(local['text-radial-offset'])).toBe(JSON.stringify(['match', ['get', 't'], 'division', 1.6, 0.5]));
  });

  it('never moves a district’s chip off its label point: with no room it gives way', () => {
    const tiers = chipLayout(state, 'tiers');
    expect(tiers['text-anchor']).toBe('center');
    expect(tiers['text-variable-anchor']).toBeUndefined();
    expect(tiers['text-radial-offset']).toBeUndefined();
    expect(tiers['text-overlap']).toBeUndefined();
  });

  it('lists every chip layer (the tap chooser leaves the selected one out: tap.ts)', () => {
    expect(CHIP_LAYERS).toEqual([LAYERS.chipSelected, LAYERS.chips, LAYERS.chipsLocal]);
  });
});

// Review round 2: the selected chip's point has no ramp class; a null sort key made MapLibre warn.
describe('chip sort key', () => {
  it('never yields null', () => {
    expect(JSON.stringify(chipSortKey('works'))).toContain('"coalesce"');
    expect(chipLayout(state, 'selected')['symbol-sort-key']).toEqual(chipSortKey('works'));
  });
});

// Review round 5 (10 Dec 2026): the selected place's outline and the road lines were drawn over
// the neighbours' chips, striking through "কাজ". Chips go above them, pins above the chips.
describe('layer order', () => {
  it('draws the chips above the selected outline and the road lines, and below the pins', () => {
    const order: string[] = [];
    const sources = new Set<string>();
    const map = new Proxy(
      {
        addSource: (id: string) => void sources.add(id),
        getSource: (id: string) => (sources.has(id) ? {} : undefined),
        addLayer: (layer: { id: string }) => void order.push(layer.id),
        getLayer: (id: string) => (order.includes(id) ? {} : undefined),
      } as Record<string, unknown>,
      { get: (target, key: string) => (key in target ? target[key] : () => undefined) },
    );
    addDataLayers(map as never, state as never, () => {});
    const at = (id: string) => order.indexOf(id);
    for (const chip of [LAYERS.chips, LAYERS.chipsLocal]) {
      expect(at(chip)).toBeGreaterThan(at(LAYERS.selectedLine));
      expect(at(chip)).toBeGreaterThan(at(LAYERS.selectedCasing));
      expect(at(chip)).toBeGreaterThan(at(LAYERS.roads));
      expect(at(chip)).toBeLessThan(at(LAYERS.pins));
    }
  });
});

// Card K1 (23 Dec 2026): a road found by its name in the title (method 9, basis `named`) is drawn
// thinner than a road the record gives, in the same colours and dashes (docs/DESIGN.md "Road lines").
describe('road lines by basis', () => {
  it('a named road is thinner at every zoom, line and casing', () => {
    for (let i = 0; i < 3; i++) {
      expect(ROAD_WIDTHS.namedLine[i]).toBeLessThan(ROAD_WIDTHS.line[i]);
      expect(ROAD_WIDTHS.namedCasing[i]).toBeLessThan(ROAD_WIDTHS.casing[i]);
      // still a casing round a line: the white edge shows on both sides
      expect(ROAD_WIDTHS.namedCasing[i] - ROAD_WIDTHS.namedLine[i]).toBeGreaterThanOrEqual(2);
    }
  });

  it('chooses the width by the feature’s basis at each zoom stop', () => {
    const [, , , ...stops] = roadWidth('line') as unknown as unknown[];
    expect(stops.filter((_, i) => i % 2 === 0)).toEqual([10, 13, 16]);
    stops.filter((_, i) => i % 2 === 1).forEach((c, i) => {
      expect(c).toEqual(['case', ['==', ['get', 'bs'], 'named'], ROAD_WIDTHS.namedLine[i], ROAD_WIDTHS.line[i]]);
    });
  });

  it('the road layers use it, and keep the one dash', async () => {
    const { ROAD_DASH } = await import('./data-layers');
    const layers = new Map<string, { paint?: Record<string, unknown> }>();
    const sources = new Set<string>();
    const map = new Proxy(
      {
        addSource: (id: string) => void sources.add(id),
        getSource: (id: string) => (sources.has(id) ? {} : undefined),
        addLayer: (layer: { id: string; paint?: Record<string, unknown> }) => void layers.set(layer.id, layer),
        getLayer: (id: string) => layers.get(id),
      } as Record<string, unknown>,
      { get: (target, key: string) => (key in target ? target[key] : () => undefined) },
    );
    addDataLayers(map as never, state as never, () => {});
    expect(layers.get(LAYERS.roads)?.paint?.['line-width']).toEqual(roadWidth('line'));
    expect(layers.get(LAYERS.roads)?.paint?.['line-dasharray']).toEqual(ROAD_DASH);
    expect(layers.get(LAYERS.roadsCasing)?.paint?.['line-width']).toEqual(roadWidth('casing'));
  });
});

// "About here" (docs/specs/about-here, A1-A6): the markers' layers are there only while the server
// says markers may show (HomeView.about), and never look or rank like a pin.
describe('about-here layers', () => {
  type Layer = { id: string; type: string; minzoom?: number; layout?: Record<string, unknown>; paint?: Record<string, unknown> };
  function fakeMap() {
    const layers: Layer[] = [];
    const data = new Map<string, unknown>();
    const handlers: [string, (event?: unknown) => void][] = [];
    let tiles: unknown[] = [];
    let drawn: { layer: { id: string } }[] = [];
    const sources = new Set<string>();
    const map = new Proxy(
      {
        addSource: (id: string, s: { data?: unknown }) => (sources.add(id), data.set(id, s.data)),
        removeSource: (id: string) => sources.delete(id),
        getSource: (id: string) => (sources.has(id) ? { setData: (d: unknown) => data.set(id, d), setTiles: () => undefined } : undefined),
        addLayer: (layer: Layer, before?: string) => {
          const at = layers.findIndex((l) => l.id === before);
          if (at < 0) layers.push(layer);
          else layers.splice(at, 0, layer);
        },
        removeLayer: (id: string) => layers.splice(layers.findIndex((l) => l.id === id), 1),
        getLayer: (id: string) => layers.find((l) => l.id === id),
        querySourceFeatures: () => tiles,
        queryRenderedFeatures: (_: unknown, o?: { layers: string[] }) => drawn.filter((d) => o?.layers.includes(d.layer.id)),
        project: () => ({ x: 100, y: 100 }),
        getCanvas: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 740 }) }),
        getContainer: () => ({ ownerDocument: { querySelectorAll: () => [] } }),
        on: (event: string, f: (event?: unknown) => void) => handlers.push([event, f]),
      } as Record<string, unknown>,
      { get: (target, key: string) => (key in target ? target[key] : () => undefined) },
    );
    return {
      map: map as never,
      ids: () => layers.map((l) => l.id),
      layer: (id: string) => layers.find((l) => l.id === id),
      discs: () => (data.get(SOURCES.aboutDisc) as { features: unknown[] }).features,
      setTiles: (at: [number, number][]) => (tiles = at.map((coordinates) => ({ properties: { st: 'under_way' }, geometry: { type: 'Point', coordinates } }))),
      click: (features: { layer: { id: string } }[]) => {
        drawn = features;
        handlers.filter(([event]) => event === 'click').forEach(([, h]) => h({ point: { x: 100, y: 100 }, lngLat: { lng: 90, lat: 24 } }));
        drawn = [];
      },
      idle: () => handlers.filter(([event]) => event === 'idle').forEach(([, f]) => f()),
    };
  }
  const on = { ...state, about: true, aboutWork: null, version: 'v1', selectedPlaceId: null, selectedWork: null };
  const mine = [LAYERS.aboutDisc, LAYERS.aboutDiscEdge, LAYERS.about, LAYERS.aboutRoom];

  it('are not there while markers may not show, come and go with the answer, and come back after a restyle', () => {
    const f = fakeMap();
    addDataLayers(f.map, { ...on, about: false } as never, () => {});
    const plain = f.ids();
    expect(plain.filter((id) => (mine as string[]).includes(id))).toEqual([]);
    applyDataState(f.map, on as never);
    expect(f.ids()).toEqual(expect.arrayContaining(mine));
    applyDataState(f.map, { ...on, about: false } as never);
    expect(f.ids()).toEqual(plain);
    const fresh = fakeMap();
    addDataLayers(fresh.map, on as never, () => {});
    expect(fresh.ids()).toEqual(expect.arrayContaining(mine));
  });

  it('draw the ring from zoom 12, never hidden, above the shading and the outline and below all that is exact (A3)', () => {
    const f = fakeMap();
    addDataLayers(f.map, on as never, () => {});
    const ring = f.layer(LAYERS.about)!;
    expect(ring.minzoom).toBe(12);
    expect(ring.layout?.['icon-overlap']).toBe('always');
    expect(ring.layout?.['icon-ignore-placement']).toBe(true);
    expect(JSON.stringify(ring.layout?.['icon-image'])).toBe(JSON.stringify(['concat', 'dm-ring:', 'light', ':', ['get', 'st']]));
    // 18 px at every zoom: coming closer does not make it look more exact
    expect(ring.layout?.['icon-size']).toBeUndefined();
    const at = (id: string) => f.ids().indexOf(id);
    for (const id of [LAYERS.aboutDisc, LAYERS.aboutDiscEdge, LAYERS.about])
      for (const below of [LAYERS.fill, LAYERS.noData, LAYERS.line, LAYERS.selectedFill, LAYERS.selectedCasing, LAYERS.selectedLine]) expect(at(id)).toBeGreaterThan(at(below));
    expect(at(LAYERS.about)).toBeGreaterThan(at(LAYERS.aboutDiscEdge));
    for (const above of [LAYERS.roadsSelected, LAYERS.roadsCasing, LAYERS.roads, LAYERS.pinsSelected, LAYERS.chips, LAYERS.chipsLocal, LAYERS.pins, LAYERS.chipSelected]) expect(at(LAYERS.about)).toBeLessThan(at(above));
    for (const id of [LAYERS.aboutDisc, LAYERS.aboutDiscEdge]) {
      expect(at(id)).toBeLessThan(at(LAYERS.roadsSelected));
      expect(f.layer(id)?.minzoom).toBe(12);
    }
    expect(f.layer(LAYERS.aboutDisc)?.paint?.['fill-opacity']).toBe(0.1);
    expect(f.layer(LAYERS.aboutDiscEdge)?.paint).toHaveProperty('line-dasharray');
  });

  // AH6b: a base-map name over a ring hid it (placement goes from the top layer down)
  it('keep the ring’s room among the labels: an unseen copy placed before them, on the same tiles', () => {
    const f = fakeMap();
    addDataLayers(f.map, on as never, () => {});
    const ring = f.layer(LAYERS.about) as unknown as Record<string, unknown> & Layer;
    const room = f.layer(LAYERS.aboutRoom) as unknown as Record<string, unknown> & Layer;
    for (const key of ['type', 'source', 'source-layer', 'minzoom']) expect(room[key]).toEqual(ring[key]);
    expect(JSON.stringify(room.layout?.['icon-image'])).toBe(JSON.stringify(ring.layout?.['icon-image']));
    expect(room.layout?.['icon-overlap']).toBe('always');
    // it takes room: placement not ignored
    expect(room.layout?.['icon-ignore-placement']).toBeUndefined();
    expect(room.layout?.['icon-padding']).toBe(0);
    expect(room.paint?.['icon-opacity']).toBe(0);
    // the selected chip is the style's top layer, above the base map's labels; the room is just under it
    const ids = f.ids();
    expect(ids.indexOf(LAYERS.aboutRoom)).toBe(ids.indexOf(LAYERS.chipSelected) - 1);
    for (const id of [LAYERS.pins, LAYERS.chips, LAYERS.chipsLocal, LAYERS.roads, LAYERS.about]) expect(ids.indexOf(LAYERS.aboutRoom)).toBeGreaterThan(ids.indexOf(id));
  });

  it('draw a disc round the chosen marker only: one a part, once its tile is here, gone with the choice', () => {
    const f = fakeMap();
    addDataLayers(f.map, on as never, () => {});
    applyDataState(f.map, { ...on, aboutWork: 'C-1' } as never);
    expect(f.discs()).toEqual([]);
    f.setTiles([[90, 24], [90.00001, 24], [90.02, 24]]);
    f.idle();
    expect(f.discs()).toHaveLength(2);
    // its tile left the screen: at street zoom the disc must not go with it
    f.setTiles([]);
    f.idle();
    expect(f.discs()).toHaveLength(2);
    applyDataState(f.map, on as never);
    expect(f.discs()).toEqual([]);
  });

  it('leave a tap where a ring and a road or a pin overlap to the exact one, whichever the map names first', () => {
    for (const exact of [LAYERS.roads, LAYERS.pins]) {
      const drawn = [
        { layer: { id: LAYERS.about }, properties: { rid: 'C-1', st: 'under_way' }, geometry: { type: 'Point', coordinates: [90, 24] } },
        { layer: { id: exact }, properties: { rid: 'C-2', st: 'under_way' }, geometry: exact === LAYERS.pins ? { type: 'Point', coordinates: [90, 24] } : { type: 'LineString', coordinates: [[90, 24], [90, 25]] } },
      ];
      for (const order of [drawn, [...drawn].reverse()]) {
        const f = fakeMap();
        const emitted: unknown[] = [];
        addDataLayers(f.map, on as never, (event, payload) => emitted.push([event, payload]));
        f.click(order);
        expect(emitted).toEqual([['workClick', { recordId: 'C-2', lngLat: [90, 24] }]]);
        f.click([drawn[0]]);
        expect(emitted[1]).toEqual(['workClick', { recordId: 'C-1', lngLat: [90, 24], about: true }]);
      }
    }
  });

  it('take no camera closer than zoom 14: no frame of a place or a work goes past it', () => {
    for (const tier of [null, undefined, 'division', 'district', 'upazila', 'union', 'pourashava', 'city_corporation']) expect(frameMaxZoom(tier)).toBeLessThanOrEqual(14);
  });
});
