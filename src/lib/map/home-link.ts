// The map route's address, written (./home-url.ts reads it): no parser here, so the browser writes
// map addresses without loading zod. Isomorphic.

import { feedFiltersToParams, type FeedFilters } from '../data/filter-params';
import { DEFAULT_METRIC, type Metric } from './metric';

export interface HomeState {
  /** A place id ("U-166"); null = the whole country. */
  place: string | null;
  /** A work's record id, for its preview in the sheet. */
  work: string | null;
  filters: FeedFilters;
  metric: Metric;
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
