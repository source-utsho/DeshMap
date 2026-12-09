// The visitor's filters as data and as URL parameters, without the parser (./filters.ts): this part
// has no dependency, so the browser can write filter URLs without loading zod (about 30 KB gzipped
// on the map route). ./filters.ts re-exports all of it; import from there unless the code runs in
// the browser.

import { STAGE_KEYS, WORK_TYPES, type StageKey, type WorkType } from '../i18n/glossary';

export interface FeedFilters {
  stages?: StageKey[];
  workTypes?: WorkType[];
  /** Inclusive, in the data's form "2026-27". */
  fyFrom?: string;
  fyTo?: string;
  minTaka?: number;
  maxTaka?: number;
}

const FY = /^(\d{4})-(\d{2})$/;

/** "2026-27" when the two years follow each other, else null. */
export function normaliseFiscalYear(text: string): string | null {
  const m = FY.exec(text.trim());
  if (!m) return null;
  const start = Number(m[1]);
  if (start < 1990 || start > 2100 || (start + 1) % 100 !== Number(m[2])) return null;
  return `${m[1]}-${m[2]}`;
}

/** The same filters as URL parameters, in a fixed order (so equal filters give equal URLs). */
export function feedFiltersToParams(filters: FeedFilters, into = new URLSearchParams()): URLSearchParams {
  if (filters.stages?.length) into.set('stage', STAGE_KEYS.filter((s) => filters.stages!.includes(s)).join(','));
  if (filters.workTypes?.length) into.set('type', WORK_TYPES.filter((w) => filters.workTypes!.includes(w)).join(','));
  if (filters.fyFrom && filters.fyTo) into.set('fy', filters.fyFrom === filters.fyTo ? filters.fyFrom : `${filters.fyFrom}..${filters.fyTo}`);
  if (filters.minTaka !== undefined) into.set('min', String(filters.minTaka));
  if (filters.maxTaka !== undefined) into.set('max', String(filters.maxTaka));
  return into;
}

/** True when a filter needs the work's own columns (type, year, value), not only the feed index. */
export function hasWorkFilters(filters: FeedFilters): boolean {
  return Boolean(filters.workTypes?.length || filters.fyFrom || filters.minTaka !== undefined || filters.maxTaka !== undefined);
}

export function hasFilters(filters: FeedFilters): boolean {
  return Boolean(filters.stages?.length) || hasWorkFilters(filters);
}
