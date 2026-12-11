// How the map counts works per place: the same rule as a place's feed (src/lib/data/works.ts), so a
// count chip and the feed's section totals are the same number (docs/SPEC.md §1 "the feed and the
// map always agree"). Pure functions over typed arrays; the server loads the rows (./server/data.ts).
//
// The rows are `pub.work_place` rows of one feed stage, sorted by work, each with the work's own
// columns the filters need. A work counts once in every place it has a row in — once in an upazila
// even when it has rows in two of its unions — and once in each ancestor, with its whole value
// (values are not split between places, as in `pub.place_summary`).

import type { FeedFilters } from '../data/filters';
import { WORK_TYPES, type WorkType } from '../i18n/glossary';

/** The rows of one stage, column by column. Place columns hold indexes into the place list (-1 = none). */
export interface StageRows {
  length: number;
  work: Float64Array;
  district: Int16Array;
  upazila: Int16Array;
  union: Int16Array;
  /** `work_place.sort_date` as days since 1970-01-01, NO_DAY when there is none. */
  sortDay: Int32Array;
  /** Index into WORK_TYPES; 255 = not classified. */
  type: Uint8Array;
  /** First year of the fiscal year ("2026-27" → 2026); -1 = none. */
  fy: Int16Array;
  /** Taka; NaN = not published. */
  value: Float64Array;
  /**
   * 1 when there is no site left to find: the work has an exact site somewhere (`work.best_precision`
   * 1 or 2: a pin or a road line), or it is a purchase, which has none (`work.site_kind`, docs/LOCATE.md
   * method 2).
   */
  settled: Uint8Array;
}

export const NO_DAY = -2147483648;
export const NO_TYPE = 255;

export function emptyStageRows(length: number): StageRows {
  return {
    length,
    work: new Float64Array(length),
    district: new Int16Array(length).fill(-1),
    upazila: new Int16Array(length).fill(-1),
    union: new Int16Array(length).fill(-1),
    sortDay: new Int32Array(length).fill(NO_DAY),
    type: new Uint8Array(length).fill(NO_TYPE),
    fy: new Int16Array(length).fill(-1),
    value: new Float64Array(length).fill(Number.NaN),
    settled: new Uint8Array(length),
  };
}

/** "2026-12-09" → days since 1970-01-01. */
export function dayNumber(isoDate: string): number {
  return Math.round(Date.parse(`${isoDate}T00:00:00Z`) / 86_400_000);
}

export function workTypeIndex(type: string | null): number {
  const i = WORK_TYPES.indexOf(type as WorkType);
  return i < 0 ? NO_TYPE : i;
}

/** "2026-27" → 2026; anything else → -1. */
export function fiscalYearStartOf(fy: string | null | undefined): number {
  const m = fy ? /^(\d{4})-\d{2}$/.exec(fy) : null;
  return m ? Number(m[1]) : -1;
}

/** Who a count is for: the place list's parents, so a district's count reaches its division. */
export interface PlaceTree {
  size: number;
  /** For a district: the index of its division, else -1. */
  divisionOf: Int16Array;
  /** The country's index (every work counts there, placed or not). */
  national: number;
}

/** Works and their value per place, indexed like the place list. */
export interface Counts {
  n: Int32Array;
  taka: Float64Array;
  /** Of `n`, how many have a published value (taka with none of them published is "no data", not zero). */
  valued: Int32Array;
  /**
   * Of `n`, how many have no site left to find: an exact site (a pin or a road line) somewhere, or a
   * purchase. `n - settled` is what the live map's "Find it" chip counts: works with a site that is
   * not known yet (docs/DESIGN.md "Live map").
   */
  settled: Int32Array;
}

export function emptyCounts(size: number): Counts {
  return { n: new Int32Array(size), taka: new Float64Array(size), valued: new Int32Array(size), settled: new Int32Array(size) };
}

/**
 * The filter a row's work must pass: the same conditions as the feed's (src/lib/data/works.ts
 * `workFilterCondition`, and the open-tender section's "closing today or later").
 */
export function rowFilter(filters: FeedFilters, options: { fromDay?: number } = {}): (rows: StageRows, i: number) => boolean {
  const types = filters.workTypes?.length ? new Set(filters.workTypes.map((t) => WORK_TYPES.indexOf(t))) : null;
  const fyFrom = filters.fyFrom ? fiscalYearStartOf(filters.fyFrom) : null;
  const fyTo = filters.fyTo ? fiscalYearStartOf(filters.fyTo) : null;
  const min = filters.minTaka;
  const max = filters.maxTaka;
  const fromDay = options.fromDay;
  return (rows, i) => {
    if (fromDay !== undefined && (rows.sortDay[i] === NO_DAY || rows.sortDay[i] < fromDay)) return false;
    if (types && !types.has(rows.type[i])) return false;
    const fy = rows.fy[i];
    if (fyFrom !== null && (fy < 0 || fy < fyFrom)) return false;
    if (fyTo !== null && (fy < 0 || fy > fyTo)) return false;
    // NaN fails every comparison, as NULL does in SQL: a work with no value is not in a value range.
    if (min !== undefined && !(rows.value[i] >= min)) return false;
    if (max !== undefined && !(rows.value[i] <= max)) return false;
    return true;
  };
}

/** Adds the works of `rows` that pass `keep` to `into`: once per place, once per work. */
export function countRows(rows: StageRows, tree: PlaceTree, keep: (rows: StageRows, i: number) => boolean, into: Counts): Counts {
  const seen: number[] = [];
  let settled = 0;
  const add = (place: number, value: number) => {
    if (place < 0 || seen.includes(place)) return;
    seen.push(place);
    into.n[place] += 1;
    into.settled[place] += settled;
    if (!Number.isNaN(value)) {
      into.taka[place] += value;
      into.valued[place] += 1;
    }
  };
  let i = 0;
  while (i < rows.length) {
    const work = rows.work[i];
    let end = i + 1;
    while (end < rows.length && rows.work[end] === work) end += 1;
    // The work's own columns are the same on each of its rows (they are copied onto work_place).
    if (keep(rows, i)) {
      seen.length = 0;
      settled = rows.settled[i];
      const value = rows.value[i];
      add(tree.national, value);
      for (let r = i; r < end; r++) {
        const d = rows.district[r];
        add(d, value);
        if (d >= 0) add(tree.divisionOf[d], value);
        add(rows.upazila[r], value);
        add(rows.union[r], value);
      }
    }
    i = end;
  }
  return into;
}

/** Element-wise sum: stages never share a work, so their counts add up. */
export function addCounts(a: Counts, b: Counts): Counts {
  const out = emptyCounts(a.n.length);
  for (let i = 0; i < a.n.length; i++) {
    out.n[i] = a.n[i] + b.n[i];
    out.taka[i] = a.taka[i] + b.taka[i];
    out.valued[i] = a.valued[i] + b.valued[i];
    out.settled[i] = a.settled[i] + b.settled[i];
  }
  return out;
}

/** The taka of a place's works: null when it has works but none with a published value. */
export function takaOf(counts: Counts, place: number): number | null {
  if (counts.n[place] > 0 && counts.valued[place] === 0) return null;
  return counts.taka[place];
}

/** Taka per person: only where the population is known (national, divisions, districts, most upazilas). */
export function perPersonOf(counts: Counts, place: number, population: number | null): number | null {
  const taka = takaOf(counts, place);
  if (taka === null || !population || population <= 0) return null;
  return taka / population;
}
