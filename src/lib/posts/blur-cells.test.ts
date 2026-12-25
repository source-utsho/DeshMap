import { describe, expect, it } from 'vitest';
import { blurCells, markBox } from './blur-cells';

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

describe('markBox', () => {
  const W = 1600;
  const H = 1200; // no cell under 32 pixels
  const box = (x: number, y: number, w: number, h: number) => markBox({ x: x / W, y: y / H, w: w / W, h: h / H }, W, H);

  it('is the pixels the mark touches, rounded outwards', () => {
    expect(box(400, 300, 800, 600)).toEqual({ left: 400, top: 300, width: 800, height: 600 });
    expect(box(400.2, 300.7, 100, 100)).toEqual({ left: 400, top: 300, width: 101, height: 101 });
  });

  it('grows a mark of 4 pixels, and one of next to nothing, around its middle to a whole cell', () => {
    expect(box(800, 600, 4, 4)).toEqual({ left: 786, top: 586, width: 32, height: 32 });
    // 0.5 + 1e-16 is 0.5: a mark all the same, not one that hides nothing.
    expect(markBox({ x: 0.5, y: 0.5, w: 1e-16, h: 1e-16 }, W, H)).toEqual({ left: 784, top: 584, width: 32, height: 32 });
    expect(box(400, 600, 300, 4)).toEqual({ left: 400, top: 586, width: 300, height: 32 }); // one side alone
  });

  it('keeps it inside the photo at each edge and corner', () => {
    expect(box(0, 600, 4, 4)).toEqual({ left: 0, top: 586, width: 32, height: 32 });
    expect(box(W - 4, 600, 4, 4)).toEqual({ left: W - 32, top: 586, width: 32, height: 32 });
    expect(box(800, 0, 4, 4)).toEqual({ left: 786, top: 0, width: 32, height: 32 });
    expect(box(800, H - 4, 4, 4)).toEqual({ left: 786, top: H - 32, width: 32, height: 32 });
    expect(box(W - 1, H - 1, 50, 50)).toEqual({ left: W - 32, top: H - 32, width: 32, height: 32 });
    expect(box(-800, 900, 1200, 9999)).toEqual({ left: 0, top: 900, width: 400, height: 300 });
    expect(markBox({ x: 0, y: 0, w: 1, h: 1 }, 1000, 12)).toEqual({ left: 0, top: 0, width: 1000, height: 12 }); // no taller than the photo
  });

  it('covers its mark, and leaves no cell finer than the rule, whatever the mark and the photo', () => {
    for (const [width, height] of [[W, H], [1200, 1600], [1201, 777], [480, 360], [247, 240]]) {
      const least = Math.max(width, height) / 50;
      for (let i = 0; i < 4000; i++) {
        const [x, y] = [(i * 37) % width, (i * 61) % height];
        const [w, h] = [0.3 + ((i * 7) % 150), 0.3 + ((i * 11) % 90)];
        const b = markBox({ x: x / width, y: y / height, w: w / width, h: h / height }, width, height)!;
        const { cols, rows } = blurCells(b.width, b.height, Math.max(width, height));
        const covers = b.left <= x && b.top <= y && b.left + b.width >= Math.min(width, x + w) - 1e-9 && b.top + b.height >= Math.min(height, y + h) - 1e-9;
        const inside = b.left >= 0 && b.top >= 0 && b.left + b.width <= width && b.top + b.height <= height && Object.values(b).every(Number.isInteger);
        expect([covers, inside, b.width / cols >= least, b.height / rows >= least], `${x},${y} ${w}×${h} of ${width}×${height}`).toEqual([true, true, true, true]);
      }
    }
  });

  it('is nothing for a mark with no area on the photo', () => {
    const good = { x: 0.1, y: 0.1, w: 0.1, h: 0.1 };
    for (const bad of [{ w: 0 }, { h: 0 }, { w: -0.1 }, { x: 1 }, { y: 1.2 }, { x: -0.1 }, { x: NaN }, { w: Infinity }]) {
      expect(markBox({ ...good, ...bad }, W, H), JSON.stringify(bad)).toBeNull();
    }
  });
});
