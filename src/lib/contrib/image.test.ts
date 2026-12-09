import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { PhotoError, processPhoto, withDecodeSlot } from './image';
import { MAX_UPLOAD_BYTES } from './rules';
import { sniffImageType } from './sniff';
import { makeJpeg, makePng } from './testing/images';

const NOW = new Date('2026-12-09T12:00:00Z');

async function problemOf(input: Buffer): Promise<string | null> {
  try {
    await processPhoto(input, NOW);
    return null;
  } catch (error) {
    return error instanceof PhotoError ? error.problem : String(error);
  }
}

describe('sniffImageType', () => {
  it('knows JPEG, PNG and WebP by their first bytes, and nothing else', async () => {
    expect(sniffImageType(await makeJpeg(300, 300))).toBe('image/jpeg');
    expect(sniffImageType(await makePng(300, 300))).toBe('image/png');
    expect(sniffImageType(await sharp(await makePng(300, 300)).webp().toBuffer())).toBe('image/webp');
    expect(sniffImageType(Buffer.from('GIF89a......'))).toBeNull();
    expect(sniffImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImageType(Buffer.from('RIFF\u0000\u0000\u0000\u0000WAVE', 'latin1'))).toBeNull();
    expect(sniffImageType(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });
});

describe('processPhoto', () => {
  it('re-encodes to WebP within 1600 px and keeps no metadata at all, after reading time and GPS', async () => {
    const input = await makeJpeg(2400, 1800, { dateTimeOriginal: '2026:11:12 09:41:07', offsetTimeOriginal: '+06:00', lat: 24.1047, lng: 90.5933, make: 'SecretPhoneMaker' });
    expect((await sharp(input).metadata()).exif).toBeDefined();
    const out = await processPhoto(input, NOW);
    expect(out.sourceType).toBe('image/jpeg');
    expect(out.capturedAt?.toISOString()).toBe('2026-11-12T03:41:07.000Z');
    expect(out.gps?.lat).toBeCloseTo(24.1047, 5);
    expect([out.full.width, out.full.height]).toEqual([1600, 1200]);
    expect([out.thumb.width, out.thumb.height]).toEqual([480, 360]);
    for (const image of [out.full, out.thumb]) {
      expect(sniffImageType(image.data)).toBe('image/webp');
      const meta = await sharp(image.data).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
      expect(meta.iptc).toBeUndefined();
      expect(meta.icc).toBeUndefined();
      // Not one byte of the EXIF block survives (the RIFF container has no EXIF/XMP chunk either).
      const text = image.data.toString('latin1');
      expect(text).not.toContain('SecretPhoneMaker');
      expect(text).not.toContain('EXIF');
      expect(text).not.toContain('Exif');
      expect(text).not.toContain('XMP');
    }
  });

  it('turns the picture upright by its orientation tag, then forgets the tag', async () => {
    const out = await processPhoto(await makeJpeg(800, 600, { orientation: 6 }), NOW);
    expect([out.full.width, out.full.height]).toEqual([600, 800]);
    expect((await sharp(out.full.data).metadata()).orientation).toBeUndefined();
  });

  it('never enlarges a small photo', async () => {
    const out = await processPhoto(await makeJpeg(640, 480), NOW);
    expect([out.full.width, out.full.height]).toEqual([640, 480]);
    expect(out.capturedAt).toBeNull();
    expect(out.gps).toBeNull();
  });

  it('drops a PNG text chunk', async () => {
    const input = await makePng(400, 300);
    expect(input.toString('latin1')).toContain('secret-phone-owner');
    const out = await processPhoto(input, NOW);
    expect(out.full.data.toString('latin1')).not.toContain('secret-phone-owner');
  });

  it('refuses what is not a photo, whatever it claims to be', async () => {
    expect(await problemOf(Buffer.alloc(0))).toBe('empty');
    expect(await problemOf(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"/>'))).toBe('not_an_image');
    expect(await problemOf(Buffer.from('GIF89a' + 'x'.repeat(2000)))).toBe('not_an_image');
    expect(await problemOf(Buffer.from('%PDF-1.7\n' + 'x'.repeat(2000)))).toBe('not_an_image');
    // A JPEG's start followed by nonsense.
    expect(await problemOf(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4000, 7)]))).toBe('unreadable');
    // A real JPEG cut in half.
    const whole = await makeJpeg(900, 700);
    expect(await problemOf(whole.subarray(0, Math.floor(whole.length / 2)))).toBe('unreadable');
  });

  it('refuses photos too small to show anything, and too big to accept', async () => {
    expect(await problemOf(await makeJpeg(200, 150))).toBe('too_small');
    expect(await problemOf(Buffer.concat([await makeJpeg(300, 300), Buffer.alloc(MAX_UPLOAD_BYTES)]))).toBe('too_big');
  });

  it('refuses a decompression bomb by its pixel count before decoding it', async () => {
    // 10,000 × 10,000 of one colour compresses to almost nothing and would be 400 MB decoded.
    const bomb = await sharp({ create: { width: 10_000, height: 10_000, channels: 3, background: '#000' } }).png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: false });
    expect(bomb.length).toBeLessThan(MAX_UPLOAD_BYTES);
    expect(await problemOf(bomb)).toBe('too_many_pixels');
  });
});

// Review round 3: a 240 × 249,000 strip was stored 2 px wide; uploads decoded without a cap.
describe('photo shape and decoding load', () => {
  it('refuses a strip far longer than it is wide, accepts a panorama', async () => {
    expect(await problemOf(await makePng(240, 2400))).toBe('too_narrow');
    const pano = await processPhoto(await makeJpeg(2400, 480), NOW);
    expect([pano.full.width, pano.full.height]).toEqual([1600, 320]);
  });

  it('decodes at most three at once and answers busy past the queue', async () => {
    let running = 0;
    let most = 0;
    const job = () =>
      withDecodeSlot(async () => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((r) => setTimeout(r, 20));
        running -= 1;
        return 'ok';
      });
    const results = await Promise.allSettled(Array.from({ length: 20 }, job));
    expect(most).toBe(3);
    const busy = results.filter((r) => r.status === 'rejected' && r.reason instanceof PhotoError && r.reason.problem === 'busy');
    expect(busy).toHaveLength(5);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(15);
    // and every slot is given back
    expect(await job()).toBe('ok');
  });
});
