import { describe, expect, it } from 'vitest';
import { exifDate, readExif } from './exif';
import { buildTiff } from './testing/images';

const NOW = new Date('2026-12-09T12:00:00Z');
const withHeader = (tiff: Buffer) => Buffer.concat([Buffer.from('Exif\u0000\u0000', 'latin1'), tiff]);

describe('readExif', () => {
  it('reads the capture time with its offset and the GPS position (little-endian, with the Exif header)', () => {
    const raw = withHeader(buildTiff({ dateTimeOriginal: '2026:11:12 09:41:07', offsetTimeOriginal: '+06:00', lat: 24.1047, lng: 90.5933 }));
    const facts = readExif(raw, NOW);
    expect(facts.capturedAt?.toISOString()).toBe('2026-11-12T03:41:07.000Z');
    expect(facts.gps?.lat).toBeCloseTo(24.1047, 5);
    expect(facts.gps?.lng).toBeCloseTo(90.5933, 5);
  });

  it('reads big-endian files and southern/western positions', () => {
    const facts = readExif(buildTiff({ dateTimeOriginal: '2025:01:02 03:04:05', offsetTimeOriginal: '-03:30', lat: -12.5, lng: -45.25, littleEndian: false }), NOW);
    expect(facts.capturedAt?.toISOString()).toBe('2025-01-02T06:34:05.000Z');
    expect(facts.gps).toEqual({ lat: -12.5, lng: -45.25 });
  });

  it('takes a time without an offset as Bangladesh time', () => {
    const facts = readExif(buildTiff({ dateTimeOriginal: '2026:11:12 09:41:07' }), NOW);
    expect(facts.capturedAt?.toISOString()).toBe('2026-11-12T03:41:07.000Z');
  });

  it('falls back to IFD0 DateTime', () => {
    expect(readExif(buildTiff({ dateTime: '2024:05:06 07:08:09' }), NOW).capturedAt?.toISOString()).toBe('2024-05-06T01:08:09.000Z');
  });

  it('drops a 0,0 position and missing blocks', () => {
    expect(readExif(buildTiff({ lat: 0, lng: 0 }), NOW).gps).toBeNull();
    expect(readExif(buildTiff({ make: 'Phone' }), NOW)).toEqual({ capturedAt: null, gps: null });
    expect(readExif(null)).toEqual({ capturedAt: null, gps: null });
    expect(readExif(new Uint8Array(3))).toEqual({ capturedAt: null, gps: null });
  });

  it('never throws on garbage, truncation or offsets that point outside the buffer', () => {
    const good = buildTiff({ dateTimeOriginal: '2026:11:12 09:41:07', lat: 24.1, lng: 90.5 });
    for (let cut = 0; cut < good.length; cut += 3) expect(() => readExif(good.subarray(0, cut), NOW)).not.toThrow();
    const bad = Buffer.from(good);
    bad.writeUInt32LE(0xfffffff0, 4); // IFD0 far outside
    expect(readExif(bad, NOW)).toEqual({ capturedAt: null, gps: null });
    const loop = Buffer.from(good);
    // An Exif pointer back to IFD0 itself is not followed.
    const n = loop.readUInt16LE(8);
    for (let i = 0; i < n; i++) if (loop.readUInt16LE(10 + i * 12) === 0x8769) loop.writeUInt32LE(8, 10 + i * 12 + 8);
    expect(() => readExif(loop, NOW)).not.toThrow();
    const random = Buffer.alloc(4096);
    for (let i = 0; i < random.length; i++) random[i] = (i * 2654435761) >>> 24;
    random.write('II*\u0000', 0, 'latin1');
    expect(() => readExif(random, NOW)).not.toThrow();
  });
});

describe('exifDate', () => {
  it('refuses unset clocks, impossible dates and the future', () => {
    expect(exifDate('0000:00:00 00:00:00', null, NOW)).toBeNull();
    expect(exifDate('1980:01:01 00:00:00', null, NOW)).toBeNull();
    expect(exifDate('2026:02:31 10:00:00', null, NOW)).toBeNull();
    expect(exifDate('2026:13:01 10:00:00', null, NOW)).toBeNull();
    expect(exifDate('2027:06:01 10:00:00', null, NOW)).toBeNull();
    expect(exifDate('not a date', null, NOW)).toBeNull();
    expect(exifDate('2026:12:09 17:59:00', '+06:00', NOW)?.toISOString()).toBe('2026-12-09T11:59:00.000Z');
  });
});
