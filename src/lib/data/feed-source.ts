// What a list of work cards is a list of, and the /api/feed URL that pages it. Isomorphic: the
// client list (src/components/feed/WorkList.tsx) builds the URL, the route reads it back.
//
//   GET /api/feed?place=U-166&section=under_way[&stage=…&type=…&fy=…&min=…&max=…][&cursor=…][&limit=20]
//   GET /api/feed?firm=1016613[&cursor=…]        GET /api/feed?office=4409085938171862[&cursor=…]
//   → { items: WorkCardData[], nextCursor: string | null }

import { z } from 'zod';
import { isPlaceId } from '../ids';
import { feedFiltersToParams, parseFeedFilters, type FeedFilters } from './filters';
import { FEED_SECTION_KEYS, type FeedSectionKey } from './sections';

export type FeedSource =
  | { kind: 'place'; placeId: string; section: FeedSectionKey; filters?: FeedFilters }
  | { kind: 'firm'; firmId: string }
  | { kind: 'office'; officeId: string };

export const FEED_PAGE_DEFAULT = 20;
export const FEED_PAGE_MAX = 50;

export function feedUrl(source: FeedSource, cursor: string | null, limit = FEED_PAGE_DEFAULT): string {
  const params = new URLSearchParams();
  if (source.kind === 'place') {
    params.set('place', source.placeId);
    params.set('section', source.section);
    if (source.filters) feedFiltersToParams(source.filters, params);
  } else if (source.kind === 'firm') {
    params.set('firm', source.firmId);
  } else {
    params.set('office', source.officeId);
  }
  if (cursor) params.set('cursor', cursor);
  if (limit !== FEED_PAGE_DEFAULT) params.set('limit', String(limit));
  return `/api/feed?${params}`;
}

const numericId = z.string().regex(/^[1-9]\d{0,15}$/);

const querySchema = z
  .object({
    place: z.string().refine(isPlaceId).optional(),
    section: z.enum(FEED_SECTION_KEYS as [FeedSectionKey, ...FeedSectionKey[]]).optional(),
    firm: numericId.optional(),
    office: numericId.optional(),
    cursor: z.string().max(200).regex(/^[A-Za-z0-9_-]+$/).optional(),
    limit: z.coerce.number().int().min(1).max(FEED_PAGE_MAX).optional(),
  })
  .refine((q) => [q.place, q.firm, q.office].filter(Boolean).length === 1, { message: 'exactly one of place, firm, office' })
  .refine((q) => !q.place || q.section, { message: 'a place needs a section' });

export interface FeedQuery {
  source: FeedSource;
  cursor: string | null;
  limit: number;
}

/** The query of /api/feed, or the zod error explaining what is wrong with it. */
export function parseFeedQuery(params: URLSearchParams): { ok: true; query: FeedQuery } | { ok: false; error: z.ZodError } {
  const raw = Object.fromEntries(['place', 'section', 'firm', 'office', 'cursor', 'limit'].flatMap((k) => (params.has(k) ? [[k, params.get(k)!]] : [])));
  const parsed = querySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error };
  const q = parsed.data;
  const source: FeedSource = q.place
    ? { kind: 'place', placeId: q.place, section: q.section!, filters: parseFeedFilters(params) }
    : q.firm
      ? { kind: 'firm', firmId: q.firm }
      : { kind: 'office', officeId: q.office! };
  return { ok: true, query: { source, cursor: q.cursor ?? null, limit: q.limit ?? FEED_PAGE_DEFAULT } };
}
