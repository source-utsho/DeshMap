import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { FeedSection, PlaceFeed } from '@/lib/data/types';
import { emptyFeed } from '@/lib/map/home-feed';
import { FeedSections } from './FeedSections';

// Where `between` stands in a place's feed, and which list waits for "Show more" then (the posts in
// the map's sheet, docs/specs/network-3-posts, C26). A thumb on it: e2e/net3-map-sheet.spec.ts.

vi.mock('@/components/providers/I18nProvider', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('./FeedSection', () => ({ FeedSection: ({ section, auto }: { section: FeedSection; auto: boolean }) => `${section.key}${auto ? '' : ' waits'}, ` }));

const feed = (works: Record<string, number>): PlaceFeed => ({
  ...emptyFeed('U-166', {}),
  sections: Object.entries(works).map(([key, n]) => ({ key, items: Array.from({ length: n }, () => ({})) }) as unknown as FeedSection),
});
const draw = (works: Record<string, number>, between?: string) =>
  renderToStaticMarkup(createElement(FeedSections, { feed: feed(works), between }))
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

it('stands under the first list that has works, and that one alone waits', () => {
  expect(draw({ tender_open: 0, under_way: 5, overdue: 2 }, 'POSTS')).toBe('tender_open, under_way waits, POSTSoverdue,');
  expect(draw({ tender_open: 3, under_way: 5 }, 'POSTS')).toBe('tender_open waits, POSTSunder_way,');
});

it('stands under the line that there are no works', () => {
  expect(draw({ tender_open: 0 }, 'POSTS')).toBe('tender_open, feed.empty.nothing POSTS');
});

it('without it every list grows as it is read', () => {
  expect(draw({ tender_open: 0, under_way: 5, overdue: 2 })).toBe('tender_open, under_way, overdue,');
  expect(draw({ tender_open: 0 })).toBe('tender_open, feed.empty.nothing');
});
