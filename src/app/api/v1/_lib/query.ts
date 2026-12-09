// Reading the query strings of /api/v1: page sizes, cursors and filters. Pure, so the rules have
// unit tests (query.test.ts). The API is strict where the pages are forgiving: a filter value it
// does not know is a 400 naming the values it does, never a silently wider list.

import { feedFiltersToParams, normaliseFiscalYear, type FeedFilters } from '@/lib/data/filters';
import { STAGE_KEYS, WORK_TYPES } from '@/lib/i18n/glossary';

export type Parsed<T> = { ok: true; value: T } | { ok: false; detail: string };

/** `limit`: a whole number from 1 to `max`; `fallback` when absent. */
export function parseLimit(params: URLSearchParams, fallback: number, max: number): Parsed<number> {
  const raw = params.get('limit');
  if (raw === null || raw === '') return { ok: true, value: fallback };
  if (!/^\d{1,4}$/.test(raw) || Number(raw) < 1 || Number(raw) > max) return { ok: false, detail: `limit must be a whole number from 1 to ${max}.` };
  return { ok: true, value: Number(raw) };
}

/* ───────────── cursors ───────────── */

/**
 * The API's own cursor: which list it belongs to (`k`), which of the list's parts it had reached
 * (`s`, a stage section for a place's works) and the data layer's cursor inside that part (`c`).
 * Opaque to clients; a cursor from another list, or a hand-edited one, is refused.
 */
export interface ApiCursor {
  k: string;
  s: number;
  c: string | null;
}

function b64url(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64url');
}

export function encodeApiCursor(cursor: ApiCursor): string {
  return b64url(JSON.stringify([cursor.k, cursor.s, cursor.c]));
}

export function decodeApiCursor(text: string | null, kind: string): Parsed<ApiCursor | null> {
  if (text === null || text === '') return { ok: true, value: null };
  const bad = { ok: false as const, detail: 'cursor is not one this list gave out: start again without it.' };
  if (text.length > 400 || !/^[A-Za-z0-9_-]+$/.test(text)) return bad;
  try {
    const value: unknown = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
    if (!Array.isArray(value) || value.length !== 3) return bad;
    const [k, s, c] = value;
    if (k !== kind || !Number.isInteger(s) || s < 0 || s > 50 || (c !== null && (typeof c !== 'string' || c.length > 300))) return bad;
    return { ok: true, value: { k, s, c } };
  } catch {
    return bad;
  }
}

/* ───────────── filters ───────────── */

function listParam<T extends string>(params: URLSearchParams, name: string, allowed: readonly T[]): Parsed<T[] | undefined> {
  const raw = params.get(name);
  if (raw === null || raw.trim() === '') return { ok: true, value: undefined };
  const values = [...new Set(raw.split(',').map((v) => v.trim()).filter(Boolean))];
  const unknown = values.filter((v) => !(allowed as readonly string[]).includes(v));
  if (unknown.length) return { ok: false, detail: `${name} must be one or more of: ${allowed.join(', ')} (not ${unknown.join(', ')}).` };
  return { ok: true, value: values as T[] };
}

function takaParam(params: URLSearchParams, name: string): Parsed<number | undefined> {
  const raw = params.get(name);
  if (raw === null || raw === '') return { ok: true, value: undefined };
  if (!/^\d{1,15}(\.\d+)?$/.test(raw)) return { ok: false, detail: `${name} must be an amount in taka, e.g. ${name}=1000000.` };
  return { ok: true, value: Math.round(Number(raw)) };
}

/**
 * `stage`, `type`, `fy` and `min`/`max` (taka), the same filters as the map's URL
 * (src/lib/data/filters.ts), read strictly.
 */
export function parseApiFilters(params: URLSearchParams): Parsed<FeedFilters> {
  const stages = listParam(params, 'stage', STAGE_KEYS);
  if (!stages.ok) return stages;
  const types = listParam(params, 'type', WORK_TYPES);
  if (!types.ok) return types;
  const filters: FeedFilters = {};
  if (stages.value) filters.stages = stages.value;
  if (types.value) filters.workTypes = types.value;

  const fy = params.get('fy');
  if (fy !== null && fy !== '') {
    const [a, b = a] = fy.split('..');
    const from = normaliseFiscalYear(a ?? '');
    const to = normaliseFiscalYear(b);
    if (!from || !to) return { ok: false, detail: 'fy must be a fiscal year like 2025-26, or a range like 2023-24..2025-26.' };
    [filters.fyFrom, filters.fyTo] = from <= to ? [from, to] : [to, from];
  }
  const min = takaParam(params, 'min');
  if (!min.ok) return min;
  const max = takaParam(params, 'max');
  if (!max.ok) return max;
  if (min.value !== undefined) filters.minTaka = min.value;
  if (max.value !== undefined) filters.maxTaka = max.value;
  if (filters.minTaka !== undefined && filters.maxTaka !== undefined && filters.minTaka > filters.maxTaka) {
    return { ok: false, detail: 'min is larger than max.' };
  }
  return { ok: true, value: filters };
}

/** The filters written back as they would be read (for the `next` link). */
export function filtersToParams(filters: FeedFilters, into = new URLSearchParams()): URLSearchParams {
  return feedFiltersToParams(filters, into);
}

/** A 'YYYY-MM-DD HH:MM:SS.ffffff+00' timestamp as Postgres prints it, as ISO 8601; null when unreadable. */
export function isoFromPg(text: string | null | undefined): string | null {
  if (!text) return null;
  const t = Date.parse(text.trim().replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}
