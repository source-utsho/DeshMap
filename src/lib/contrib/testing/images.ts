// Test photos with real EXIF blocks (capture time, offset, GPS, orientation, a camera make and a
// comment that must not survive), for the unit tests and the end-to-end tests. Not used by the app.

import sharp from 'sharp';

export interface ExifSpec {
  dateTimeOriginal?: string;
  offsetTimeOriginal?: string;
  dateTime?: string;
  lat?: number;
  lng?: number;
  orientation?: number;
  make?: string;
  littleEndian?: boolean;
}

type Field = { tag: number; type: 2 | 3 | 4 | 5; values: string | number[] | [number, number][] };

/** A TIFF structure (what follows "Exif\0\0") with IFD0, the Exif IFD and the GPS IFD. */
export function buildTiff(spec: ExifSpec): Buffer {
  const le = spec.littleEndian ?? true;
  const ascii = (s: string) => s + '\u0000';
  const dms = (v: number): [number, number][] => {
    const a = Math.abs(v);
    const d = Math.floor(a);
    const mFloat = (a - d) * 60;
    const m = Math.floor(mFloat);
    const s = Math.round((mFloat - m) * 60 * 10000);
    return [[d, 1], [m, 1], [s, 10000]];
  };
  const ifd0: Field[] = [];
  if (spec.make) ifd0.push({ tag: 0x010f, type: 2, values: ascii(spec.make) });
  if (spec.orientation) ifd0.push({ tag: 0x0112, type: 3, values: [spec.orientation] });
  if (spec.dateTime) ifd0.push({ tag: 0x0132, type: 2, values: ascii(spec.dateTime) });
  const exif: Field[] = [];
  if (spec.dateTimeOriginal) exif.push({ tag: 0x9003, type: 2, values: ascii(spec.dateTimeOriginal) });
  if (spec.offsetTimeOriginal) exif.push({ tag: 0x9011, type: 2, values: ascii(spec.offsetTimeOriginal) });
  const gps: Field[] = [];
  if (spec.lat !== undefined && spec.lng !== undefined) {
    gps.push({ tag: 0x0001, type: 2, values: ascii(spec.lat < 0 ? 'S' : 'N') });
    gps.push({ tag: 0x0002, type: 5, values: dms(spec.lat) });
    gps.push({ tag: 0x0003, type: 2, values: ascii(spec.lng < 0 ? 'W' : 'E') });
    gps.push({ tag: 0x0004, type: 5, values: dms(spec.lng) });
  }

  // Layout: header (8) | IFD0 | Exif IFD | GPS IFD | data area.
  const ifdSize = (n: number) => 2 + n * 12 + 4;
  const n0 = ifd0.length + (exif.length ? 1 : 0) + (gps.length ? 1 : 0);
  const off0 = 8;
  const offExif = off0 + ifdSize(n0);
  const offGps = offExif + (exif.length ? ifdSize(exif.length) : 0);
  let data = offGps + (gps.length ? ifdSize(gps.length) : 0);
  const buf = Buffer.alloc(data + 512);
  const u16 = (v: number, at: number) => (le ? buf.writeUInt16LE(v, at) : buf.writeUInt16BE(v, at));
  const u32 = (v: number, at: number) => (le ? buf.writeUInt32LE(v, at) : buf.writeUInt32BE(v, at));
  buf.write(le ? 'II' : 'MM', 0, 'latin1');
  u16(42, 2);
  u32(off0, 4);

  const writeIfd = (at: number, fields: Field[]) => {
    const sorted = [...fields].sort((a, b) => a.tag - b.tag);
    u16(sorted.length, at);
    sorted.forEach((f, i) => {
      const e = at + 2 + i * 12;
      u16(f.tag, e);
      u16(f.type, e + 2);
      if (f.type === 2) {
        const s = f.values as string;
        u32(s.length, e + 4);
        if (s.length <= 4) buf.write(s, e + 8, 'latin1');
        else {
          u32(data, e + 8);
          buf.write(s, data, 'latin1');
          data += s.length + (s.length % 2);
        }
      } else if (f.type === 3) {
        u32(1, e + 4);
        u16((f.values as number[])[0], e + 8);
      } else if (f.type === 4) {
        u32(1, e + 4);
        u32((f.values as number[])[0], e + 8);
      } else {
        const r = f.values as [number, number][];
        u32(r.length, e + 4);
        u32(data, e + 8);
        for (const [num, den] of r) {
          u32(num, data);
          u32(den, data + 4);
          data += 8;
        }
      }
    });
    u32(0, at + 2 + sorted.length * 12);
  };

  const pointers: Field[] = [...ifd0];
  if (exif.length) pointers.push({ tag: 0x8769, type: 4, values: [offExif] });
  if (gps.length) pointers.push({ tag: 0x8825, type: 4, values: [offGps] });
  writeIfd(off0, pointers);
  if (exif.length) writeIfd(offExif, exif);
  if (gps.length) writeIfd(offGps, gps);
  return buf.subarray(0, data);
}

/** Puts an APP1 "Exif" segment right after a JPEG's start marker. */
export function withExifSegment(jpeg: Buffer, tiff: Buffer): Buffer {
  const payload = Buffer.concat([Buffer.from('Exif\u0000\u0000', 'latin1'), tiff]);
  const header = Buffer.alloc(4);
  header.writeUInt16BE(0xffe1, 0);
  header.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), header, payload, jpeg.subarray(2)]);
}

/** A photo-like JPEG (a gradient with a few shapes, so it compresses like a photo) with EXIF. */
export async function makeJpeg(width: number, height: number, exif?: ExifSpec): Promise<Buffer> {
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8fb9d6"/><stop offset="1" stop-color="#d9c79a"/></linearGradient></defs>
      <rect width="100%" height="100%" fill="url(#g)"/>
      <rect x="${width * 0.1}" y="${height * 0.55}" width="${width * 0.8}" height="${height * 0.3}" fill="#6b6152"/>
      <circle cx="${width * 0.75}" cy="${height * 0.25}" r="${Math.min(width, height) * 0.12}" fill="#f2d27a"/>
      <rect x="${width * 0.2}" y="${height * 0.35}" width="${width * 0.15}" height="${height * 0.2}" fill="#a2543a"/>
    </svg>`,
  );
  const jpeg = await sharp(svg).jpeg({ quality: 85 }).toBuffer();
  return exif ? withExifSegment(jpeg, buildTiff(exif)) : jpeg;
}

/** A PNG carrying a text chunk ("Comment") that must not survive re-encoding. */
export async function makePng(width: number, height: number): Promise<Buffer> {
  const png = await sharp({ create: { width, height, channels: 3, background: '#4a7c59' } }).png().toBuffer();
  // tEXt chunk inserted after IHDR (8-byte signature + 25-byte IHDR chunk).
  const text = Buffer.from('Comment\u0000secret-phone-owner', 'latin1');
  const chunk = Buffer.alloc(12 + text.length);
  chunk.writeUInt32BE(text.length, 0);
  chunk.write('tEXt', 4, 'latin1');
  text.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(Buffer.concat([Buffer.from('tEXt', 'latin1'), text])), 8 + text.length);
  return Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]);
}

function crc32(bytes: Buffer): number {
  let c = ~0;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}
