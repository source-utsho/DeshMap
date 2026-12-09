// Reads the two things DeshMap keeps from a photo's EXIF block — when it was taken and where —
// before the image is re-encoded without any metadata (docs/SPEC.md §8). A small reader instead of
// a library: three tags, every offset bounds-checked, each directory read at most once, so a
// hostile file can make it give up but never loop or read outside the buffer.
//
// Input: the raw EXIF block as sharp's metadata() returns it ("Exif\0\0" + a TIFF header), or a
// bare TIFF header.

export interface ExifFacts {
  /** DateTimeOriginal (else DateTimeDigitized, else DateTime), as an instant. */
  capturedAt: Date | null;
  /** GPS position, when the camera recorded one that is not 0,0. */
  gps: { lat: number; lng: number } | null;
}

const NONE: ExifFacts = { capturedAt: null, gps: null };

const TAG = {
  DateTime: 0x0132,
  ExifIfd: 0x8769,
  GpsIfd: 0x8825,
  DateTimeOriginal: 0x9003,
  DateTimeDigitized: 0x9004,
  OffsetTimeOriginal: 0x9011,
  OffsetTimeDigitized: 0x9012,
  OffsetTime: 0x9010,
  GpsLatitudeRef: 0x0001,
  GpsLatitude: 0x0002,
  GpsLongitudeRef: 0x0003,
  GpsLongitude: 0x0004,
} as const;

/** Bytes per value of each TIFF field type (1 BYTE … 12 DOUBLE). */
const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
const MAX_ENTRIES = 1000;

interface Entry {
  type: number;
  count: number;
  /** Where the value starts (inside the entry when it fits in 4 bytes). */
  at: number;
}

class Tiff {
  constructor(
    private readonly view: DataView,
    private readonly little: boolean,
  ) {}

  get length(): number {
    return this.view.byteLength;
  }

  u16(at: number): number | null {
    return at >= 0 && at + 2 <= this.length ? this.view.getUint16(at, this.little) : null;
  }

  u32(at: number): number | null {
    return at >= 0 && at + 4 <= this.length ? this.view.getUint32(at, this.little) : null;
  }

  /** The entries of the directory at `offset`, by tag. Null when it does not fit in the buffer. */
  ifd(offset: number): Map<number, Entry> | null {
    const n = this.u16(offset);
    if (n === null || n > MAX_ENTRIES || offset + 2 + n * 12 > this.length) return null;
    const entries = new Map<number, Entry>();
    for (let i = 0; i < n; i++) {
      const base = offset + 2 + i * 12;
      const tag = this.u16(base)!;
      const type = this.u16(base + 2)!;
      const count = this.u32(base + 4)!;
      const size = TYPE_SIZE[type];
      if (!size || count === 0 || count > 1_000_000) continue;
      const bytes = size * count;
      const at = bytes <= 4 ? base + 8 : this.u32(base + 8)!;
      if (at + bytes > this.length) continue;
      if (!entries.has(tag)) entries.set(tag, { type, count, at });
    }
    return entries;
  }

  ascii(e: Entry | undefined): string | null {
    if (!e || (e.type !== 2 && e.type !== 7)) return null;
    let out = '';
    for (let i = 0; i < Math.min(e.count, 64); i++) {
      const c = this.view.getUint8(e.at + i);
      if (c === 0) break;
      out += String.fromCharCode(c);
    }
    return out;
  }

  long(e: Entry | undefined): number | null {
    if (!e) return null;
    if (e.type === 4) return this.u32(e.at);
    if (e.type === 3) return this.u16(e.at);
    return null;
  }

  /** Three unsigned rationals (degrees, minutes, seconds) as decimal degrees. */
  dms(e: Entry | undefined): number | null {
    if (!e || e.type !== 5 || e.count < 3) return null;
    const parts: number[] = [];
    for (let i = 0; i < 3; i++) {
      const num = this.u32(e.at + i * 8);
      const den = this.u32(e.at + i * 8 + 4);
      if (num === null || den === null || den === 0) return null;
      parts.push(num / den);
    }
    const [d, m, s] = parts;
    if (m >= 60 || s >= 60) return null;
    return d + m / 60 + s / 3600;
  }
}

function openTiff(bytes: Uint8Array): { tiff: Tiff; ifd0: number } | null {
  let start = 0;
  // "Exif\0\0" in front of the TIFF header (how JPEG APP1 and sharp hand it over).
  if (bytes.length >= 6 && bytes[0] === 0x45 && bytes[1] === 0x78 && bytes[2] === 0x69 && bytes[3] === 0x66 && bytes[4] === 0 && bytes[5] === 0) start = 6;
  if (bytes.length < start + 8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, bytes.length - start);
  const order = view.getUint16(0, false);
  const little = order === 0x4949; // "II"
  if (!little && order !== 0x4d4d) return null; // "MM"
  if (view.getUint16(2, little) !== 42) return null;
  const tiff = new Tiff(view, little);
  return { tiff, ifd0: view.getUint32(4, little) };
}

const DATE = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/;
const OFFSET = /^([+-])(\d{2}):(\d{2})$/;

/**
 * "2026:11:12 09:41:07" (+ "+06:00" when the camera wrote its offset) as an instant. Without an
 * offset the clock is taken to be Bangladesh time: the photos are of works in Bangladesh, and a
 * phone's camera clock is its local time. Implausible dates (before 1990, more than a day ahead
 * of `now`) are dropped: cameras with an unset clock write 2000:01:01 or 0000:00:00.
 */
export function exifDate(value: string | null, offset: string | null, now: Date = new Date()): Date | null {
  const m = value ? DATE.exec(value.trim()) : null;
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 60) return null;
  const o = offset ? OFFSET.exec(offset.trim()) : null;
  const offsetMin = o ? (o[1] === '-' ? -1 : 1) * (Number(o[2]) * 60 + Number(o[3])) : 6 * 60;
  // 31 February rolls over into March: not a date.
  if (new Date(Date.UTC(y, mo - 1, d)).getUTCMonth() !== mo - 1) return null;
  const ms = Date.UTC(y, mo - 1, d, h, mi, s) - offsetMin * 60_000;
  if (y < 1990 || ms > now.getTime() + 86_400_000) return null;
  return new Date(ms);
}

/** When and where, from a raw EXIF block. Anything unreadable is simply absent. */
export function readExif(raw: Uint8Array | null | undefined, now: Date = new Date()): ExifFacts {
  if (!raw || raw.length < 8 || raw.length > 4 * 1024 * 1024) return NONE;
  const opened = openTiff(raw);
  if (!opened) return NONE;
  const { tiff, ifd0: ifd0Offset } = opened;
  const ifd0 = tiff.ifd(ifd0Offset);
  if (!ifd0) return NONE;

  const exifOffset = tiff.long(ifd0.get(TAG.ExifIfd));
  const exif = exifOffset !== null && exifOffset !== ifd0Offset ? tiff.ifd(exifOffset) : null;
  const gpsOffset = tiff.long(ifd0.get(TAG.GpsIfd));
  const gps = gpsOffset !== null && gpsOffset !== ifd0Offset && gpsOffset !== exifOffset ? tiff.ifd(gpsOffset) : null;

  const capturedAt =
    exifDate(tiff.ascii(exif?.get(TAG.DateTimeOriginal)), tiff.ascii(exif?.get(TAG.OffsetTimeOriginal)), now) ??
    exifDate(tiff.ascii(exif?.get(TAG.DateTimeDigitized)), tiff.ascii(exif?.get(TAG.OffsetTimeDigitized)), now) ??
    exifDate(tiff.ascii(ifd0.get(TAG.DateTime)), tiff.ascii(exif?.get(TAG.OffsetTime)), now);

  let position: ExifFacts['gps'] = null;
  if (gps) {
    const lat = tiff.dms(gps.get(TAG.GpsLatitude));
    const lng = tiff.dms(gps.get(TAG.GpsLongitude));
    const latRef = tiff.ascii(gps.get(TAG.GpsLatitudeRef))?.toUpperCase();
    const lngRef = tiff.ascii(gps.get(TAG.GpsLongitudeRef))?.toUpperCase();
    if (lat !== null && lng !== null && lat <= 90 && lng <= 180 && (lat !== 0 || lng !== 0)) {
      position = {
        lat: Math.round((latRef === 'S' ? -lat : lat) * 1e6) / 1e6,
        lng: Math.round((lngRef === 'W' ? -lng : lng) * 1e6) / 1e6,
      };
    }
  }
  return { capturedAt, gps: position };
}
