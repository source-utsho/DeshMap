// What the map route's server page hands to the map shell: what is selected, how it is filtered, the
// shading's legend and the data version. Plain JSON. Isomorphic.

import type { FeedFilters } from '../data/filters';
import type { AnyPlaceTier } from '../i18n/glossary';
import type { BBox, LngLat } from './config';
import type { Legend } from './legend';
import type { Metric } from './metric';

export interface HomePlace {
  placeId: string;
  tier: AnyPlaceTier;
  nameBn: string;
  nameEn: string;
  bbox: BBox | null;
  centre: LngLat | null;
}

/**
 * The chip of the selected place, drawn at its label point at every zoom (also when the map shows
 * its unions): the words are the sheet's own numbers, so the two cannot differ.
 */
export interface SelectedChip {
  placeId: string;
  lngLat: LngLat;
  /** The chip's words for each metric ('' = no chip for that metric). */
  works: string;
  taka: string;
  per_person: string;
}

export interface HomeView {
  /** The country (nothing chosen), a place, or a work's preview over a place. */
  kind: 'country' | 'place' | 'work';
  /** The selected place; null for the whole country. */
  place: HomePlace | null;
  /** The work whose preview is open, with where its pin or road is (null when it has neither). */
  work: { recordId: string; bbox: BBox | null } | null;
  filters: FeedFilters;
  metric: Metric;
  legend: Legend;
  /** The data version of `pub` (tile addresses carry it). */
  version: string;
  /**
   * "About here" markers may show, and these are their words in the map's key; null while they may not
   * (then not one word of them is in the page). The server asked their switch, their gate and their table
   * (src/lib/data/about.ts aboutSource). Not the switch alone: a browser may keep a tile with
   * markers for up to 65 minutes after they were turned off.
   */
  about: string | null;
  /** The selected place's chip; null for the country or a place without a label point. */
  chip: SelectedChip | null;
}

/** How many filters are on, for the badge on the layers button. */
export function activeFilterCount(filters: FeedFilters): number {
  let n = 0;
  if (filters.stages?.length) n++;
  if (filters.workTypes?.length) n++;
  if (filters.fyFrom || filters.fyTo) n++;
  if (filters.minTaka !== undefined || filters.maxTaka !== undefined) n++;
  return n;
}
