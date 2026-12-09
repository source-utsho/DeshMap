// The sections of a place's feed (docs/SPEC.md §2) and the rules that pick them. Isomorphic: the
// keys and their order are shared with the UI; the SQL that reads them is in ./works.ts.

import { currentFiscalYear, dhakaParts, fiscalYearStart } from '../format';
import { STAGE_KEYS, type StageKey } from '../i18n/glossary';
import type { FeedFilters } from './filters';

/** The sections a place shows when nothing is filtered, in this order (docs/SPEC.md §2). */
export const DEFAULT_SECTIONS = ['tender_open', 'under_way', 'overdue', 'planned_this_year', 'finished_recently'] as const;

/** One section per stage, for a feed filtered by stage. */
export const STAGE_SECTIONS = ['tender_open', 'under_way', 'overdue', 'planned', 'tender_closed', 'completion_unpublished', 'completed', 'cancelled'] as const;

export type MainSectionKey = (typeof DEFAULT_SECTIONS)[number] | (typeof STAGE_SECTIONS)[number];

/**
 * After the place's own sections: works known only at a coarser level ("also somewhere in this
 * upazila / district" — never mixed in as if they were local), and for a district the works its
 * offices buy whose place was not stated.
 */
export const EXTRA_SECTIONS = ['also_parent', 'also_district', 'unplaced'] as const;
export type ExtraSectionKey = (typeof EXTRA_SECTIONS)[number];

export type FeedSectionKey = MainSectionKey | ExtraSectionKey;

export const FEED_SECTION_KEYS: readonly FeedSectionKey[] = [...new Set([...DEFAULT_SECTIONS, ...STAGE_SECTIONS, ...EXTRA_SECTIONS])];

export function isFeedSectionKey(value: unknown): value is FeedSectionKey {
  return typeof value === 'string' && (FEED_SECTION_KEYS as readonly string[]).includes(value);
}

/** One ordered run of works of one feed stage. A section is one or more parts, read in turn. */
export interface SectionPart {
  stage: StageKey;
  order: 'asc' | 'desc';
  /** Inclusive bounds on the feed's sort date, "YYYY-MM-DD". An ascending part always has `from`. */
  from?: string;
  to?: string;
}

export interface FeedClock {
  /** Today in Dhaka, "YYYY-MM-DD". */
  today: string;
  /** The current fiscal year, "2026-27", and its first and last day. */
  fiscalYear: string;
  fyStart: string;
  fyEnd: string;
}

export function feedClock(now: Date = new Date()): FeedClock {
  const p = dhakaParts(now)!;
  const today = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
  const start = fiscalYearStart(now)!;
  return { today, fiscalYear: currentFiscalYear(now), fyStart: `${start}-07-01`, fyEnd: `${start + 1}-06-30` };
}

/** The main sections for these filters: the default five, or one per chosen stage. */
export function mainSections(filters: FeedFilters): MainSectionKey[] {
  if (filters.stages?.length) {
    const chosen = new Set<StageKey>(filters.stages);
    return STAGE_SECTIONS.filter((key) => chosen.has(key as StageKey));
  }
  // With a fiscal year chosen, "planned this year" would contradict it: show that year's plans instead.
  return DEFAULT_SECTIONS.map((key) => (key === 'planned_this_year' && filters.fyFrom ? 'planned' : key));
}

/**
 * How a section is read. Open tenders: closing soonest first, from today. Planned this year: the
 * plan's date within the current fiscal year, earliest first. Everything else: newest first by
 * the date the work reached its stage (`work_place.sort_date`).
 */
export function sectionParts(key: MainSectionKey, clock: FeedClock): SectionPart[] {
  switch (key) {
    case 'tender_open':
      return [{ stage: 'tender_open', order: 'asc', from: clock.today }];
    case 'planned_this_year':
      return [{ stage: 'planned', order: 'asc', from: clock.fyStart, to: clock.fyEnd }];
    case 'finished_recently':
      return [{ stage: 'completed', order: 'desc' }];
    default:
      return [{ stage: key, order: 'desc' }];
  }
}

/** The parts of an "also somewhere in …" section: the same stages as the main sections, in turn. */
export function combinedParts(filters: FeedFilters, clock: FeedClock): SectionPart[] {
  return mainSections(filters).flatMap((key) => sectionParts(key, clock));
}

/** Stage keys in display order, for filter panels. */
export const FILTER_STAGES: readonly StageKey[] = STAGE_KEYS;
