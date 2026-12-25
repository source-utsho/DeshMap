import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NowItem, NowList, NowPage } from '@/lib/data/now';
import { fromList, goOn, keepFeed, keptFeed, shownParts, withPage, type Feed } from './feed';

// What the list of the feed becomes when a page comes in under it, when it is asked for again behind the
// reader, and when a post of it is deleted; and what this tab remembers of it (cards/13a-feed-screen.md).

const post = (id: string) => ({ type: 'post', key: `post:${id}`, post: { id } }) as NowItem;
const event = (key: string) => ({ type: 'event', key }) as NowItem;
const list = (items: NowItem[], nextCursor: string | null = null, ended?: true): NowList => ({ items, nextCursor, ...(ended && { ended }) });
const keys = (feed: Feed) => feed.items.map((i) => i.key);
const page = (items: NowItem[], nextCursor: string | null = null) => {
  const head = { ...list(items, nextCursor), place: { placeId: 'U-1' } } as NowPage;
  return fromList(head, head);
};

describe('a page under the list', () => {
  it('“Show more” goes on in the same days; the first page of older days says where they start', () => {
    const one = page([post('9'), event('a')], 'c1');
    const two = withPage(one, list([event('b')]), false);
    expect([keys(two), two.cursor, two.older, two.olderFrom]).toEqual([['post:9', 'a', 'b'], null, false, null]);
    const three = withPage(two, list([post('1')], 'c3'), true);
    expect([three.items.length, three.cursor, three.older, three.olderFrom]).toEqual([4, 'c3', true, 3]);
    const four = withPage({ ...three, busy: true, failed: true }, list([event('z')], null, true), true);
    expect([four.olderFrom, four.ended, four.busy, four.failed]).toEqual([3, true, false, false]);
  });
});

describe('the list asked for again', () => {
  const first = page([post('9'), event('a'), event('b')], 'c1');

  it('has the new post on top, and what was loaded below stays with where it goes on', () => {
    const long = withPage(first, list([event('c'), post('3')], 'c2'), false);
    const again = goOn({ ...long, busy: true }, page([post('10'), post('9'), event('a')], 'n1'));
    expect(keys(again)).toEqual(['post:10', 'post:9', 'a', 'b', 'c', 'post:3']);
    expect([again.cursor, again.busy, again.olderFrom]).toEqual(['c2', true, null]);
    expect(again.head?.nextCursor, 'the head is the new one').toBe('n1');
  });

  it('leaves out what has been hidden since, and moves where the older days start', () => {
    const long = withPage(withPage(first, list([event('c')]), false), list([post('1')], 'c3'), true);
    expect(long.olderFrom).toBe(4);
    const again = goOn(long, page([event('a'), event('b')], 'n1'));
    expect([keys(again), again.olderFrom, again.cursor, again.older]).toEqual([['a', 'b', 'c', 'post:1'], 3, 'c3', true]);
  });

  it('that now holds all of the first 30 days keeps the older days alone', () => {
    const old = withPage(page([post('9')]), list([post('2'), post('1')], 'c3'), true);
    // The one post of the last 30 days was hidden: nothing is left to meet at.
    expect(goOn(old, page([]))).toMatchObject({ items: [{ key: 'post:2' }, { key: 'post:1' }], olderFrom: 0, cursor: 'c3', older: true });
    expect(keys(goOn(old, page([post('10'), post('9')])))).toEqual(['post:10', 'post:9', 'post:2', 'post:1']);
    const recent = withPage(first, list([event('c')]), false);
    expect(keys(goOn(recent, page([event('a')]))), 'nothing older was open: the answer is all there is').toEqual(['a']);
  });

  it('starts again where the two do not meet, so that no hole is left between them', () => {
    const long = withPage(first, list([event('c')], 'c2'), false);
    const fresh = page([post('20'), post('19')], 'n1');
    expect(goOn(long, fresh)).toEqual(fresh);
    expect(goOn(first, page([post('10'), post('9'), event('a'), event('b')], 'n1')).cursor, 'nothing was loaded under it').toBe('n1');
  });
});

describe('what is drawn', () => {
  it('leaves out the posts deleted in this tab, on both sides of where the older days start', () => {
    const feed = withPage(page([post('9'), event('a')]), list([post('2'), event('z')]), true);
    expect(shownParts(feed, [])).toEqual({ recent: [post('9'), event('a')], earlier: [post('2'), event('z')] });
    expect(shownParts(feed, ['9', '2'])).toEqual({ recent: [event('a')], earlier: [event('z')] });
    expect(shownParts(page([post('9')]), ['9'])).toEqual({ recent: [], earlier: [] });
  });
});

describe('what this tab remembers', () => {
  afterEach(() => vi.resetModules());

  it('the feed of the place on the map, for the reader who saw it, and one place at a time', () => {
    expect(keptFeed('U-1', false)).toBeNull();
    const kept = { place: 'U-1', member: false, chips: { reach: 'district' as const, following: false, posts: true, fromEmpty: false }, lists: new Map() };
    keepFeed(kept);
    expect(keptFeed('U-1', false)).toEqual(kept);
    expect(keptFeed('U-1', true), 'the same posts are another list to a member').toBeNull();
    expect(keptFeed('U-2', false)).toBeNull();
    keepFeed({ ...kept, place: 'U-2' });
    expect(keptFeed('U-1', false)).toBeNull();
  });
});
