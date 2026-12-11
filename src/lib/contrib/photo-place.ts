// The place a photo carries in its own EXIF block, on the phone (docs/LOCATE.md method 8, docs/DESIGN.md
// "Capture and Find it"). A photo straight from a phone's camera app often records where it was
// taken; the server reads that position (src/lib/contrib/image.ts), shows it to moderators only,
// uses it for the photo-yes and clears it at their decision. In the capture flow it is sent only
// when the person turns on "Also send the place stored in the photo": otherwise the photo is drawn
// again on the phone, which keeps the picture and drops every tag, before it is uploaded.
//
// Safe in the browser: the reader (./exif) is pure and bounds-checked.

import { readExif } from './exif';

/** What the phone knows about the place in a photo: a JPEG with GPS, a JPEG without, or another type it does not read. */
export type PhotoPlace = 'gps' | 'none' | 'unknown';

/** How far into a JPEG to look for its EXIF block (it sits in the first APPn segments, each at most 64 KB). */
const HEAD_BYTES = 512 * 1024;

/** The EXIF block of a JPEG ("Exif\0\0" + a TIFF header), as ./exif reads it, or null. */
export function jpegExifBlock(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xff) {
      i++; // fill byte
      continue;
    }
    if (marker === 0xda || marker === 0xd9) return null; // the image data starts: no EXIF before it
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const length = (bytes[i + 2] << 8) | bytes[i + 3];
    if (length < 2) return null;
    const start = i + 4;
    const end = i + 2 + length;
    if (end > bytes.length) return null;
    if (marker === 0xe1 && length >= 8 && bytes[start] === 0x45 && bytes[start + 1] === 0x78 && bytes[start + 2] === 0x69 && bytes[start + 3] === 0x66 && bytes[start + 4] === 0 && bytes[start + 5] === 0) {
      return bytes.subarray(start, end);
    }
    i = end;
  }
  return null;
}

/** Whether a JPEG's bytes carry a GPS position the server would read. */
export function jpegHasPlace(bytes: Uint8Array): boolean {
  return readExif(jpegExifBlock(bytes)).gps !== null;
}

/** What the phone can tell about a chosen photo's stored place. */
export async function photoPlace(photo: Blob): Promise<PhotoPlace> {
  try {
    const head = new Uint8Array(await photo.slice(0, HEAD_BYTES).arrayBuffer());
    if (head[0] !== 0xff || head[1] !== 0xd8) return 'unknown';
    return jpegHasPlace(head) ? 'gps' : 'none';
  } catch {
    return 'unknown';
  }
}

/**
 * The photo drawn again on the phone, as a JPEG with no tags at all (no place, no time), at most
 * `maxSide` pixels on its long side. The browser turns it the way its own orientation tag said
 * first, so it is not sent on its side.
 */
export async function withoutPlace(photo: Blob, maxSide = 2560): Promise<Blob> {
  const bitmap = await createImageBitmap(photo, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('could not redraw'))), 'image/jpeg', 0.9));
}
