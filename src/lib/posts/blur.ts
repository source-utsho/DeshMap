// Blurs parts of a stored photo for good (network step 3, SPEC C17; PLAN §2 g). Each marked
// rectangle becomes a few cells (./blur-cells), each the average of its pixels: nothing can sharpen
// what is no longer there. The cells' edges are then softened, which adds nothing either.

import 'server-only';
import sharp from 'sharp';
import { decode, encode, PhotoError, sniffImageType, withDecodeSlot, type EncodedImage } from '../contrib/image';
import { PHOTO_MAX_SIDE, THUMB_MAX_SIDE } from '../contrib/rules';
import { drawCells, markBox, type BlurRect, type MarkBox } from './blur-cells';

export type { BlurRect };

type Pixels = Awaited<ReturnType<typeof decode>>;

function boxOf(rect: BlurRect, width: number, height: number): MarkBox {
  const box = markBox(rect, width, height);
  if (!box) throw new RangeError('blur: a rectangle with no area on the photo');
  return box;
}

/** Replaces one box of `pixels` by its blurred form. */
async function blurBox({ data, raw }: Pixels, box: MarkBox): Promise<void> {
  const { width, channels } = raw;
  drawCells(data, width, channels, box);
  const { left, top, xs, ys } = box;
  // One cell alone has no edges to soften.
  if (xs.length === 2 && ys.length === 2) return;
  // A quarter of a cell. The first one is never the short one at the end.
  const sigma = Math.max(xs[1] - xs[0], ys[1] - ys[0]) / 4;
  // sharp takes a sigma of 0.3 or more: a cell of one pixel, in a photo smaller than any we store.
  const soft = await sharp(data, { raw }).extract({ left, top, width: box.width, height: box.height }).blur(Math.max(0.3, sigma)).raw().toBuffer({ resolveWithObject: true });
  const line = box.width * channels;
  // Before a byte is written: another layout would leave a torn picture.
  if (soft.data.length !== line * box.height) throw new Error('blur: unexpected pixel layout');
  for (let y = 0; y < box.height; y++) soft.data.copy(data, ((top + y) * width + left) * channels, y * line, (y + 1) * line);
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
