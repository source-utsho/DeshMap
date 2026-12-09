// The map route's address: what is selected and how the map is filtered all live in the URL
// (docs/SPEC.md §1 "Filters are in the URL"), so a view can be shared, the back button undoes a
// selection, and the server renders the right feed. Isomorphic.
//
//   /?place=U-166                    a place selected; its feed in the sheet
//   /?place=U-166&work=C-123456      a work's preview over that place
//   &stage=…&type=…&fy=…&min=…&max=  the feed's filters (src/lib/data/filters.ts)
//   &metric=taka                     what the shading measures (map only)

import { feedFiltersToParams, parseFeedFilters, type FeedFilters } from '../data/filters';
import { parsePlaceRef, parseRecordId } from '../ids';
import { DEFAULT_METRIC, parseMetric, type Metric } from './metric';

export interface HomeState {
  /** A place id ("U-166"); null = the whole country. */
  place: string | null;
  /** A work's record id, for its preview in the sheet. */
  work: string | null;
  filters: FeedFilters;
  metric: Metric;
}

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

/** The address of a map view. Equal states give equal addresses (fixed order, defaults left out). */
export function homeHref(state: Partial<HomeState>): string {
  const params = new URLSearchParams();
  if (state.place && state.place !== 'BD') params.set('place', state.place);
  if (state.work) params.set('work', state.work);
  feedFiltersToParams(state.filters ?? {}, params);
  if (state.metric && state.metric !== DEFAULT_METRIC) params.set('metric', state.metric);
  const query = params.toString();
  return query ? `/?${query}` : '/';
}

/** The filter and metric part only, for tile addresses and links that keep the visitor's choices. */
export function filterQuery(filters: FeedFilters): string {
  return feedFiltersToParams(filters).toString();
}
