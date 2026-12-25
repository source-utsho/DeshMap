// Turns an uploaded photo into what DeshMap stores and serves (docs/SPEC.md §8): the type is
// decided by the file's first bytes (never by its name or the browser's word), the size and the
// pixel count are bounded, the capture time and GPS are read, and the picture is re-encoded to WebP
// at most 1,600 px (and a 480 px copy) with every piece of metadata left behind. The original is
// never written anywhere.

import 'server-only';
import sharp from 'sharp';
import { readExif } from './exif';
import { MAX_PHOTO_ASPECT, MAX_UPLOAD_BYTES, MAX_UPLOAD_PIXELS, MIN_PHOTO_SIDE, PHOTO_MAX_SIDE, THUMB_MAX_SIDE } from './rules';
import { sniffImageType, type ImageType } from './sniff';

export { sniffImageType, type ImageType };

export type PhotoProblem = 'empty' | 'too_big' | 'not_an_image' | 'unreadable' | 'too_small' | 'too_many_pixels' | 'too_narrow' | 'busy';

export class PhotoError extends Error {
  constructor(readonly problem: PhotoProblem) {
    super(`photo: ${problem}`);
    this.name = 'PhotoError';
  }
}

export interface EncodedImage {
  data: Buffer;
  width: number;
  height: number;
}

export interface ProcessedPhoto {
  sourceType: ImageType;
  sourceBytes: number;
  full: EncodedImage;
  thumb: EncodedImage;
  capturedAt: Date | null;
  gps: { lat: number; lng: number } | null;
}

/** Same as the type sharp itself finds; both must agree or the file is refused. */
const SHARP_FORMAT: Record<ImageType, string> = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' };

/**
 * At most this many photos are decoded at once, and at most `MAX_WAITING` wait for a turn; past
 * that an upload is answered "busy" (503) instead of piling up. A photo near the pixel limit costs
 * about 40 MB and most of a second to decode; without a cap a few addresses could keep gigabytes of
 * decoding going (review round 3).
 */
const MAX_DECODING = 3;
const MAX_WAITING = 12;
let decoding = 0;
const waiting: (() => void)[] = [];

/** Runs `job` when a decoding slot is free; throws PhotoError('busy') when too many already wait. */
export async function withDecodeSlot<T>(job: () => Promise<T>): Promise<T> {
  if (decoding >= MAX_DECODING) {
    if (waiting.length >= MAX_WAITING) throw new PhotoError('busy');
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else {
    decoding += 1;
  }
  try {
    return await job();
  } finally {
    // The slot passes straight to the next in line, or is given back.
    const next = waiting.shift();
    if (next) next();
    else decoding -= 1;
  }
}

/** Upright, at most PHOTO_MAX_SIDE, decoded once: both copies are made from these pixels. */
export async function decode(input: Buffer) {
  const { data, info } = await sharp(input, { limitInputPixels: MAX_UPLOAD_PIXELS, failOn: 'error', autoOrient: true })
    .resize({ width: PHOTO_MAX_SIDE, height: PHOTO_MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, raw: { width: info.width, height: info.height, channels: info.channels } };
}

export async function encode(pixels: Awaited<ReturnType<typeof decode>>, maxSide: number, quality: number): Promise<EncodedImage> {
  const { data, info } = await sharp(pixels.data, { raw: pixels.raw })
    .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
    // Raw pixels carry no EXIF, XMP, IPTC or ICC block, and none is written (sRGB, as decoded).
    .webp({ quality, effort: 4, smartSubsample: true })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

export async function processPhoto(input: Buffer, now: Date = new Date()): Promise<ProcessedPhoto> {
  if (input.length === 0) throw new PhotoError('empty');
  if (input.length > MAX_UPLOAD_BYTES) throw new PhotoError('too_big');
  const sourceType = sniffImageType(input);
  if (!sourceType) throw new PhotoError('not_an_image');

  let meta: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_UPLOAD_PIXELS, failOn: 'error' }).metadata();
  } catch (error) {
    if (error instanceof Error && /pixel limit/i.test(error.message)) throw new PhotoError('too_many_pixels');
    throw new PhotoError('unreadable');
  }
  if (meta.format !== SHARP_FORMAT[sourceType]) throw new PhotoError('not_an_image');
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (width * height > MAX_UPLOAD_PIXELS) throw new PhotoError('too_many_pixels');
  if (Math.min(width, height) < MIN_PHOTO_SIDE) throw new PhotoError('too_small');
  // A strip (240 × 249,000 px was accepted and stored 2 px wide): no photo of a work looks like that.
  if (Math.max(width, height) > MAX_PHOTO_ASPECT * Math.min(width, height)) throw new PhotoError('too_narrow');

  const facts = readExif(meta.exif, now);
  return withDecodeSlot(async () => {
    try {
      const pixels = await decode(input);
      const full = await encode(pixels, PHOTO_MAX_SIDE, 80);
      const thumb = await encode(pixels, THUMB_MAX_SIDE, 72);
      return { sourceType, sourceBytes: input.length, full, thumb, capturedAt: facts.capturedAt, gps: facts.gps };
    } catch {
      throw new PhotoError('unreadable');
    }
  });
}
