// The answer of every list of works (/api/v1/works, /api/v1/places/{id}/works).

import 'server-only';
import type { WorkCardData } from '@/lib/data';
import { linkNext, ok } from './http';
import type { ListPage } from './lists';
import { encodeApiCursor } from './query';
import { workSummaryJson } from './shapes';

export const WORKS_LIMIT = { fallback: 20, max: 100 } as const;

/** The `next` link: the same query with the new cursor. */
export function nextUrl(origin: string, path: string, params: URLSearchParams, cursor: string | null): string | null {
  if (!cursor) return null;
  const p = new URLSearchParams(params);
  p.set('cursor', cursor);
  return `${origin}${path}?${p}`;
}

/** The body of a list of works: `{ items, nextCursor, next }`. */
export function worksBody(page: ListPage<WorkCardData>, origin: string, path: string, params: URLSearchParams) {
  const nextCursor = page.next ? encodeApiCursor(page.next) : null;
  return { items: page.items.map((w) => workSummaryJson(w, origin)), nextCursor, next: nextUrl(origin, path, params, nextCursor) };
}

/** The list answer, with a Link header to the next page. */
export function worksAnswer(page: ListPage<WorkCardData>, origin: string, path: string, params: URLSearchParams): Response {
  const body = worksBody(page, origin, path, params);
  return ok(body, linkNext(body.next));
}
