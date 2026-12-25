// Blurs parts of a stored photo for good (network step 3, SPEC C17; PLAN §2 g). Each marked
// rectangle is reduced to a few cells (./blur-cells), each cell to the average of its pixels, and
// only those averages are drawn back: nothing can sharpen what is no longer there. The cells'
// edges are then softened, which adds nothing either.

import 'server-only';
import sharp from 'sharp';
import { decode, encode, PhotoError, sniffImageType, withDecodeSlot, type EncodedImage } from '../contrib/image';
import { PHOTO_MAX_SIDE, THUMB_MAX_SIDE } from '../contrib/rules';
import { blurCells, type BlurRect } from './blur-cells';

export type { BlurRect };

type Pixels = Awaited<ReturnType<typeof decode>>;
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The pixels a mark touches, clipped to the photo. Rounded outwards: no marked pixel stays clear. */
function boxOf({ x, y, w, h }: BlurRect, width: number, height: number): Box {
  const [x0, y0, x1, y1] = [Math.max(0, x), Math.max(0, y), Math.min(1, x + w), Math.min(1, y + h)];
  if (![x, y, w, h].every(Number.isFinite) || !(x1 > x0 && y1 > y0)) throw new RangeError('blur: a rectangle with no area on the photo');
  const left = Math.floor(x0 * width);
  const top = Math.floor(y0 * height);
  return { left, top, width: Math.ceil(x1 * width) - left, height: Math.ceil(y1 * height) - top };
}

/** The average of each cell's pixels, as a picture of `cols` × `rows` pixels. (sharp's own reduction also weighs the pixels around a cell.) */
function averages({ data, raw }: Pixels, box: Box, cols: number, rows: number): Buffer {
  const { width, channels } = raw;
  const out = Buffer.alloc(cols * rows * channels);
  const edge = (i: number, side: number, n: number) => Math.round((i * side) / n);
  for (let row = 0; row < rows; row++) {
    const [y0, y1] = [box.top + edge(row, box.height, rows), box.top + edge(row + 1, box.height, rows)];
    for (let col = 0; col < cols; col++) {
      const [x0, x1] = [box.left + edge(col, box.width, cols), box.left + edge(col + 1, box.width, cols)];
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let y = y0; y < y1; y++) {
          const end = (y * width + x1) * channels;
          for (let i = (y * width + x0) * channels + c; i < end; i += channels) sum += data[i];
        }
        out[(row * cols + col) * channels + c] = Math.round(sum / ((x1 - x0) * (y1 - y0)));
      }
    }
  }
  return out;
}

/** Replaces one box of `pixels` by its blurred form. */
async function blurBox(pixels: Pixels, box: Box): Promise<void> {
  const { data, raw } = pixels;
  const { width, height, channels } = raw;
  const { cols, rows } = blurCells(box.width, box.height, Math.max(width, height));
  let tile = sharp(averages(pixels, box, cols, rows), { raw: { width: cols, height: rows, channels } }).resize(box.width, box.height, { fit: 'fill', kernel: 'nearest' });
  // sharp takes a sigma of 0.3 or more; one cell alone has no edges to soften.
  if (cols * rows > 1) tile = tile.blur(Math.max(0.3, Math.min(box.width / cols, box.height / rows) / 4));
  const blurred = await tile.raw().toBuffer({ resolveWithObject: true });
  const line = box.width * channels;
  // Before a byte is written: another layout would leave the clear picture in place, or a torn one.
  if (blurred.data.length !== line * box.height) throw new Error('blur: unexpected pixel layout');
  for (let y = 0; y < box.height; y++) blurred.data.copy(data, ((box.top + y) * width + box.left) * channels, y * line, (y + 1) * line);
}

/**
 * A stored picture (WebP, as processPhoto made it) with `rects` blurred, at both sizes, encoded
 * like any stored photo. Throws RangeError for a rectangle with no area on the photo and for an empty
 * list (nothing blurred must not look like a blur), PhotoError for bytes that are not a stored
 * picture or when too many photos already wait. How many and how large is the caller's rule.
 */
export async function blurRegions(photo: Buffer, rects: readonly BlurRect[]): Promise<{ full: EncodedImage; thumb: EncodedImage }> {
  if (!rects.length) throw new RangeError('blur: no rectangle');
  if (sniffImageType(photo) !== 'image/webp') throw new PhotoError('not_an_image');
  return withDecodeSlot(async () => {
    const pixels = await decode(photo).catch(() => {
      throw new PhotoError('unreadable');
    });
    const boxes = rects.map((rect) => boxOf(rect, pixels.raw.width, pixels.raw.height));
    // One after the other on the same pixels: a small mark inside a larger one averages what is
    // already blurred, and brings no detail back.
    for (const box of boxes) await blurBox(pixels, box);
    return { full: await encode(pixels, PHOTO_MAX_SIDE, 80), thumb: await encode(pixels, THUMB_MAX_SIDE, 72) };
  });
}
