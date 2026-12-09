// The positions of the filter panel's two sliders (docs/SPEC.md §1: "fiscal year (slider), value
// range"), and how they read and write the URL's filters. Isomorphic.

import type { FeedFilters } from '../data/filters';
import { currentFiscalYear, fiscalYearLabel } from '../format';

/** The first fiscal year with a meaningful number of works in the data (2,758 works in 2012-13). */
export const FIRST_FISCAL_YEAR = 2012;

/** Every fiscal year from the first to the current one: "2012-13" … "2026-27". */
export function fiscalYearSteps(now: Date = new Date()): string[] {
  const last = Number(currentFiscalYear(now).slice(0, 4));
  const out: string[] = [];
  for (let y = FIRST_FISCAL_YEAR; y <= last; y++) out.push(fiscalYearLabel(y));
  return out;
}

/** Slider positions of the fiscal-year filter; both ends = every year (no filter). */
export function fyPositions(filters: FeedFilters, steps: readonly string[]): [number, number] {
  const last = steps.length - 1;
  const at = (fy: string | undefined, fallback: number) => {
    if (!fy) return fallback;
    const i = steps.indexOf(fy);
    if (i >= 0) return i;
    return fy < steps[0] ? 0 : last;
  };
  return [at(filters.fyFrom, 0), at(filters.fyTo, last)];
}

export function fyFromPositions([low, high]: [number, number], steps: readonly string[]): Pick<FeedFilters, 'fyFrom' | 'fyTo'> {
  if (low <= 0 && high >= steps.length - 1) return {};
  return { fyFrom: steps[low], fyTo: steps[high] };
}

/**
 * Amounts a person thinks in: nothing, 1 lakh, 5 lakh, 10 lakh, 50 lakh, 1 crore, 5 crore,
 * 10 crore, 50 crore, 100 crore, and no limit. The first is "no lower limit", the last "no upper".
 */
export const VALUE_STEPS: readonly number[] = [0, 1e5, 5e5, 1e6, 5e6, 1e7, 5e7, 1e8, 5e8, 1e9, Number.POSITIVE_INFINITY];

/** Slider positions for a value filter: the nearest step at or below the minimum, at or above the maximum. */
export function valuePositions(filters: FeedFilters): [number, number] {
  const last = VALUE_STEPS.length - 1;
  let low = 0;
  if (filters.minTaka !== undefined) for (let i = 0; i < last; i++) if (VALUE_STEPS[i] <= filters.minTaka) low = i;
  let high = last;
  if (filters.maxTaka !== undefined) {
    high = VALUE_STEPS.findIndex((v) => v >= filters.maxTaka!);
    if (high < 0) high = last;
  }
  return [low, Math.max(low, high)];
}

export function valueFromPositions([low, high]: [number, number]): Pick<FeedFilters, 'minTaka' | 'maxTaka'> {
  const out: Pick<FeedFilters, 'minTaka' | 'maxTaka'> = {};
  if (low > 0) out.minTaka = VALUE_STEPS[low];
  if (high < VALUE_STEPS.length - 1) out.maxTaka = VALUE_STEPS[high];
  return out;
}
