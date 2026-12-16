import { describe, expect, it } from 'vitest';
import type { PlaceFeed } from '@/lib/data/types';
import { feedOrder, KEEP_MS, keepList, keepScroll, keptList, queueAround, storiesUrl } from './place-feed';

const feed = (ids: string[][]) => ({ sections: ids.map((items, i) => ({ key: `s${i}`, items: items.map((recordId) => ({ recordId })) })) }) as unknown as PlaceFeed;

describe('storiesUrl', () => {
  it('the place and the filters, else the country', () => {
    expect(storiesUrl({ place: null, filters: {} } as never)).toBe('/api/stories');
    expect(storiesUrl({ place: { placeId: 'U-166' }, filters: {} } as never)).toBe('/api/stories?place=U-166');
  });
});

describe('the list a pin’s story walks', () => {
  it('the feed in the order shown', () => {
    expect(feedOrder(feed([['A', 'B'], ['C']]))).toEqual(['A', 'B', 'C']);
  });
  it('the work where it stands, or first when the feed does not show it', () => {
    expect(queueAround(['A', 'B', 'C'], 'B')).toEqual(['A', 'B', 'C']);
    expect(queueAround(['A', 'B', 'C'], 'Z')).toEqual(['Z', 'A', 'B', 'C']);
    expect(queueAround(['A', 'B', 'A'], 'B')).toEqual(['A', 'B']);
    expect(queueAround([], 'Z')).toEqual(['Z']);
  });
});

describe('the pane’s kept list', () => {
  it('comes back for the same address while fresh, with its scroll', () => {
    keepList({ url: '/api/stories?place=U-1', feed: feed([['A']]), extra: { s0: 1 }, scrollTop: 0, at: 1000 });
    keepScroll('/api/stories?place=U-1', 400);
    keepScroll('/api/stories?place=U-2', 900);
    expect(keptList('/api/stories?place=U-1', 2000)?.scrollTop).toBe(400);
    expect(keptList('/api/stories?place=U-1', 2000)?.extra).toEqual({ s0: 1 });
    expect(keptList('/api/stories?place=U-2', 2000)).toBeNull();
    expect(keptList('/api/stories?place=U-1', 1000 + KEEP_MS)).toBeNull();
    keepList(null);
    expect(keptList('/api/stories?place=U-1', 2000)).toBeNull();
  });
});
