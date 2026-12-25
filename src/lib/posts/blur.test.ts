// The blur of a stored photo (network step 3, C17). The pictures are drawn here, none is a photo.

import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { decode, encode, PhotoError, type EncodedImage } from '../contrib/image';
import { blurRegions, type BlurRect } from './blur';

const W = 1600;
const H = 1200;
type Paint = (x: number, y: number) => number;

/** A stored picture (lossless, so a test knows its pixels) of grey levels. */
function picture(paint: Paint, width = W, height = H): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.fill(paint(x, y), (y * width + x) * 3, (y * width + x) * 3 + 3);
  return sharp(data, { raw: { width, height, channels: 3 } }).webp({ lossless: true }).toBuffer();
}

interface Pixels {
  width: number;
  height: number;
  at: (x: number, y: number) => number;
}
async function pixels(image: Buffer): Promise<Pixels> {
  const { data, info } = await sharp(image).raw().toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, at: (x, y) => data[(y * info.width + x) * info.channels + 1] };
}

/** The darkest and the lightest level in a box. */
function range(p: Pixels, x0: number, y0: number, x1: number, y1: number): [number, number] {
  let lo = 255;
  let hi = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) [lo, hi] = [Math.min(lo, p.at(x, y)), Math.max(hi, p.at(x, y))];
  return [lo, hi];
}
const spread = (...a: Parameters<typeof range>) => {
  const [lo, hi] = range(...a);
  return hi - lo;
};

const lines: Paint = (x) => (x % 2 ? 255 : 0);
let striped: Buffer;
/** The same picture through the same encoder with nothing blurred. */
let plain: EncodedImage;
beforeAll(async () => {
  striped = await picture(lines);
  plain = await encode(await decode(striped), 1600, 80);
});

describe('blurRegions', () => {
  it('takes the lines away inside and changes nothing outside', async () => {
    const out = await blurRegions(striped, [{ x: 0.25, y: 0.25, w: 0.5, h: 0.5 }]); // 400–1200 × 300–900
    expect([out.full.width, out.full.height, out.thumb.width, out.thumb.height]).toEqual([1600, 1200, 480, 360]);
    const [full, before] = [await pixels(out.full.data), await pixels(plain.data)];
    // Up to 16 px from the edge the encoder's blocks hold both sides.
    expect(spread(full, 416, 316, 1184, 884)).toBeLessThan(12);
    expect(spread(before, 416, 316, 1184, 884)).toBeGreaterThan(150);
    let worst = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (x < 384 || x >= 1216 || y < 284 || y >= 916) worst = Math.max(worst, Math.abs(full.at(x, y) - before.at(x, y)));
      }
    }
    expect(worst).toBeLessThan(6);
  });

  it('blurs the thumb too', async () => {
    // Bars of 20 px still show in the thumb (6 px each), so their absence there means something.
    const out = await blurRegions(await picture((x) => (Math.floor(x / 20) % 2 ? 255 : 0)), [{ x: 0, y: 0, w: 0.5, h: 1 }]);
    const thumb = await pixels(out.thumb.data);
    expect(spread(thumb, 0, 0, 230, 360)).toBeLessThan(80);
    expect(spread(thumb, 250, 0, 480, 360)).toBeGreaterThan(200);
  });

  it('leaves 10 cells across of a whole photo', async () => {
    const whole = [{ x: 0, y: 0, w: 1, h: 1 }];
    // Bars two to a cell average out: with even 20 cells across they would stand.
    const fine = await pixels((await blurRegions(await picture((x) => (Math.floor((x * 20) / W) % 2 ? 255 : 0)), whole)).full.data);
    expect(spread(fine, 0, 0, W, H)).toBeLessThan(12);
    // Bars of one cell each stay, softer: the photo is not simply painted over.
    const coarse = await pixels((await blurRegions(await picture((x) => (Math.floor((x * 10) / W) % 2 ? 255 : 0)), whole)).full.data);
    expect(spread(coarse, 0, 0, W, H)).toBeGreaterThan(150);
  });

  it('makes no cell smaller than a fiftieth of the photo', async () => {
    // A mark in one square of 32 px, black and white halves together; 12 cells of 2 px would show both.
    const out = await blurRegions(await picture((x) => (x < 816 ? 0 : 255)), [{ x: 804 / W, y: 600 / H, w: 24 / W, h: 4 / H }]);
    const [lo, hi] = range(await pixels(out.full.data), 806, 600, 826, 604);
    expect([lo > 100, hi < 155]).toEqual([true, true]);
  });

  it('leaves the same of two photos that differ only inside the squares, however many marks there are', async () => {
    // Bars of 8 px in a part the size of a face, and the same bars the other way round in each square of 32 px:
    // the averages are equal, all else differs. Marks of 10 and of 4 px side by side gave them away once.
    const inPart = (x: number, y: number) => x >= 640 && x < 832 && y >= 486 && y < 681;
    const bars = await picture((x, y) => (inPart(x, y) && Math.floor(x / 8) % 4 < 2 ? 255 : 0));
    const turned = await picture((x, y) => (inPart(x, y) && Math.floor(x / 8) % 4 >= 2 ? 255 : 0));
    for (const size of [10, 4]) {
      const marks: BlurRect[] = [];
      for (let y = 486; y < 681; y += size) for (let x = 640; x < 832; x += size) marks.push({ x: x / W, y: y / H, w: Math.min(size, 832 - x) / W, h: Math.min(size, 681 - y) / H });
      const [a, b] = [await blurRegions(bars, marks), await blurRegions(turned, marks)];
      expect(a.full.data.equals(b.full.data), `marks of ${size} px`).toBe(true);
      expect(a.thumb.data.equals(b.thumb.data), `marks of ${size} px, small`).toBe(true);
    }
    const [a, b] = [await encode(await decode(bars), 1600, 80), await encode(await decode(turned), 1600, 80)];
    expect(a.data.equals(b.data)).toBe(false);
  }, 30_000); // three seconds of work alone, more on a busy machine

  it('does not bring detail back where a small mark lies in a larger one', async () => {
    // Bars of 64 px: gone in the large mark's cells, still there in the small mark's if it read the clear photo.
    const bars = await picture((x) => (Math.floor(x / 64) % 2 ? 255 : 0));
    const small = { x: 0.4, y: 0.4, w: 0.2, h: 0.2 }; // 640–960 × 480–720, cells of 32 px
    const alone = await pixels((await blurRegions(bars, [small])).full.data);
    expect(spread(alone, 656, 496, 944, 704)).toBeGreaterThan(80);
    const both = await pixels((await blurRegions(bars, [{ x: 0, y: 0, w: 0.8, h: 0.8 }, small])).full.data); // cells of 128 px: two bars
    expect(spread(both, 656, 496, 944, 704)).toBeLessThan(12);
  });

  it('covers every pixel the mark touches, however small', async () => {
    // 2.6 px from 800.2: it touches the pixels 800, 801 and 802.
    const out = await blurRegions(await picture((x, y) => ((x + y) % 2 ? 255 : 0)), [{ x: 800.2 / W, y: 600.2 / H, w: 2.6 / W, h: 2.6 / H }]);
    const p = await pixels(out.full.data);
    expect(spread(p, 800, 600, 803, 603)).toBeLessThan(80);
    expect(spread(await pixels(plain.data), 800, 600, 803, 603)).toBeGreaterThan(150);
  });

  it('clips a rectangle that crosses the edge', async () => {
    const out = await pixels((await blurRegions(striped, [{ x: -0.5, y: 0.75, w: 0.75, h: 9 }])).full.data); // 0–400 × 900–1200
    expect(spread(out, 0, 916, 384, H)).toBeLessThan(12);
    expect(spread(out, 416, 916, W, H)).toBeGreaterThan(150);
    expect(spread(out, 0, 0, 384, 884)).toBeGreaterThan(150);
  });

  it('refuses a rectangle with no area on the photo, and a list with none', async () => {
    const good: BlurRect = { x: 0.1, y: 0.1, w: 0.1, h: 0.1 };
    for (const bad of [{ w: 0 }, { h: 0 }, { w: -0.1 }, { x: 1 }, { y: 1.2 }, { x: -0.1 }, { x: NaN }, { w: Infinity }]) {
      await expect(blurRegions(striped, [good, { ...good, ...bad }]), JSON.stringify(bad)).rejects.toThrow(RangeError);
    }
    await expect(blurRegions(striped, [])).rejects.toThrow(RangeError);
  });

  it('refuses what is not a stored picture', async () => {
    const problem = (input: Buffer) => blurRegions(input, [{ x: 0, y: 0, w: 1, h: 1 }]).then(() => null, (e) => (e instanceof PhotoError ? e.problem : String(e)));
    expect(await problem(Buffer.from('not a picture'))).toBe('not_an_image');
    expect(await problem(await sharp(striped).png().toBuffer())).toBe('not_an_image');
    expect(await problem(plain.data.subarray(0, 2_000))).toBe('unreadable');
  });

  it('blurs 20 rectangles of a full-size photo in under 3 seconds', async () => {
    const rects = Array.from({ length: 20 }, (_, i) => ({ x: (i % 5) / 5, y: Math.floor(i / 5) / 4, w: 0.3, h: 0.3 }));
    const start = performance.now();
    await blurRegions(striped, rects);
    expect(performance.now() - start).toBeLessThan(3_000);
  });

  it('carries no metadata, even from a photo that had some', async () => {
    const tagged = await sharp(striped)
      .withIccProfile('p3')
      .withExif({ IFD0: { Make: 'SecretPhoneMaker' } })
      .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/></x:xmpmeta>')
      .webp()
      .toBuffer();
    const had = await sharp(tagged).metadata();
    expect([had.exif, had.xmp, had.icc].every(Boolean)).toBe(true);
    const out = await blurRegions(tagged, [{ x: 0, y: 0, w: 0.5, h: 0.5 }]);
    for (const image of [out.full, out.thumb]) {
      const meta = await sharp(image.data).metadata();
      expect(meta.format).toBe('webp');
      expect([meta.exif, meta.xmp, meta.icc, meta.iptc]).toEqual([undefined, undefined, undefined, undefined]);
      expect(image.data.toString('latin1')).not.toContain('SecretPhoneMaker');
    }
  });
});
