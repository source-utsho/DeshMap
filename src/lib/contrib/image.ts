// Turns an uploaded photo into what DeshMap stores and serves (docs/SPEC.md §8): the type is
// decided by the file's first bytes (never by its name or the browser's word), the size and the
// pixel count are bounded, the capture time and GPS are read, and the picture is re-encoded to WebP
// at most 1,600 px (and a 480 px copy) with every piece of metadata left behind. The original is
// never written anywhere.

import 'server-only';
import sharp from 'sharp';
import { readExif } from './exif';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_PIXELS, MIN_PHOTO_SIDE, PHOTO_MAX_SIDE, THUMB_MAX_SIDE } from './rules';
import { sniffImageType, type ImageType } from './sniff';

export { sniffImageType, type ImageType };

export type PhotoProblem = 'empty' | 'too_big' | 'not_an_image' | 'unreadable' | 'too_small' | 'too_many_pixels';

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

async function encode(input: Buffer, maxSide: number, quality: number): Promise<EncodedImage> {
  const { data, info } = await sharp(input, { limitInputPixels: MAX_UPLOAD_PIXELS, failOn: 'error', autoOrient: true })
    .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
    // No keepMetadata()/withMetadata(): sharp writes no EXIF, XMP, IPTC or ICC block (it converts to sRGB).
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

  const facts = readExif(meta.exif, now);
  try {
    const [full, thumb] = await Promise.all([encode(input, PHOTO_MAX_SIDE, 80), encode(input, THUMB_MAX_SIDE, 72)]);
    return { sourceType, sourceBytes: input.length, full, thumb, capturedAt: facts.capturedAt, gps: facts.gps };
  } catch {
    throw new PhotoError('unreadable');
  }
}
