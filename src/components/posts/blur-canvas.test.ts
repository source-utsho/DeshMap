import { describe, expect, it } from 'vitest';
import { markBox, type BlurRect } from '@/lib/posts/blur-cells';
import { blurPixels, boxed, FINGER, markBetween, middleMark, moved, resized, type Size } from './blur-canvas';

// The blur a member puts on their own photo, without a browser (docs/specs/network-3-posts, C17): the
// pixels, and where a mark goes. The squares and the cells themselves: src/lib/posts/blur-cells.test.ts.

/** Its squares are 16 px wide and 16 or 17 high. */
const PHOTO: Size = { width: 800, height: 600 };
/** The same on a phone 360 px wide: a finger is 98 px of the photo. */
const SHOWN: Size = { width: 360, height: 270 };

/** A grey picture, four numbers a pixel. */
function picture(at: (x: number, y: number) => number, { width, height } = PHOTO): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([at(x, y), at(x, y), at(x, y), 255], (y * width + x) * 4);
  return data;
}
const blurred = (data: Uint8ClampedArray, marks: readonly BlurRect[], photo = PHOTO) => {
  const copy = data.slice();
  blurPixels(copy, photo, marks);
  return copy;
};
const noise = picture((x, y) => {
  const n = Math.imul(y * PHOTO.width + x + 1, 0x9e3779b1);
  return Math.imul(n ^ (n >>> 15), 0x85ebca6b) >>> 24;
});
const boxOf = (mark: BlurRect, photo = PHOTO) => markBox(mark, photo.width, photo.height)!;
const inside = (mark: BlurRect, x: number, y: number) => {
  const { left, top, width, height } = boxOf(mark);
  return x >= left && x < left + width && y >= top && y < top + height;
};
/** How much two pixels beside each other differ in a part, across and down. */
function detail(data: Uint8ClampedArray, mark: BlurRect): number {
  const { left, top, width, height } = boxOf(mark);
  const at = (x: number, y: number) => data[(y * PHOTO.width + x) * 4]!;
  let sum = 0;
  for (let y = top; y < top + height - 1; y++) for (let x = left; x < left + width - 1; x++) sum += Math.abs(at(x, y) - at(x + 1, y)) + Math.abs(at(x, y) - at(x, y + 1));
  return sum / ((width - 1) * (height - 1) * 2);
}

const FACE: BlurRect = { x: 0.4, y: 0.4, w: 0.15, h: 0.2 };
const WHOLE: BlurRect = { x: 0, y: 0, w: 1, h: 1 };

describe('blurring the pixels', () => {
  it('changes the marked squares and nothing round them', () => {
    const out = blurred(noise, [FACE]);
    let same = 0;
    for (let y = 0; y < PHOTO.height; y++) {
      for (let x = 0; x < PHOTO.width; x++) {
        const i = (y * PHOTO.width + x) * 4;
        if (!inside(FACE, x, y)) expect(out[i] === noise[i] && out[i + 3] === 255, `${x}, ${y}`).toBe(true);
        else if (out[i] === noise[i]) same++;
      }
    }
    const { width, height } = boxOf(FACE);
    expect(same / (width * height)).toBeLessThan(0.05);
  });

  it.each([['a face', FACE], ['the whole photo', WHOLE], ['one square', { x: 0.5, y: 0.5, w: 0.001, h: 0.001 }]])('leaves less than a sixteenth of the detail: %s', (_, mark) => {
    const before = detail(noise, mark);
    expect(before).toBeGreaterThan(50);
    expect(detail(blurred(noise, [mark]), mark)).toBeLessThan(before / 16);
  });

  it('leaves the same of two photos whose squares have the same average, whatever the marks', () => {
    // Bars half a square wide, and the same bars the other way round: all that a reader could know is in them.
    const bars = (turn: number) => picture((x) => (Math.floor(x / 8) % 2 === turn ? 255 : 0));
    const marks = [FACE, { x: 0.41, y: 0.41, w: 0.02, h: 0.02 }, { x: 0.53, y: 0.3, w: 0.1, h: 0.4 }];
    const [a, b] = [blurred(bars(0), marks), blurred(bars(1), marks)];
    for (const mark of marks) {
      const { left, top, width, height } = boxOf(mark);
      for (let y = top; y < top + height; y++) {
        const row = (y * PHOTO.width + left) * 4;
        expect(a.slice(row, row + width * 4)).toEqual(b.slice(row, row + width * 4));
      }
    }
  });

  it('softens the cells: black beside white has no hard line, and is still darker and lighter', () => {
    // One cell of the whole photo is 10 squares.
    const out = blurred(picture((x) => (Math.floor(x / 160) % 2 ? 255 : 0)), [WHOLE]);
    const row = Array.from({ length: PHOTO.width }, (_, x) => out[(300 * PHOTO.width + x) * 4]!);
    expect(Math.max(...row.slice(1).map((v, x) => Math.abs(v - row[x]!)))).toBeLessThan(16);
    expect(Math.min(...row)).toBeLessThan(40);
    expect(Math.max(...row)).toBeGreaterThan(215);
  });

  it('softens a part within itself: nothing of what stands beside it comes in', () => {
    const { left, top, width, height } = boxOf(FACE);
    const out = blurred(picture((x, y) => (inside(FACE, x, y) ? 0 : 255)), [FACE]);
    for (let y = top; y < top + height; y++) for (let x = left; x < left + width; x++) expect(out[(y * PHOTO.width + x) * 4]).toBe(0);
  });

  it('brings nothing back where a small mark lies in a large one, or a large one over a small one', () => {
    const large = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
    // Bars of two squares: gone in the cells of the large mark, there to see in those of the small one.
    const bars = picture((x) => (Math.floor(x / 32) % 2 ? 255 : 0));
    const small = { x: 0.4, y: 0.4, w: 0.2, h: 0.2 };
    const alone = detail(blurred(bars, [small]), small);
    for (const marks of [[large, small], [small, large]]) expect(detail(blurred(bars, marks), small)).toBeLessThan(alone / 2);
  });

  it('blurs a mark at the edge up to the edge', () => {
    const corner = { x: 0.9, y: 0.9, w: 0.5, h: 0.5 };
    expect(boxOf(corner)).toMatchObject({ left: 720, width: 80 });
    expect(detail(blurred(noise, [corner]), corner)).toBeLessThan(detail(noise, corner) / 16);
  });
});

describe('a mark', () => {
  const pixels = (mark: BlurRect | null, photo = PHOTO) => {
    const { left, top, width, height } = boxOf(mark!, photo);
    return [left, top, left + width, top + height];
  };

  it('goes from where the finger came down to where it went up, whichever way it was drawn', () => {
    const [a, b] = [{ x: 90, y: 90 }, { x: 180, y: 180 }];
    const mark = markBetween(a, b, SHOWN, PHOTO)!;
    expect(pixels(mark)).toEqual([192, 194, 400, 405]); // 200 to 400 across and down, in whole squares
    expect(markBetween(b, a, SHOWN, PHOTO)).toEqual(mark);
    expect(markBetween({ x: 180, y: 90 }, { x: 90, y: 180 }, SHOWN, PHOTO)).toEqual(mark);
  });

  it('is as large as a finger at least: a tap marks a part round itself', () => {
    for (const to of [{ x: 180, y: 135 }, { x: 183, y: 131 }]) {
      const { x, y, w, h } = markBetween({ x: 180, y: 135 }, to, SHOWN, PHOTO)!;
      expect(w * SHOWN.width).toBeGreaterThanOrEqual(FINGER);
      expect(h * SHOWN.height).toBeGreaterThanOrEqual(FINGER);
      expect([Math.abs(x + w / 2 - 0.5) < 0.03, Math.abs(y + h / 2 - 0.5) < 0.04]).toEqual([true, true]);
    }
    // A photo narrower than a finger is marked from side to side.
    expect(markBetween({ x: 10, y: 10 }, { x: 10, y: 10 }, { width: 20, height: 400 }, { width: 80, height: 1600 })).toMatchObject({ x: 0, w: 1 });
  });

  it('stays inside the photo at its edges and corners, whole', () => {
    for (const [from, to, edges] of [
      [{ x: 0, y: 0 }, { x: 0, y: 0 }, [0, 0]],
      [{ x: 40, y: 40 }, { x: -200, y: -90 }, [0, 0]],
      [{ x: 359, y: 269 }, { x: 359, y: 269 }, [1, 1]],
      [{ x: 340, y: 5 }, { x: 900, y: 0 }, [1, 0]],
    ] as const) {
      const { x, y, w, h } = markBetween(from, to, SHOWN, PHOTO)!;
      expect([x, y, 1 - x - w, 1 - y - h].every((gap) => gap >= 0)).toBe(true);
      expect([edges[0] ? x + w : x, edges[1] ? y + h : y]).toEqual(edges);
      expect(Math.min(w * SHOWN.width, h * SHOWN.height)).toBeGreaterThanOrEqual(FINGER);
    }
  });

  it('is what is blurred: read again, by the server too, it takes the same squares', () => {
    for (const photo of [PHOTO, { width: 1600, height: 1200 }, { width: 1201, height: 777 }, { width: 900, height: 1600 }, { width: 247, height: 240 }]) {
      for (let i = 0; i < 200; i++) {
        const at = (n: number) => ((i * n) % 97) / 97;
        const mark = boxed({ x: at(31), y: at(17), w: 0.01 + at(7) / 2, h: 0.01 + at(11) / 2 }, photo)!;
        // As large as the box, on the photo's own pixels: nobody sees a smaller one than will be blurred.
        expect([mark.x * photo.width, mark.y * photo.height, (mark.x + mark.w) * photo.width, (mark.y + mark.h) * photo.height].map((edge) => Math.round(edge * 100) / 100)).toEqual(pixels(mark, photo));
        expect(boxed(JSON.parse(JSON.stringify(mark)) as BlurRect, photo), `${photo.width}×${photo.height}, ${i}`).toEqual(mark);
      }
    }
    expect(boxed({ x: 2, y: 0, w: 1, h: 1 }, PHOTO)).toBeNull();
    expect(markBetween({ x: 1, y: 1 }, { x: 9, y: 9 }, { width: 0, height: 0 }, PHOTO)).toBeNull();
  });

  it('moves by one square at a time and keeps its size, up to the edge', () => {
    const start = boxed({ x: 0.5, y: 0.5, w: 0.1, h: 0.1 }, PHOTO)!;
    const [left, top, right, bottom] = pixels(start);
    expect(pixels(moved(start, 1, 0, PHOTO))).toEqual([left! + 16, top, right! + 16, bottom]);
    expect(pixels(moved(start, -1, 0, PHOTO))).toEqual([left! - 16, top, right! - 16, bottom]);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const cells = (mark: BlurRect) => [boxOf(mark).xs.length, boxOf(mark).ys.length];
      let mark = start;
      const seen = new Set<string>();
      for (let i = 0; i < 60; i++) {
        seen.add(JSON.stringify(mark));
        mark = moved(mark, dx, dy, PHOTO);
        expect(cells(mark)).toEqual(cells(start));
      }
      expect(moved(mark, dx, dy, PHOTO)).toEqual(mark);
      expect(dx > 0 ? mark.x + mark.w : dx < 0 ? mark.x : dy > 0 ? mark.y + mark.h : mark.y).toBe(dx + dy > 0 ? 1 : 0);
      expect(seen.size, 'it went on at each press').toBeGreaterThan(14);
      // And back again, square by square.
      expect(pixels(moved(moved(start, dx, dy, PHOTO), -dx, -dy, PHOTO))).toEqual(pixels(start));
    }
  });

  it('grows and shrinks by a square on every side, never larger than the photo or smaller than a finger', () => {
    const start = middleMark(SHOWN, PHOTO, [])!;
    const [left, top, right, bottom] = pixels(start);
    const larger = resized(start, 1, SHOWN, PHOTO);
    expect(pixels(larger).map((edge, i) => Math.round(Math.abs(edge - [left, top, right, bottom][i]!) / 16))).toEqual([1, 1, 1, 1]);
    expect(pixels(resized(larger, -1, SHOWN, PHOTO))).toEqual(pixels(start));
    let mark = start;
    for (let i = 0; i < 60; i++) mark = resized(mark, 1, SHOWN, PHOTO);
    expect(mark).toEqual(WHOLE);
    for (let i = 0; i < 60; i++) mark = resized(mark, -1, SHOWN, PHOTO);
    expect(mark.w * SHOWN.width).toBeGreaterThanOrEqual(FINGER);
    expect(mark.h * SHOWN.height).toBeGreaterThanOrEqual(FINGER);
    expect(mark.w * SHOWN.width).toBeLessThan(FINGER + 3 * 7.4);
  });

  it('in the middle does not hide the one that lies there', () => {
    const first = middleMark(SHOWN, PHOTO, [])!;
    expect([Math.abs(first.x + first.w / 2 - 0.5) < 0.02, Math.abs(first.y + first.h / 2 - 0.5) < 0.03]).toEqual([true, true]);
    const marks = [first];
    for (let i = 0; i < 4; i++) marks.push(middleMark(SHOWN, PHOTO, marks)!);
    expect(new Set(marks.map((mark) => JSON.stringify(mark))).size).toBe(5);
    // Where every place is taken it still gives one: a second press is no harm.
    const small = { width: 60, height: 60 };
    expect(middleMark(small, PHOTO, [WHOLE, middleMark(small, PHOTO, [])!])).not.toBeNull();
  });
});
