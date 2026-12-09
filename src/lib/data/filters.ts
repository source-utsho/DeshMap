// The visitor's filters (docs/SPEC.md §1 "Filters are in the URL"): one reading of the URL for the
// map, the feed, /api/feed and the open-data API. Isomorphic.
//
//   ?stage=tender_open,under_way  &type=road,bridge_culvert  &fy=2026-27 (or 2023-24..2026-27)
//   &min=1000000  &max=50000000          (taka)
//
// Anything unreadable is dropped, not an error: a hand-edited URL still shows a page.

import { z } from 'zod';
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

const list = <T extends string>(allowed: readonly T[]) =>
  z
    .string()
    .transform((s) => [...new Set(s.split(',').map((x) => x.trim()))].filter((x): x is T => (allowed as readonly string[]).includes(x)))
    .transform((xs) => (xs.length ? xs : undefined));

const taka = z
  .string()
  .transform((s) => Number(s))
  .transform((n) => (Number.isFinite(n) && n >= 0 && n < 1e15 ? Math.round(n) : undefined));

const fyRange = z.string().transform((s) => {
  const [a, b = a] = s.split('..');
  const from = normaliseFiscalYear(a ?? '');
  const to = normaliseFiscalYear(b);
  if (!from || !to) return undefined;
  return from <= to ? { fyFrom: from, fyTo: to } : { fyFrom: to, fyTo: from };
});

/** The query-string fields, each optional and forgiving. */
export const filtersQuerySchema = z.object({
  stage: list(STAGE_KEYS).optional().catch(undefined),
  type: list(WORK_TYPES).optional().catch(undefined),
  fy: fyRange.optional().catch(undefined),
  min: taka.optional().catch(undefined),
  max: taka.optional().catch(undefined),
});

type Params = URLSearchParams | Record<string, string | string[] | undefined>;

function get(params: Params, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  const v = params[key];
  return Array.isArray(v) ? v[0] : v;
}

export function parseFeedFilters(params: Params): FeedFilters {
  const raw = Object.fromEntries(['stage', 'type', 'fy', 'min', 'max'].map((k) => [k, get(params, k)]).filter(([, v]) => v !== undefined && v !== ''));
  const q = filtersQuerySchema.parse(raw);
  const out: FeedFilters = {};
  if (q.stage) out.stages = q.stage;
  if (q.type) out.workTypes = q.type;
  if (q.fy) Object.assign(out, q.fy);
  if (q.min !== undefined) out.minTaka = q.min;
  if (q.max !== undefined) out.maxTaka = q.max;
  if (out.minTaka !== undefined && out.maxTaka !== undefined && out.minTaka > out.maxTaka) [out.minTaka, out.maxTaka] = [out.maxTaka, out.minTaka];
  return out;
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
