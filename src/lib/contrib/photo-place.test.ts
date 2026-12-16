import { describe, expect, it } from 'vitest';
import { jpegExifBlock, jpegHasPlace, photoPlace } from './photo-place';
import { makeJpeg, makePng } from './testing/images';

describe('the place a photo carries, read on the phone', () => {
  it('finds GPS in a JPEG’s EXIF block, as the server would read it', async () => {
    const geotagged = await makeJpeg(400, 300, { lat: 23.7665, lng: 90.2816, dateTimeOriginal: '2026:12:01 10:00:00', orientation: 6 });
    expect(jpegExifBlock(geotagged)).not.toBeNull();
    expect(jpegHasPlace(geotagged)).toBe(true);
    expect(await photoPlace(new Blob([new Uint8Array(geotagged)], { type: 'image/jpeg' }))).toBe('gps');
  });
  it('says none for a JPEG without GPS (a camera still drawn to a canvas has no EXIF at all)', async () => {
    const dated = await makeJpeg(400, 300, { dateTimeOriginal: '2026:12:01 10:00:00' });
    expect(jpegHasPlace(dated)).toBe(false);
    const bare = await makeJpeg(400, 300);
    expect(jpegExifBlock(bare)).toBeNull();
    expect(await photoPlace(new Blob([new Uint8Array(bare)], { type: 'image/jpeg' }))).toBe('none');
  });
  it('does not claim to know for other types, and gives up on broken bytes without throwing', async () => {
    expect(await photoPlace(new Blob([new Uint8Array(await makePng(64, 64))], { type: 'image/png' }))).toBe('unknown');
    expect(jpegExifBlock(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]))).toBeNull();
    expect(jpegExifBlock(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x01]))).toBeNull();
    expect(jpegExifBlock(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
