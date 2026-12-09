// WOFF2 → TrueType, so the share card can be set in the very font files the site serves
// (src/app/fonts/*.woff2). The card is drawn by sharp (libvips → Pango → HarfBuzz, which shapes
// Bangla conjuncts properly), but the FreeType inside sharp's prebuilt libvips cannot read WOFF2:
// fontconfig scans the file and finds no font. Node has Brotli built in; the rest is the glyf/loca
// (and hmtx) reconstruction of the W3C WOFF2 spec, section 5 — https://www.w3.org/TR/WOFF2/.
// Pure: bytes in, bytes out. Tested on the bundled fonts in woff2.test.ts.

import { brotliDecompressSync } from 'node:zlib';

const KNOWN_TAGS = [
  'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT',
  'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH',
  'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar',
  'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill',
];

/** A cursor over a byte array, big-endian like every font format. */
class Reader {
  pos = 0;
  constructor(
    readonly buf: Buffer,
    readonly start = 0,
    readonly end = buf.length,
  ) {
    this.pos = start;
  }
  private need(n: number) {
    if (this.pos + n > this.end) throw new Error('woff2: read past the end of a stream');
  }
  u8(): number {
    this.need(1);
    return this.buf[this.pos++];
  }
  u16(): number {
    this.need(2);
    const v = this.buf.readUInt16BE(this.pos);
    this.pos += 2;
    return v;
  }
  i16(): number {
    this.need(2);
    const v = this.buf.readInt16BE(this.pos);
    this.pos += 2;
    return v;
  }
  u32(): number {
    this.need(4);
    const v = this.buf.readUInt32BE(this.pos);
    this.pos += 4;
    return v;
  }
  bytes(n: number): Buffer {
    this.need(n);
    const b = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return b;
  }
  /** UIntBase128: 1-5 bytes, 7 bits each, high bit = more follow. */
  base128(): number {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const b = this.u8();
      if (i === 0 && b === 0x80) throw new Error('woff2: base128 with a leading zero');
      value = value * 128 + (b & 0x7f);
      if ((b & 0x80) === 0) return value;
    }
    throw new Error('woff2: base128 longer than 5 bytes');
  }
  /** 255UInt16. */
  u255(): number {
    const code = this.u8();
    if (code === 253) return this.u16();
    if (code === 255) return this.u8() + 253;
    if (code === 254) return this.u8() + 506;
    return code;
  }
}

interface Entry {
  tag: string;
  version: number;
  origLength: number;
  /** Length of the table in the decompressed stream (transformed or not). */
  length: number;
  transformed: boolean;
  offset: number;
}

const withSign = (flag: number, v: number) => (flag & 1 ? v : -v);

/** One point's delta from the triplet encoding (spec 5.2, table 2). */
function triplet(flag: number, r: Reader): [number, number] {
  if (flag < 10) return [0, withSign(flag, ((flag & 14) << 7) + r.u8())];
  if (flag < 20) return [withSign(flag, (((flag - 10) & 14) << 7) + r.u8()), 0];
  if (flag < 84) {
    const b0 = flag - 20;
    const b1 = r.u8();
    return [withSign(flag, 1 + (b0 & 0x30) + (b1 >> 4)), withSign(flag >> 1, 1 + ((b0 & 0x0c) << 2) + (b1 & 0x0f))];
  }
  if (flag < 120) {
    const b0 = flag - 84;
    const x = r.u8();
    const y = r.u8();
    return [withSign(flag, 1 + (Math.floor(b0 / 12) << 8) + x), withSign(flag >> 1, 1 + (((b0 % 12) >> 2) << 8) + y)];
  }
  if (flag < 124) {
    const a = r.u8();
    const b = r.u8();
    const c = r.u8();
    return [withSign(flag, (a << 4) + (b >> 4)), withSign(flag >> 1, ((b & 0x0f) << 8) + c)];
  }
  const a = r.u16();
  const b = r.u16();
  return [withSign(flag, a), withSign(flag >> 1, b)];
}

/** A simple glyph in the TrueType encoding: flags with repeat, x and y as short/long deltas. */
function encodeSimple(endPts: number[], xs: number[], ys: number[], onCurve: boolean[], instructions: Buffer, bbox: [number, number, number, number], overlap: boolean): Buffer {
  const flags: number[] = [];
  const xData: number[] = [];
  const yData: number[] = [];
  let px = 0;
  let py = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - px;
    const dy = ys[i] - py;
    px = xs[i];
    py = ys[i];
    let f = onCurve[i] ? 0x01 : 0;
    if (i === 0 && overlap) f |= 0x40;
    if (dx === 0) f |= 0x10;
    else if (dx >= -255 && dx <= 255) {
      f |= 0x02 | (dx > 0 ? 0x10 : 0);
      xData.push(Math.abs(dx));
    } else xData.push((dx >> 8) & 0xff, dx & 0xff);
    if (dy === 0) f |= 0x20;
    else if (dy >= -255 && dy <= 255) {
      f |= 0x04 | (dy > 0 ? 0x20 : 0);
      yData.push(Math.abs(dy));
    } else yData.push((dy >> 8) & 0xff, dy & 0xff);
    flags.push(f);
  }
  // Repeat runs of the same flag (bit 3), to keep the table close to the original size.
  const packed: number[] = [];
  for (let i = 0; i < flags.length; ) {
    let run = 1;
    while (i + run < flags.length && flags[i + run] === flags[i] && run < 256) run++;
    if (run > 1) {
      packed.push(flags[i] | 0x08, run - 1);
      i += run;
    } else {
      packed.push(flags[i]);
      i += 1;
    }
  }
  const out = Buffer.alloc(10 + 2 * endPts.length + 2 + instructions.length + packed.length + xData.length + yData.length);
  let o = 0;
  o = out.writeInt16BE(endPts.length, o);
  for (const v of bbox) o = out.writeInt16BE(v, o);
  for (const e of endPts) o = out.writeUInt16BE(e, o);
  o = out.writeUInt16BE(instructions.length, o);
  o += instructions.copy(out, o);
  for (const b of [...packed, ...xData, ...yData]) out[o++] = b;
  return out;
}

/** Rebuilds `glyf` and `loca` from the transformed glyf table (spec 5.1). */
function reconstructGlyf(data: Buffer, indexFormat: number): { glyf: Buffer; loca: Buffer; xMins: number[] } {
  const h = new Reader(data);
  h.u16(); // reserved
  const optionFlags = h.u16();
  const numGlyphs = h.u16();
  const fmt = h.u16();
  if (fmt !== indexFormat) indexFormat = fmt;
  const sizes = [h.u32(), h.u32(), h.u32(), h.u32(), h.u32(), h.u32(), h.u32()];
  let at = h.pos;
  const streams = sizes.map((size) => {
    const r = new Reader(data, at, at + size);
    at += size;
    return r;
  });
  const [nContourS, nPointsS, flagS, glyphS, compositeS, bboxS, instrS] = streams;
  const bitmapLen = 4 * Math.floor((numGlyphs + 31) / 32);
  const bboxBitmap = bboxS.bytes(bitmapLen);
  const overlapBitmap = optionFlags & 1 ? new Reader(data, at, data.length).bytes(bitmapLen) : null;
  const bit = (map: Buffer, i: number) => (map[i >> 3] & (0x80 >> (i & 7))) !== 0;

  const glyphs: Buffer[] = [];
  const xMins: number[] = [];
  for (let i = 0; i < numGlyphs; i++) {
    const nContours = nContourS.i16();
    const hasBbox = bit(bboxBitmap, i);
    if (nContours === 0) {
      if (hasBbox) throw new Error(`woff2: empty glyph ${i} with a bounding box`);
      glyphs.push(Buffer.alloc(0));
      xMins.push(0);
      continue;
    }
    if (nContours > 0) {
      const endPts: number[] = [];
      let total = 0;
      for (let c = 0; c < nContours; c++) {
        total += nPointsS.u255();
        endPts.push(total - 1);
      }
      const xs: number[] = [];
      const ys: number[] = [];
      const on: boolean[] = [];
      let x = 0;
      let y = 0;
      for (let p = 0; p < total; p++) {
        const flag = flagS.u8();
        const [dx, dy] = triplet(flag & 0x7f, glyphS);
        x += dx;
        y += dy;
        xs.push(x);
        ys.push(y);
        on.push((flag & 0x80) === 0);
      }
      const instructions = instrS.bytes(glyphS.u255());
      const bbox: [number, number, number, number] = hasBbox
        ? [bboxS.i16(), bboxS.i16(), bboxS.i16(), bboxS.i16()]
        : [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      xMins.push(bbox[0]);
      glyphs.push(encodeSimple(endPts, xs, ys, on, instructions, bbox, !!overlapBitmap && bit(overlapBitmap, i)));
      continue;
    }
    // Composite: the component records are copied as they are.
    if (!hasBbox) throw new Error(`woff2: composite glyph ${i} without a bounding box`);
    const bbox = [bboxS.i16(), bboxS.i16(), bboxS.i16(), bboxS.i16()];
    const start = compositeS.pos;
    let more = true;
    let instructions = false;
    while (more) {
      const flags = compositeS.u16();
      compositeS.u16(); // glyph index
      let skip = flags & 0x0001 ? 4 : 2;
      if (flags & 0x0008) skip += 2;
      else if (flags & 0x0040) skip += 4;
      else if (flags & 0x0080) skip += 8;
      compositeS.bytes(skip);
      if (flags & 0x0100) instructions = true;
      more = (flags & 0x0020) !== 0;
    }
    const records = data.subarray(start, compositeS.pos);
    const instr = instructions ? instrS.bytes(glyphS.u255()) : null;
    const out = Buffer.alloc(10 + records.length + (instr ? 2 + instr.length : 0));
    let o = out.writeInt16BE(-1, 0);
    for (const v of bbox) o = out.writeInt16BE(v, o);
    o += records.copy(out, o);
    if (instr) {
      o = out.writeUInt16BE(instr.length, o);
      instr.copy(out, o);
    }
    xMins.push(bbox[0]);
    glyphs.push(out);
  }

  // Each glyph padded to 4 bytes; loca in the format the head table states.
  const padded = glyphs.map((g) => (g.length % 4 ? Buffer.concat([g, Buffer.alloc(4 - (g.length % 4))]) : g));
  const glyf = Buffer.concat(padded);
  const loca = Buffer.alloc((numGlyphs + 1) * (indexFormat ? 4 : 2));
  let offset = 0;
  for (let i = 0; i <= numGlyphs; i++) {
    if (indexFormat) loca.writeUInt32BE(offset, i * 4);
    else loca.writeUInt16BE(offset / 2, i * 2);
    if (i < numGlyphs) offset += padded[i].length;
  }
  return { glyf, loca, xMins };
}

/** Rebuilds `hmtx` from its transformed form (spec 5.4): left side bearings come from the glyphs' xMin. */
function reconstructHmtx(data: Buffer, numGlyphs: number, numberOfHMetrics: number, xMins: number[]): Buffer {
  const r = new Reader(data);
  const flags = r.u8();
  const advances = Array.from({ length: numberOfHMetrics }, () => r.u16());
  const lsbs = Array.from({ length: numberOfHMetrics }, (_, i) => (flags & 1 ? xMins[i] : r.i16()));
  const extra = Array.from({ length: numGlyphs - numberOfHMetrics }, (_, i) => (flags & 2 ? xMins[numberOfHMetrics + i] : r.i16()));
  const out = Buffer.alloc(4 * numberOfHMetrics + 2 * extra.length);
  let o = 0;
  for (let i = 0; i < numberOfHMetrics; i++) {
    o = out.writeUInt16BE(advances[i], o);
    o = out.writeInt16BE(lsbs[i], o);
  }
  for (const v of extra) o = out.writeInt16BE(v, o);
  return out;
}

function checksum(table: Buffer): number {
  let sum = 0;
  const padded = table.length % 4 ? Buffer.concat([table, Buffer.alloc(4 - (table.length % 4))]) : table;
  for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
  return sum;
}

/** Decodes a WOFF2 font (not a collection) into an sfnt (TrueType/OpenType) font. */
export function woff2ToSfnt(input: Buffer): Buffer {
  const r = new Reader(input);
  if (r.u32() !== 0x774f4632) throw new Error('woff2: not a WOFF2 file');
  const flavor = r.u32();
  if (flavor === 0x74746366) throw new Error('woff2: font collections are not supported');
  r.u32(); // length
  const numTables = r.u16();
  r.u16(); // reserved
  r.u32(); // totalSfntSize
  const compressedSize = r.u32();
  r.bytes(24); // versions, metadata and private blocks

  const entries: Entry[] = [];
  let offset = 0;
  for (let i = 0; i < numTables; i++) {
    const flags = r.u8();
    const index = flags & 0x3f;
    const version = flags >> 6;
    const tag = index === 63 ? r.bytes(4).toString('latin1') : KNOWN_TAGS[index];
    const origLength = r.base128();
    // glyf/loca are transformed unless version 3; every other table is transformed unless version 0.
    const transformed = tag === 'glyf' || tag === 'loca' ? version !== 3 : version !== 0;
    const length = transformed ? r.base128() : origLength;
    entries.push({ tag, version, origLength, length, transformed, offset });
    offset += length;
  }
  const stream = brotliDecompressSync(input.subarray(r.pos, r.pos + compressedSize));
  const raw = (tag: string) => {
    const e = entries.find((x) => x.tag === tag);
    return e ? stream.subarray(e.offset, e.offset + e.length) : null;
  };

  const tables = new Map<string, Buffer>();
  for (const e of entries) if (!e.transformed) tables.set(e.tag, Buffer.from(stream.subarray(e.offset, e.offset + e.length)));
  const glyfEntry = entries.find((e) => e.tag === 'glyf');
  let xMins: number[] = [];
  if (glyfEntry?.transformed) {
    const head = tables.get('head');
    if (!head) throw new Error('woff2: no head table');
    const rebuilt = reconstructGlyf(raw('glyf')!, head.readInt16BE(50));
    tables.set('glyf', rebuilt.glyf);
    tables.set('loca', rebuilt.loca);
    xMins = rebuilt.xMins;
  }
  const hmtxEntry = entries.find((e) => e.tag === 'hmtx');
  if (hmtxEntry?.transformed) {
    const maxp = tables.get('maxp')!;
    const hhea = tables.get('hhea')!;
    tables.set('hmtx', reconstructHmtx(raw('hmtx')!, maxp.readUInt16BE(4), hhea.readUInt16BE(34), xMins));
  }
  // The font's own checksum adjustment is not recomputed: FreeType does not check it.

  const tags = [...tables.keys()].sort();
  const n = tags.length;
  const entrySelector = Math.floor(Math.log2(n));
  const searchRange = 2 ** entrySelector * 16;
  const header = Buffer.alloc(12 + 16 * n);
  header.writeUInt32BE(flavor, 0);
  header.writeUInt16BE(n, 4);
  header.writeUInt16BE(searchRange, 6);
  header.writeUInt16BE(entrySelector, 8);
  header.writeUInt16BE(n * 16 - searchRange, 10);
  const bodies: Buffer[] = [];
  let at = header.length;
  tags.forEach((tag, i) => {
    const table = tables.get(tag)!;
    const rec = 12 + 16 * i;
    header.write(tag, rec, 4, 'latin1');
    header.writeUInt32BE(checksum(table), rec + 4);
    header.writeUInt32BE(at, rec + 8);
    header.writeUInt32BE(table.length, rec + 12);
    const pad = (4 - (table.length % 4)) % 4;
    bodies.push(table, Buffer.alloc(pad));
    at += table.length + pad;
  });
  return Buffer.concat([header, ...bodies]);
}
