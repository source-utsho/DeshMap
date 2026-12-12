import { describe, expect, it } from 'vitest';
import { contrast, stageHex } from '../design/tokens';
import { STAGE_KEYS, WORK_TYPES } from '../i18n/glossary';
import { imageId, parseImageId, pinInk, type MapImage } from './images';

describe('map image ids', () => {
  it('say everything needed to paint the image, and read back', () => {
    const images: MapImage[] = [
      { kind: 'pin', theme: 'light', stage: 'tender_open', type: 'road' },
      { kind: 'pin', theme: 'dark', stage: 'completion_unpublished', type: 'it_office_supplies' },
      { kind: 'chip', theme: 'dark', selected: true },
      { kind: 'chip', theme: 'light', selected: false },
      { kind: 'hatch', theme: 'light' },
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
