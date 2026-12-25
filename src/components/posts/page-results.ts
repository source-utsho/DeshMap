// What a search finds for "Which page is this post for?" (docs/specs/network-3-posts, C2): every page of
// the record in its answer, named as the page's own header names it. A shortcut to a filtered list is no
// page, and the country is in no search. Pure: PageChooser.tsx draws it.

import { workHeadline } from '@/components/work/WorkCard';
import { officeNameFor } from '@/lib/ai/organizations';
import type { WorkCardData } from '@/lib/data/types';
import { placeName, type Lang } from '@/lib/i18n';
import type { PostPage } from '@/lib/posts/types';
import type { NamedResult, PlaceResult, SearchResponse } from '@/lib/search/types';

/** A page that was found, and what the search says of it: enough to tell two of one name apart. */
export interface FoundPage {
  page: PostPage;
  row: { place: PlaceResult } | { work: WorkCardData } | { firm: NamedResult } | { office: NamedResult };
}

/**
 * In the order of the map's own search: places, works (first the one whose number was typed), firms,
 * offices. Places that are only spelled alike come when nothing else was found.
 */
export function pagesFound(data: SearchResponse, lang: Lang): FoundPage[] {
  const places = data.places.length > 0 ? data.places : data.suggestions;
  const works = data.exact ? [data.exact.work, ...data.works] : data.works;
  return [
    ...places.map((place) => ({ page: { kind: 'place' as const, id: place.placeId, name: placeName(place, lang) }, row: { place } })),
    ...works.map((work) => ({ page: { kind: 'work' as const, id: work.recordId, name: workHeadline(work, lang) }, row: { work } })),
    ...data.firms.map((firm) => ({ page: { kind: 'firm' as const, id: firm.id, name: firm.name }, row: { firm } })),
    ...data.offices.map((found) => {
      const office = { ...found, name: officeNameFor(found.name, lang) };
      return { page: { kind: 'office' as const, id: office.id, name: office.name }, row: { office } };
    }),
  ];
}
