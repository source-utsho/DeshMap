import { describe, expect, it } from 'vitest';
import { drawCells, markBox, type BlurRect, type MarkBox } from './blur-cells';

const W = 1600;
const H = 1200;
/** A mark in pixels of a photo of `width` × `height`. */
const mark = (x: number, y: number, w: number, h: number, width = W, height = H): BlurRect => ({ x: x / width, y: y / height, w: w / width, h: h / height });
const box = (x: number, y: number, w: number, h: number) => markBox(mark(x, y, w, h), W, H)!;
const sizes = (lines: readonly number[]) => lines.slice(1).map((to, i) => to - lines[i]);

const PHOTOS = [[W, H], [1200, 1600], [1600, 900], [1201, 777], [480, 360], [247, 240], [1000, 12], [31, 30]] as const;
/** The lines of the photo's squares along one side, found by marking each pixel alone. */
function squareLines(width: number, height: number, side: 'xs' | 'ys'): number[] {
  const long = side === 'xs' ? width : height;
  const lines = new Set<number>();
  for (let p = 0; p < long; p++) {
    const one = markBox(side === 'xs' ? mark(p, 0, 1, 1, width, height) : mark(0, p, 1, 1, width, height), width, height)!;
    expect(one[side]).toHaveLength(2);
    expect(one[side][0] <= p && p < one[side][1]).toBe(true);
    one[side].forEach((line) => lines.add(line));
  }
  return [...lines].sort((a, b) => a - b);
}

describe('the squares of a photo', () => {
  it('cover it without a gap, none smaller than a fiftieth of its longer side', () => {
    for (const [width, height] of PHOTOS) {
      const least = Math.max(width, height) / 50;
      for (const [side, length] of [['xs', width], ['ys', height]] as const) {
        const lines = squareLines(width, height, side);
        expect([lines[0], lines.at(-1)], `${width}×${height}`).toEqual([0, length]);
        // No taller than the photo: a photo of 12 pixels has one row, of 12.
        for (const size of sizes(lines)) expect(size, `${width}×${height}`).toBeGreaterThanOrEqual(Math.min(least, length));
        expect(Math.max(...sizes(lines)), `${width}×${height}`).toBeLessThan(Math.max(2 * Math.ceil(least), length < 2 * least ? length + 1 : 0));
      }
    }
    expect(squareLines(W, H, 'xs')).toHaveLength(51);
  });
});

describe('markBox', () => {
  it('takes the whole squares that the mark touches, and no others', () => {
    expect(box(400, 300, 800, 600)).toMatchObject({ left: 384, top: 291, width: 832, height: 617 }); // rows of 32 and 33: 37 in 1200
    expect(box(320, 0, 64, 32)).toMatchObject({ left: 320, top: 0, width: 64, height: 32 }); // on the lines already
    for (const tiny of [box(800, 0, 4, 4), box(831, 31, 1, 1), markBox({ x: 0.5, y: 0, w: 1e-16, h: 1e-16 }, W, H)!]) {
      expect(tiny).toEqual({ left: 800, top: 0, width: 32, height: 32, xs: [800, 832], ys: [0, 32] });
    }
    expect(box(831, 0, 2, 4)).toMatchObject({ left: 800, width: 64 }); // over a line
  });

  it('keeps it inside the photo at each edge and corner', () => {
    expect(box(-800, 900, 1200, 9999)).toMatchObject({ left: 0, width: 416, top: 875, height: 325 });
    expect(box(W - 1, H - 1, 50, 50)).toMatchObject({ left: W - 32, width: 32, top: H - 33, height: 33 });
    expect(markBox({ x: 0, y: 0, w: 1, h: 1 }, 1000, 12)).toMatchObject({ left: 0, top: 0, width: 1000, height: 12, ys: [0, 12] });
  });

  it('has at most 5 cells along its longer side, each of as few squares as that allows', () => {
    const across = (squares: number) => sizes(markBox(mark(0, 0, squares * 32, 32), W, H)!.xs).map((size) => size / 32);
    expect(across(5)).toEqual(Array(5).fill(1));
    expect(across(6)).toEqual([2, 2, 2]);
    expect(across(12)).toEqual([3, 3, 3, 3]);
    expect(across(13)).toEqual([3, 3, 3, 3, 1]);
    expect(across(50)).toEqual(Array(5).fill(10));
    // As coarse the other way: a long mark is not finer across its narrow side.
    const whole = markBox({ x: 0, y: 0, w: 1, h: 1 }, W, H)!;
    expect([whole.xs.length - 1, whole.ys.length - 1]).toEqual([5, 4]);
  });

  it('covers its mark with cells of whole squares, whatever the mark and the photo', () => {
    for (const [width, height] of PHOTOS) {
      const lines = { xs: new Set(squareLines(width, height, 'xs')), ys: new Set(squareLines(width, height, 'ys')) };
      for (let i = 0; i < 3000; i++) {
        const [x, y] = [((i * 37.3) % width), ((i * 61.7) % height)];
        const [w, h] = [0.3 + ((i * 7) % (width / 2)), 0.3 + ((i * 11) % (height / 2))];
        const b = markBox(mark(x, y, w, h, width, height), width, height)!;
        const what = `${x},${y} ${w}×${h} of ${width}×${height}`;
        const [right, bottom] = [Math.min(width, x + w), Math.min(height, y + h)];
        expect(b.left <= x + 0.01 && b.top <= y + 0.01 && b.left + b.width >= right - 0.01 && b.top + b.height >= bottom - 0.01, `covers ${what}`).toBe(true);
        for (const side of ['xs', 'ys'] as const) {
          expect(b[side].every((line) => lines[side].has(line)), `whole squares ${what}`).toBe(true);
          expect(b[side].length - 1, what).toBeLessThanOrEqual(5);
          expect(Math.min(...sizes(b[side])), `in order ${what}`).toBeGreaterThan(0);
        }
        expect([b.xs[0], b.xs.at(-1), b.ys[0], b.ys.at(-1)], what).toEqual([b.left, b.left + b.width, b.top, b.top + b.height]);
      }
    }
  });

  it('gives a box its own box again: what the phone shows is what the server takes', () => {
    for (const [width, height] of PHOTOS) {
      for (let i = 0; i < 500; i++) {
        const b = markBox(mark((i * 37) % width, (i * 61) % height, 1 + ((i * 7) % 150), 1 + ((i * 11) % 90), width, height), width, height)!;
        expect(markBox(mark(b.left, b.top, b.width, b.height, width, height), width, height), JSON.stringify(b)).toEqual(b);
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

describe('drawCells', () => {
  const cells: MarkBox = { left: 1, top: 0, width: 3, height: 2, xs: [1, 3, 4], ys: [0, 2] };

  it('gives each cell the average of its pixels, channel by channel, and touches nothing else', () => {
    // Five pixels a row, two rows, two channels.
    const data = new Uint8ClampedArray([1, 9, 10, 0, 20, 0, 30, 5, 7, 7, 2, 8, 30, 0, 40, 4, 41, 5, 6, 6]);
    drawCells(data, 5, 2, cells);
    expect([...data]).toEqual([1, 9, 25, 1, 25, 1, 36, 5, 7, 7, 2, 8, 25, 1, 25, 1, 36, 5, 6, 6]);
  });

  it('leaves the same of two pictures that differ only inside the squares, whatever the marks', () => {
    // Marks that move on by a few pixels each time gave up the strip between two of them (card 8's review).
    const [width, height] = [500, 500]; // squares of 10
    const random = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const next = random(7);
    const one = Uint8Array.from({ length: width * height }, () => Math.floor(next() * 256));
    /** Each square turned around: the same pixels in it, in other places. */
    const other = one.map((_, i) => {
      const [x, y] = [i % width, Math.floor(i / width)];
      return one[(Math.floor(y / 10) * 10 + 9 - (y % 10)) * width + Math.floor(x / 10) * 10 + 9 - (x % 10)];
    });
    const steps: BlurRect[] = [];
    for (let y = 100; y < 300; y += 7) for (let x = 100; x < 300; x += 3) steps.push(mark(x, y, 3, 7, width, height));
    const anywhere = Array.from({ length: 300 }, () => mark(next() * width, next() * height, next() * 160, next() * 160, width, height));
    for (const marks of [steps, [...steps].reverse(), anywhere]) {
      const [a, b] = [one.slice(), other.slice()];
      const taken = new Uint8Array(width * height);
      for (const m of marks) {
        const b0 = markBox(m, width, height)!;
        drawCells(a, width, 1, b0);
        drawCells(b, width, 1, b0);
        for (let y = b0.top; y < b0.top + b0.height; y++) taken.fill(1, y * width + b0.left, y * width + b0.left + b0.width);
      }
      const differ = Array.from(a.keys()).filter((i) => a[i] !== b[i]);
      expect(differ.filter((i) => taken[i])).toEqual([]);
      expect(differ.length).toBeGreaterThan(1000); // where no mark was
    }
  });
});
