import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PlaceRef } from '@/lib/data/types';
import { translator } from '@/lib/i18n/messages';
import { MiniMap } from './MiniMap';
import type { MiniMapDrawing } from './minimap-data';

// The small map's place names, from an invented drawing: without a ring each name is at its own
// label point exactly as before; with one in its way it moves onto its own shaded area or is left out.
const place = (placeId: string, nameEn: string, tier: PlaceRef['tier']): PlaceRef => ({ placeId, tier, nameBn: nameEn, nameEn, slug: placeId });
const frame = place('X1', 'Invented', 'district');
const drawing = (label: { left: string; top: string }, path: string): MiniMapDrawing => ({
  precision: 4,
  frame,
  framePath: 'M0 0l640 0 0 400-640 0z',
  childrenPath: '',
  areas: [{ place: place('X11', 'Northfield', 'upazila'), path, label }],
  lines: [],
  pins: [],
  inset: null,
  places: [place('X11', 'Northfield', 'upazila')],
});
const render = (d: MiniMapDrawing, about: { left: string; top: string }[] = []) =>
  renderToStaticMarkup(
    createElement(MiniMap, {
      drawing: d,
      stage: 'tender_open',
      workType: 'road',
      officeDistrict: null,
      about: about.map((at) => ({ name: 'An invented school', at: { ...at, disc: { x: 0, y: 0, r: 1 } } })),
      lang: 'en',
      t: translator('en'),
    }),
  );
const nameSpans = (html: string) => [...html.matchAll(/<span data-place-name[^>]*style="([^"]*)"[^>]*>([^<]*)<\/span>/g)].map((m) => ({ style: m[1], text: m[2] }));

describe('the small map’s place names', () => {
  // A place only 64 by 40 units of the 640-wide box: too small for its name beside a ring on a phone.
  const small = 'M288 180l64 0 0 40-64 0z';

  it('without a ring: the name is at its own label point, whatever the shape', () => {
    for (const path of [small, 'M0 0l640 0 0 400-640 0z', '']) {
      const spans = nameSpans(render(drawing({ left: '50%', top: '50%' }, path)));
      expect(spans).toEqual([{ style: expect.stringMatching(/^left:50%;top:50%;text-shadow:/), text: 'Northfield' }]);
    }
  });

  it('with a ring on a place too small to hold its name off the ring: no name on the map, the caption still names it', () => {
    const html = render(drawing({ left: '50%', top: '50%' }, small), [{ left: '50%', top: '50%' }]);
    expect(nameSpans(html)).toEqual([]);
    expect(html).toContain('Northfield');
  });

  it('with a ring on a large place: the name moves and stays shown', () => {
    const spans = nameSpans(render(drawing({ left: '50%', top: '50%' }, 'M64 40l512 0 0 320-512 0z'), [{ left: '50%', top: '50%' }]));
    expect(spans).toHaveLength(1);
    expect(spans[0].style).toMatch(/^left:clamp\(/);
  });
});
