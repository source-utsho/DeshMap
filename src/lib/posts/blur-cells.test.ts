import { describe, expect, it } from 'vitest';
import { blurCells } from './blur-cells';

describe('blurCells', () => {
  it('leaves at most 12 cells along the longer side, whatever the size', () => {
    expect(blurCells(1600, 1200, 1600)).toEqual({ cols: 12, rows: 9 });
    expect(blurCells(1200, 1600, 1600)).toEqual({ cols: 9, rows: 12 });
    expect(blurCells(800, 800, 1600)).toEqual({ cols: 12, rows: 12 });
    expect(blurCells(1600, 10, 1600)).toEqual({ cols: 12, rows: 1 });
  });

  it('makes no cell smaller than a fiftieth of the photo', () => {
    expect(blurCells(384, 384, 1600)).toEqual({ cols: 12, rows: 12 }); // 32 px each, the limit
    expect(blurCells(383, 383, 1600)).toEqual({ cols: 11, rows: 11 });
    expect(blurCells(64, 63, 1600)).toEqual({ cols: 2, rows: 1 });
  });

  it('keeps both rules for every size', () => {
    for (let w = 1; w <= 1600; w += 7) {
      for (let h = 1; h <= 1200; h += 31) {
        const { cols, rows } = blurCells(w, h, 1600);
        expect(Math.max(cols, rows)).toBeLessThanOrEqual(12);
        expect(cols === 1 || w / cols >= 32).toBe(true);
        expect(rows === 1 || h / rows >= 32).toBe(true);
      }
    }
  });

  it('never leaves fewer than one', () => {
    expect(blurCells(3, 3, 1600)).toEqual({ cols: 1, rows: 1 });
    expect(blurCells(0, 0, 1600)).toEqual({ cols: 1, rows: 1 }); // a finger that has not moved yet
  });
});
