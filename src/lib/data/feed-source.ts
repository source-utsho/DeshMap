// What a list of work cards is a list of, and the /api/feed URL that pages it. Isomorphic: the
// client list (src/components/feed/WorkList.tsx) builds the URL, the route reads it back.
//
//   GET /api/feed?place=U-166&section=under_way[&stage=…&type=…&fy=…&min=…&max=…][&cursor=…][&limit=20]
//   GET /api/feed?firm=1016613[&cursor=…]        GET /api/feed?office=4409085938171862[&cursor=…]
//   → { items: WorkCardData[], nextCursor: string | null }

import { z } from 'zod';
import { isPlaceId } from '../ids';
import { FEED_PAGE_DEFAULT, FEED_PAGE_MAX, type FeedSource } from './feed-url';
import { parseFeedFilters } from './filters';
import { FEED_SECTION_KEYS, type FeedSectionKey } from './sections';

export { FEED_PAGE_DEFAULT, FEED_PAGE_MAX, feedUrl, type FeedSource } from './feed-url';

const numericId = z.string().regex(/^[1-9]\d{0,15}$/);

const querySchema = z
  .object({
    place: z.string().refine(isPlaceId).optional(),
    section: z.enum(FEED_SECTION_KEYS as [FeedSectionKey, ...FeedSectionKey[]]).optional(),
    firm: numericId.optional(),
    office: numericId.optional(),
    // A sealed cursor (./cursor-seal.ts): position, pages shown, signature.
    cursor: z.string().max(240).regex(/^[A-Za-z0-9_.-]+$/).optional(),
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
