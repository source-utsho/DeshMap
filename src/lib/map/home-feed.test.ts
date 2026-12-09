import { describe, expect, it } from 'vitest';
import type { FeedSection, PlaceFeed } from '../data/types';
import { withMapTotals } from './home-feed';

const section = (key: FeedSection['key'], total: number | null, totalCapped = false): FeedSection => ({ key, place: null, items: [], nextCursor: null, total, totalCapped });

const feed: PlaceFeed = {
  place: { placeId: 'BD', tier: 'national', nameBn: 'বাংলাদেশ', nameEn: 'Bangladesh', slug: 'bangladesh', parentId: null, districtId: null },
  sections: [section('tender_open', 4100), section('under_way', 1000, true), section('overdue', null), section('planned_this_year', 12), section('finished_recently', 7), section('also_district', null)],
  filters: {},
  fiscalYear: '2026-27',
};

describe('withMapTotals', () => {
  it('puts the map’s count on each section that is a stage the map counts', () => {
    const out = withMapTotals(feed, [
      { stage: 'tender_open', n: 4097 },
      { stage: 'under_way', n: 42_432 },
      { stage: 'overdue', n: 5604 },
    ]);
    expect(out.sections.map((s) => [s.key, s.total, s.totalCapped])).toEqual([
      ['tender_open', 4097, false],
      ['under_way', 42_432, false],
      ['overdue', 5604, false],
      ['planned_this_year', 12, false],
      ['finished_recently', 7, false],
      ['also_district', null, false],
    ]);
  });

  it('leaves sections that are not one stage alone, even when a stage has the same works', () => {
    const out = withMapTotals(feed, [{ stage: 'completed', n: 99 }]);
    expect(out.sections.find((s) => s.key === 'finished_recently')!.total).toBe(7);
  });

  it('does not change the feed it was given', () => {
    withMapTotals(feed, [{ stage: 'tender_open', n: 1 }]);
    expect(feed.sections[0].total).toBe(4100);
  });
});
