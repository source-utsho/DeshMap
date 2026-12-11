import { describe, expect, it } from 'vitest';
import { cameraTilePath, shortTitle, tileOf, tilesAround } from './camera-tile';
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
  it('a kilometre around a point in the middle of a tile is that tile; near a corner, four', () => {
    const [x, y] = tileOf([90.2759, 23.7721]);
    const [w, s, e, n] = tileBBox(12, x, y);
    expect(tilesAround([(w + e) / 2, (s + n) / 2], 1000)).toEqual([[x, y]]);
    const corner = tilesAround([e - 0.001, s + 0.001], 1000);
    expect(corner).toHaveLength(4);
    expect(corner).toContainEqual([x + 1, y + 1]);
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
