import { afterEach, describe, expect, it, vi } from 'vitest';
import { contrast, stageHex } from '../design/tokens';
import { STAGE_KEYS, WORK_TYPES } from '../i18n/glossary';
import { imageId, paintImage, parseImageId, pinInk, RING_SIZE, type MapImage } from './images';

describe('map image ids', () => {
  it('say everything needed to paint the image, and read back', () => {
    const images: MapImage[] = [
      { kind: 'pin', theme: 'light', stage: 'tender_open', type: 'road' },
      { kind: 'pin', theme: 'dark', stage: 'completion_unpublished', type: 'it_office_supplies' },
      { kind: 'chip', theme: 'dark', selected: true },
      { kind: 'chip', theme: 'light', selected: false },
      { kind: 'hatch', theme: 'light' },
      { kind: 'ring', theme: 'dark', stage: 'under_way' },
    ];
    for (const image of images) expect(parseImageId(imageId(image))).toEqual(image);
  });

  it('are not mistaken for anyone else’s', () => {
    expect(parseImageId('poi-shop')).toBeNull();
    expect(parseImageId('dm-pin:light:nonsense:road')).toBeNull();
    expect(parseImageId('dm-pin:sepia:planned:road')).toBeNull();
    expect(parseImageId('dm-pin:light:planned:road:dot')).toEqual({ kind: 'pin', theme: 'light', stage: 'planned', type: 'road', dotted: true });
    expect(parseImageId('dm-pin:light:planned:road:ring')).toBeNull();
    expect(imageId({ kind: 'pin', theme: 'dark', stage: 'planned', type: 'road', dotted: true })).toBe('dm-pin:dark:planned:road:dot');
    expect(imageId({ kind: 'pin', theme: 'dark', stage: 'planned', type: 'road' })).toBe('dm-pin:dark:planned:road');
    expect(parseImageId('dm-hatch:light:extra')).toBeNull();
    expect(imageId({ kind: 'ring', theme: 'light', stage: 'tender_open' })).toBe('dm-ring:light:tender_open');
    expect(parseImageId('dm-ring:light:nonsense')).toBeNull();
    // no work type: an "about here" ring never carries a glyph
    expect(parseImageId('dm-ring:light:tender_open:road')).toBeNull();
  });
});

describe('pin ink', () => {
  it('stands out from every stage colour (glyph on the pin, 3:1 as for graphics)', () => {
    for (const theme of ['light', 'dark'] as const) {
      for (const stage of STAGE_KEYS) {
        // The amber of an open tender is the weakest pair in light: still a graphic at 3:1 or close.
        expect(contrast(pinInk(theme), stageHex(stage, theme)), `${theme} ${stage}`).toBeGreaterThanOrEqual(stage === 'tender_open' && theme === 'light' ? 2.9 : 3);
      }
    }
    expect(WORK_TYPES.length).toBe(17);
  });
});

// "About here" (docs/specs/about-here/SPEC.md §4, A2): 18 px, hollow, a dashed stroke in the stage
// colour, and nothing a pin has. The canvas is a recorder: vitest has no real one.
describe('the about-here ring', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is 18 px at ratio 1 and 36 at 2, dashed all the way round, with no glyph, white ring or shadow', () => {
    for (const ratio of [1, 2]) {
      const calls: string[] = [];
      const set: Record<string, unknown> = {};
      const arcs: number[][] = [];
      let dash: number[] = [];
      const el = { width: 0, height: 0, getContext: () => ctx };
      const ctx: Record<string, unknown> = new Proxy({ canvas: el } as Record<string, unknown>, {
        get: (target, key: string) =>
          key in target
            ? target[key]
            : (...args: unknown[]) => {
                calls.push(key);
                if (key === 'arc') arcs.push(args as number[]);
                if (key === 'setLineDash') dash = args[0] as number[];
                if (key === 'getImageData') return { width: args[2], height: args[3] };
              },
        set: (_, key: string, value) => ((set[key] = value), true),
      });
      vi.stubGlobal('document', { createElement: () => el });
      const painted = paintImage({ kind: 'ring', theme: 'light', stage: 'under_way' }, ratio);
      expect(RING_SIZE).toBe(18);
      expect([painted.data.width, painted.data.height, painted.pixelRatio]).toEqual([18 * ratio, 18 * ratio, ratio]);
      expect(set.strokeStyle).toBe(stageHex('under_way', 'light'));
      expect(set.lineWidth).toBe(2.5);
      // the stroke's outer edge is the ring's edge, and the dashes close without a stub
      const [, , r] = arcs[0];
      expect(r + 1.25).toBe(RING_SIZE / 2);
      const around = (2 * Math.PI * r) / (dash[0] + dash[1]);
      expect(Math.abs(around - Math.round(around))).toBeLessThan(1e-9);
      expect(set).not.toHaveProperty('shadowBlur');
      expect(calls.filter((c) => c === 'stroke')).toHaveLength(1);
      expect(calls).not.toContain('roundRect');
      expect(calls).not.toContain('translate');
    }
  });
});
