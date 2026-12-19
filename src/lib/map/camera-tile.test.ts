import { describe, expect, it } from 'vitest';
import { CAMERA_STAGES, cameraTilePath, FIND_IT_ORDER, shortTitle, tileBlock, tileOf } from './camera-tile';
import { tileBBox } from './tiers';

describe('camera tiles', () => {
  it('finds the zoom-12 tile of a point (the box of that tile holds it)', () => {
    const point: [number, number] = [90.2759, 23.7721];
    const [x, y] = tileOf(point);
    const [w, s, e, n] = tileBBox(12, x, y);
    expect(point[0]).toBeGreaterThanOrEqual(w);
    expect(point[0]).toBeLessThan(e);
    expect(point[1]).toBeGreaterThanOrEqual(s);
    expect(point[1]).toBeLessThan(n);
  });
  it('asks for the same nine tiles wherever in its tile the phone stands (the position never narrows below the tile)', () => {
    const [x, y] = tileOf([90.2759, 23.7721]);
    const [w, s, e, n] = tileBBox(12, x, y);
    const middle = tileBlock([(w + e) / 2, (s + n) / 2]);
    expect(middle).toHaveLength(9);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) expect(middle).toContainEqual([x + dx, y + dy]);
    // Near an edge, near a corner: the very same request.
    for (const p of [
      [e - 0.0005, (s + n) / 2],
      [e - 0.0005, s + 0.0005],
      [w + 0.0005, n - 0.0005],
    ] as [number, number][])
      expect(tileBlock(p)).toEqual(middle);
  });
  it('the nine reach past a kilometre from any point of the middle tile', () => {
    const [x, y] = tileOf([90.2759, 23.7721]);
    const [w, s, e, n] = tileBBox(12, x - 1, y - 1);
    const [w2, s2, e2, n2] = tileBBox(12, x + 1, y + 1);
    const [cw, cs, ce, cn] = tileBBox(12, x, y);
    const km = (deg: number, lat = 23.77) => deg * 111.32 * Math.cos((lat * Math.PI) / 180);
    expect(Math.min(km(cw - w), km(e2 - ce))).toBeGreaterThan(1.1);
    expect(Math.min(n - cn, cs - s2) * 111.32).toBeGreaterThan(1.1);
    expect([w, s, e, n, w2, s2, e2, n2].every(Number.isFinite)).toBe(true);
  });
  it('asks at zoom 12 only', () => {
    expect(cameraTilePath(3064, 1754, 'abc')).toBe('/api/tiles/cards/12/3064/1754?v=abc');
    expect(cameraTilePath(3064, 1754, null)).toBe('/api/tiles/cards/12/3064/1754');
  });
  it('shortens a long official title at a word, never inside one', () => {
    expect(shortTitle(null)).toBeNull();
    expect(shortTitle('  Repair of  Kharkhari  road ')).toBe('Repair of Kharkhari road');
    const long = 'শিবগঞ্জ উপজেলার ' + 'মসজিদ সংস্কার '.repeat(20);
    const short = shortTitle(long)!;
    expect(short.endsWith('…')).toBe(true);
    expect(short.length).toBeLessThanOrEqual(141);
    expect(long.startsWith(short.slice(0, -1) + ' ')).toBe(true);
  });
});

describe('Find it stages', () => {
  it('are the camera’s stages, the works now first', () => {
    expect([...FIND_IT_ORDER].sort()).toEqual([...CAMERA_STAGES].sort());
    expect(FIND_IT_ORDER.slice(0, 3)).toEqual(['tender_open', 'under_way', 'overdue']);
    expect(FIND_IT_ORDER).not.toContain('cancelled');
  });
});
