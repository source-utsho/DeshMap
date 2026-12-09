// What the map counts and shades (docs/SPEC.md §1). Isomorphic.
//
// The map counts the works that are going on now: an open tender (closing today or later), work
// under way, work past its planned finish. Those are the first three sections of a place's feed,
// read with the same conditions (src/lib/data/sections.ts), so a place's count chip and the totals
// of those feed sections are the same number. With a stage filter the map counts the chosen stages,
// which are then exactly the feed's sections. Type, year and value filters apply to both alike.

import type { FeedFilters } from '../data/filters';
import type { StageKey } from '../i18n/glossary';

/** What the place shading measures: works now, their value, their value per person. */
export const METRICS = ['works', 'taka', 'per_person'] as const;
export type Metric = (typeof METRICS)[number];
export const DEFAULT_METRIC: Metric = 'works';

export function isMetric(value: unknown): value is Metric {
  return typeof value === 'string' && (METRICS as readonly string[]).includes(value);
}

export function parseMetric(value: string | null | undefined): Metric {
  return isMetric(value) ? value : DEFAULT_METRIC;
}

/** "Works now": the stages the map counts when no stage is chosen, in the feed's order. */
export const NOW_STAGES: readonly StageKey[] = ['tender_open', 'under_way', 'overdue'];

/** The stages the map counts for these filters. */
export function mapStages(filters: FeedFilters): readonly StageKey[] {
  return filters.stages?.length ? filters.stages : NOW_STAGES;
}

/** Everything the map draws depends on: the feed's filters plus what the shading measures. */
export interface MapFilters extends FeedFilters {
  metric?: Metric;
}
