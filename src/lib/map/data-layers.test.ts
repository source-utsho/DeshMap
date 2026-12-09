import { describe, expect, it } from 'vitest';
import { CHIP_LAYERS, chipLayout, chipSortKey, LAYERS } from './data-layers';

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
  it('draws the chips above the selected outline and the road lines, and below the pins', async () => {
    const { addDataLayers } = await import('./data-layers');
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
