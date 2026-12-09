// A lot's number and unit as the source prints them, in the reader's words where they are known
// (review round 4: Bangla pages read "লট Single:" and "পরিমাণ ২ Place").

import type { Lang } from './lang';

/** What a lot's "lot_no" says: one lot only, a number, or something else printed as it is. */
export type LotNo = { kind: 'single' } | { kind: 'number'; n: string } | { kind: 'raw'; text: string };

export function lotNo(no: string | null | undefined, index: number): LotNo {
  const raw = (no ?? '').trim();
  if (/^single(\s+lot)?\.?$/i.test(raw)) return { kind: 'single' };
  // "1", "01.", "1.00", "Lot-01", "Lot 2"
  const m = /^(?:lot\s*[-–]?\s*)?0*(\d{1,3})(?:\.0*)?\.?$/i.exec(raw);
  if (m) return { kind: 'number', n: m[1] === '' ? '0' : m[1] };
  if (raw === '' || /^(n\/?a|nil|none|-+)$/i.test(raw)) return { kind: 'number', n: String(index + 1) };
  return { kind: 'raw', text: raw };
}

const BN_UNITS: [RegExp, string][] = [
  [/^(nos?|numbers?|each|items?|pcs|pieces?|units?)$/, 'টি'],
  [/^(m|meters?|metres?|rm|rmt|r\.?m)$/, 'মিটার'],
  [/^(km|kilometers?|kilometres?)$/, 'কিলোমিটার'],
  [/^lots?$/, 'লট'],
  [/^jobs?$/, 'কাজ'],
  [/^(ls|l\.s|lump ?sum)$/, 'থোক'],
  [/^packages?$/, 'প্যাকেজ'],
  [/^sets?$/, 'সেট'],
  [/^places?$/, 'জায়গা'],
  [/^(sqm|sq\.? ?m|m2)$/, 'বর্গমিটার'],
  [/^(cum|cu\.? ?m|m3)$/, 'ঘনমিটার'],
];

/**
 * The unit in the reader's language: a known unit in Bangla on Bangla pages; anything else, and
 * every unit on English pages, as printed (`asPublished`, to be marked as English text).
 */
export function lotUnit(unit: string | null | undefined, lang: Lang): { text: string; asPublished: boolean } | null {
  const raw = (unit ?? '').trim();
  if (!raw) return null;
  if (lang === 'en') return { text: raw, asPublished: false };
  const key = raw.toLowerCase().replace(/\.+$/, '').trim();
  for (const [re, bn] of BN_UNITS) if (re.test(key)) return { text: bn, asPublished: false };
  return { text: raw, asPublished: true };
}
