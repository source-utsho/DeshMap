// The map and the feed agree (docs/SPEC.md §1). A place's feed sections are read from the same rows
// with the same conditions as the map counts them (src/lib/map/counting.ts); their headings carry
// the map's numbers, so even the totals the feed cannot count cheaply — a country's, or any total
// under a type, year or value filter — are the numbers on the map. Isomorphic.

import type { FeedFilters } from '../data/filters';
import type { FeedSection, PlaceFeed } from '../data/types';
import { currentFiscalYear } from '../format';
import { STAGE_SECTIONS } from '../data/sections';
import type { StageKey } from '../i18n/glossary';

const STAGE_SECTION_KEYS = new Set<string>(STAGE_SECTIONS);

/** The feed with the map's count on every section that is one whole stage the map counts. */
export function withMapTotals(feed: PlaceFeed, byStage: readonly { stage: StageKey; n: number }[]): PlaceFeed {
  const counted = new Map<string, number>(byStage.map((s) => [s.stage, s.n]));
  const sections: FeedSection[] = feed.sections.map((section) => {
    const n = counted.get(section.key);
    if (n === undefined || !STAGE_SECTION_KEYS.has(section.key)) return section;
    return { ...section, total: n, totalCapped: false };
  });
  return { ...feed, sections };
}

/** A feed with nothing in it, for a place the data layer no longer knows (a rebuild between two reads). */
export function emptyFeed(placeId: string, filters: FeedFilters): PlaceFeed {
  return {
    place: { placeId, tier: placeId === 'BD' ? 'national' : 'union', nameBn: '', nameEn: '', slug: '', parentId: null, districtId: null },
    sections: [],
    filters,
    fiscalYear: currentFiscalYear(),
  };
}
