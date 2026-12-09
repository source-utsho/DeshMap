// The arithmetic of DeshMap's small charts, kept apart from the markup so it can be tested: which
// fiscal years a year chart shows, the classes of a choropleth, the shares of a breakdown.
// Isomorphic and pure.

import { formatFiscalYear, toDigits } from '@/lib/format';
import type { Lang } from '@/lib/i18n';

/* ───────────── fiscal years ───────────── */

const FY = /^(\d{4})-(\d{2})$/;

/** The year a fiscal-year key starts in ("2018-19" → 2018), or null for "unknown" and nonsense. */
export function fyStartYear(key: string): number | null {
  const m = FY.exec(key);
  if (!m) return null;
  const start = Number(m[1]);
  return (start + 1) % 100 === Number(m[2]) ? start : null;
}

/** "2018-19" → "১৮-১৯" / "18-19": the short label under a column. */
export function fyShort(key: string, lang: Lang): string {
  const start = fyStartYear(key);
  if (start === null) return formatFiscalYear(key, lang);
  return toDigits(`${String(start % 100).padStart(2, '0')}-${String((start + 1) % 100).padStart(2, '0')}`, lang);
}

export interface YearAmount {
  /** "2018-19", or anything else for works without a fiscal year. */
  key: string;
  n: number;
  /** Taka; 0 when nothing was published. */
  taka: number;
}

export interface YearBucket {
  n: number;
  taka: number;
}

export interface YearSeries {
  /** Consecutive fiscal years, oldest first, ending with the current one; gaps filled with zeros. */
  bars: (YearAmount & { partial: boolean })[];
  /** Folded out of the chart, and said under it: years before the window, after the current year, none. */
  before: YearBucket;
  after: YearBucket;
  unknown: YearBucket;
}

function fyKey(start: number): string {
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/**
 * The fiscal years a chart shows: at most `span` of them, ending with the current (partial) year,
 * starting with the first that has a work. Years before that window, later years (plans for next
 * year, and typing errors such as 2078-79) and works without a year are counted apart, so the chart
 * never silently drops them. Missing years inside the window are zeros: a gap in time is a fact.
 */
export function yearSeries(rows: readonly YearAmount[], options: { current: string; span?: number }): YearSeries {
  const span = Math.max(1, options.span ?? 15);
  const current = fyStartYear(options.current);
  if (current === null) throw new Error(`not a fiscal year: ${options.current}`);
  const first = current - span + 1;
  const empty = (): YearBucket => ({ n: 0, taka: 0 });
  const out: YearSeries = { bars: [], before: empty(), after: empty(), unknown: empty() };
  const inWindow = new Map<number, YearBucket>();
  for (const row of rows) {
    const start = fyStartYear(row.key);
    const bucket =
      start === null ? out.unknown : start < first ? out.before : start > current ? out.after : (inWindow.get(start) ?? inWindow.set(start, empty()).get(start)!);
    bucket.n += row.n;
    bucket.taka += Number.isFinite(row.taka) ? row.taka : 0;
  }
  const withWorks = [...inWindow].filter(([, b]) => b.n > 0).map(([y]) => y);
  if (withWorks.length === 0) return out;
  for (let y = Math.min(...withWorks); y <= current; y++) {
    const b = inWindow.get(y) ?? empty();
    out.bars.push({ key: fyKey(y), n: b.n, taka: b.taka, partial: y === current });
  }
  return out;
}

/**
 * Which column labels fit: 'always' on a phone, 'wide' only on a wider screen, else 'never'. The
 * current year is always labelled, and every k-th year back from it, so the labels stay evenly
 * spaced whatever the number of columns.
 */
export function labelTier(index: number, count: number): 'always' | 'wide' | 'never' {
  const fromEnd = count - 1 - index;
  // The phone's step is a multiple of the wide step: the phone's labels are a regular subset.
  const wide = Math.max(1, Math.ceil(count / 10));
  const narrow = wide * Math.max(1, Math.ceil(Math.ceil(count / 5) / wide));
  if (fromEnd % narrow === 0) return 'always';
  if (fromEnd % wide === 0) return 'wide';
  return 'never';
}

/* ───────────── choropleth classes ───────────── */

/**
 * Quantile breaks over the positive values (DESIGN "Colour": quantile breaks, a 5-step ramp): the
 * lower bound of each class after the first. Fewer classes when there are few distinct values.
 */
export function quantileBreaks(values: readonly number[], classes = 5): number[] {
  const sorted = [...new Set(values.filter((v) => Number.isFinite(v) && v > 0))].sort((a, b) => a - b);
  const k = Math.min(classes, sorted.length);
  if (k <= 1) return [];
  const breaks: number[] = [];
  for (let i = 1; i < k; i++) {
    const b = sorted[Math.floor((i * sorted.length) / k)];
    if (b !== undefined && b !== breaks.at(-1)) breaks.push(b);
  }
  return breaks;
}

/** The class of a value: 0 for the lowest class, breaks.length for the highest. */
export function classOf(value: number, breaks: readonly number[]): number {
  let c = 0;
  while (c < breaks.length && value >= breaks[c]) c++;
  return c;
}

/** The lowest and highest value that fall in each class, for the legend. */
export function classRanges(values: readonly number[], breaks: readonly number[]): { min: number; max: number }[] {
  const ranges: { min: number; max: number }[] = [];
  for (const v of values) {
    if (!(Number.isFinite(v) && v > 0)) continue;
    const c = classOf(v, breaks);
    const r = ranges[c];
    ranges[c] = r ? { min: Math.min(r.min, v), max: Math.max(r.max, v) } : { min: v, max: v };
  }
  return Array.from({ length: breaks.length + 1 }, (_, i) => ranges[i]).filter((r): r is { min: number; max: number } => r !== undefined);
}

/**
 * Ink of each class of the 5-step single-hue ramp, as a share of the accent mixed into the quiet
 * surface. The first step is light but never the surface itself — "a little" is not "none" — and
 * clears 2:1 against the page in both themes (dataviz ordinal check; scales.test.ts).
 */
export const RAMP_SHARES = [40, 55, 70, 85, 100] as const;

/**
 * How exactly a work is placed, as an ordinal ramp of the river hue: exact places in full ink,
 * vaguer ones lighter (P6, not placed, is grey). Same checks as RAMP_SHARES.
 */
export const PRECISION_SHARES = { 1: 100, 2: 86, 3: 72, 4: 58, 5: 44 } as const;

/** The ramp step of a class when there are `count` classes, spread over the whole ramp. */
export function rampShare(cls: number, count: number): number {
  if (count <= 1) return RAMP_SHARES[RAMP_SHARES.length - 1];
  const i = Math.round((cls * (RAMP_SHARES.length - 1)) / (count - 1));
  return RAMP_SHARES[Math.min(Math.max(i, 0), RAMP_SHARES.length - 1)];
}

/* ───────────── shares ───────────── */

/** value / max as a bar length 0–1; a value that exists is never drawn as nothing. */
export function barShare(value: number | null | undefined, max: number, floor = 0.015): number {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0 || !(max > 0)) return 0;
  return Math.min(1, Math.max(value / max, floor));
}
