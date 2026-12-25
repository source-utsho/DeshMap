import { describe, expect, it } from 'vitest';
import { chooseTap, type TapHit } from './tap';

const layers = { pins: 'pins', roads: 'roads', about: 'about', chips: ['chip-selected', 'chips', 'chips-local'], chipSelected: 'chip-selected' };
const h = (layer: string, id: string, distance: number): TapHit => ({ layer, id, distance });

// Review round 2 (9 Dec 2026): any chip within 10 px beat the place under the finger (21% of taps
// chose a neighbour on a phone with Gazipur selected), and the selected place's own chip, on top,
// turned taps on Kapasia into nothing.
describe('chooseTap', () => {
  it('a place under the finger beats a neighbour’s chip that is only near', () => {
    const got = chooseTap([h('chips-local', 'U-166', 6)], [h('fill', 'U-213', 0)], layers);
    expect(got).toEqual({ kind: 'place', hit: h('fill', 'U-213', 0) });
  });

  it('the selected place’s chip never takes a tap, exactly under the finger or near it', () => {
    expect(chooseTap([h('chip-selected', 'D-20', 0)], [h('fill', 'U-166', 0)], layers)?.hit.id).toBe('U-166');
    expect(chooseTap([h('chip-selected', 'D-20', 4)], [], layers)).toBeNull();
  });

  it('a chip exactly under the finger is its place, the nearest of several', () => {
    const got = chooseTap([h('chips', 'D-1', 0), h('chips-local', 'U-2', 0)], [h('fill', 'U-3', 0)], layers);
    expect(got?.hit.id).toBe('D-1');
  });

  it('with no place under the finger (the sea, the border), the nearest chip, not the first', () => {
    const got = chooseTap([h('chips', 'D-1', 9), h('chips', 'D-2', 3)], [], layers);
    expect(got?.hit.id).toBe('D-2');
  });

  it('a work within the slack wins: the nearest pin, then the nearest road', () => {
    const near = [h('chips', 'D-1', 0), h('roads', 'C-1', 2), h('pins', 'T-1', 8), h('pins', 'T-2', 5)];
    expect(chooseTap(near, [h('fill', 'U-1', 0)], layers)).toEqual({ kind: 'work', hit: h('pins', 'T-2', 5) });
    expect(chooseTap([h('roads', 'C-1', 10)], [h('fill', 'U-1', 0)], layers)?.kind).toBe('work');
  });

  // docs/specs/about-here, A3 and A4
  it('an "about here" marker gives way to any pin or road near the finger', () => {
    const marker = h('about', 'C-9', 1);
    expect(chooseTap([marker, h('pins', 'T-1', 9)], [h('fill', 'U-1', 0)], layers)?.hit.id).toBe('T-1');
    expect(chooseTap([marker, h('roads', 'C-1', 10)], [h('fill', 'U-1', 0)], layers)?.hit.id).toBe('C-1');
  });

  // AH6b: the ring is always drawn, under the chips, over the shading
  it('a marker opens its work before the place under it and before a chip only near, the nearest marker', () => {
    const marker = h('about', 'C-9', 1);
    expect(chooseTap([marker], [h('fill', 'U-1', 0)], layers)).toEqual({ kind: 'work', hit: marker });
    expect(chooseTap([h('about', 'C-8', 12), marker, h('chips-local', 'U-2', 6)], [h('fill', 'U-1', 0)], layers)).toEqual({ kind: 'work', hit: marker });
    expect(chooseTap([marker, h('chip-selected', 'U-1', 0)], [h('fill', 'U-1', 0)], layers)).toEqual({ kind: 'work', hit: marker });
  });

  it('a chip drawn over a marker, exactly under the finger, keeps its tap', () => {
    expect(chooseTap([h('about', 'C-9', 0), h('chips-local', 'U-2', 0)], [h('fill', 'U-1', 0)], layers)).toEqual({ kind: 'place', hit: h('chips-local', 'U-2', 0) });
  });

  it('nothing under or near the finger chooses nothing', () => {
    expect(chooseTap([], [], layers)).toBeNull();
  });
});
