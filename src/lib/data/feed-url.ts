// The /api/feed address of a list of work cards, without the query parser (./feed-source.ts): the
// client list builds it, and this part loads no zod in the browser. ./feed-source.ts re-exports it.

import { feedFiltersToParams, type FeedFilters } from './filter-params';
import type { FeedSectionKey } from './sections';

export type FeedSource =
  | { kind: 'place'; placeId: string; section: FeedSectionKey; filters?: FeedFilters }
  | { kind: 'firm'; firmId: string }
  | { kind: 'office'; officeId: string };

export const FEED_PAGE_DEFAULT = 20;
/** No bigger than a page the list asks for itself (card ND1: it was 50, a script's page size). */
export const FEED_PAGE_MAX = 20;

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
