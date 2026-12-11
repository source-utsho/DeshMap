// The map route's address: what is selected and how the map is filtered all live in the URL
// (docs/SPEC.md §1 "Filters are in the URL"), so a view can be shared, the back button undoes a
// selection, and the server renders the right feed. Isomorphic.
//
//   /?place=U-166                    a place selected; its feed in the sheet
//   /?place=U-166&work=C-123456      a work's preview over that place
//   &stage=…&type=…&fy=…&min=…&max=  the feed's filters (src/lib/data/filters.ts)
//   &metric=taka                     what the shading measures (map only)

import { parseFeedFilters } from '../data/filters';
import { parsePlaceRef } from '../ids';
import { parseRecordId } from '../ids/record';
import type { HomeState } from './home-link';
import { parseMetric } from './metric';

export { filterQuery, homeHref, type HomeState } from './home-link';

type Params = URLSearchParams | Record<string, string | string[] | undefined>;

function get(params: Params, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  const v = params[key];
  return Array.isArray(v) ? v[0] : v;
}

/** Reads the map route's parameters; anything unreadable is dropped (a hand-edited URL still shows the map). */
export function parseHomeParams(params: Params): HomeState {
  const placeRef = parsePlaceRef(get(params, 'place') ?? '');
  const work = parseRecordId(get(params, 'work') ?? '');
  return {
    // Only an id: a slug is for /place pages, and the map selects by id.
    place: placeRef && 'placeId' in placeRef ? placeRef.placeId : null,
    work: work ? work.id : null,
    filters: parseFeedFilters(params),
    metric: parseMetric(get(params, 'metric')),
  };
}
