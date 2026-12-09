import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { woff2ToSfnt } from './woff2';

const FONTS = path.join(process.cwd(), 'src', 'app', 'fonts');

function tables(sfnt: Buffer): Map<string, Buffer> {
  const n = sfnt.readUInt16BE(4);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < n; i++) {
    const rec = 12 + 16 * i;
    const tag = sfnt.toString('latin1', rec, rec + 4);
    const offset = sfnt.readUInt32BE(rec + 8);
    const length = sfnt.readUInt32BE(rec + 12);
    expect(offset % 4, `${tag} is 4-byte aligned`).toBe(0);
    expect(offset + length).toBeLessThanOrEqual(sfnt.length);
    out.set(tag, sfnt.subarray(offset, offset + length));
  }
  return out;
}

/** The family name (name id 1, Windows Unicode) from a name table. */
function familyName(name: Buffer): string | null {
  const count = name.readUInt16BE(2);
  const strings = name.readUInt16BE(4);
  for (let i = 0; i < count; i++) {
    const r = 6 + 12 * i;
    const [platform, , , nameId, length, offset] = [0, 2, 4, 6, 8, 10].map((o) => name.readUInt16BE(r + o));
    if (platform === 3 && nameId === 1) return name.subarray(strings + offset, strings + offset + length).swap16().toString('utf16le');
  }
  return null;
}

describe('woff2ToSfnt', () => {
  for (const [file, family, needed] of [
    ['NotoSansBengali-bengali-wght.woff2', 'Noto Sans Bengali', ['GSUB', 'GPOS', 'fvar', 'gvar']],
    ['Inter-latin-wght.woff2', 'Inter', ['GPOS', 'fvar']],
  ] as const) {
    it(`decodes the bundled ${family} into a TrueType font a font engine can read`, () => {
      const sfnt = woff2ToSfnt(readFileSync(path.join(FONTS, file)));
      expect(sfnt.readUInt32BE(0)).toBe(0x00010000);
      const t = tables(sfnt);
      for (const tag of ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'glyf', 'loca', ...needed]) expect(t.has(tag), tag).toBe(true);
      expect(familyName(t.get('name')!)).toBe(family);

      const numGlyphs = t.get('maxp')!.readUInt16BE(4);
      const longLoca = t.get('head')!.readInt16BE(50) === 1;
      const loca = t.get('loca')!;
      const glyf = t.get('glyf')!;
      const offsets = Array.from({ length: numGlyphs + 1 }, (_, i) => (longLoca ? loca.readUInt32BE(i * 4) : loca.readUInt16BE(i * 2) * 2));
      expect(offsets[0]).toBe(0);
      expect(offsets[numGlyphs]).toBe(glyf.length);
      let simple = 0;
      let composite = 0;
      for (let i = 0; i < numGlyphs; i++) {
        expect(offsets[i + 1]).toBeGreaterThanOrEqual(offsets[i]);
        if (offsets[i + 1] === offsets[i]) continue;
        const contours = glyf.readInt16BE(offsets[i]);
        const [xMin, yMin, xMax, yMax] = [2, 4, 6, 8].map((o) => glyf.readInt16BE(offsets[i] + o));
        expect(xMax).toBeGreaterThanOrEqual(xMin);
        expect(yMax).toBeGreaterThanOrEqual(yMin);
        if (contours > 0) simple++;
        else {
          expect(contours).toBe(-1);
          composite++;
        }
      }
      expect(simple).toBeGreaterThan(50);
      // Bangla conjuncts are largely composites of their parts.
      if (family === 'Noto Sans Bengali') expect(composite).toBeGreaterThan(0);

      const hhea = t.get('hhea')!;
      const metrics = hhea.readUInt16BE(34);
      expect(t.get('hmtx')!.length).toBe(4 * metrics + 2 * (numGlyphs - metrics));
    });
  }

  it('refuses what is not WOFF2', () => {
    expect(() => woff2ToSfnt(Buffer.from('not a font at all, just some bytes here...'))).toThrow(/not a WOFF2/);
  });
});
