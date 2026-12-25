// People's posts among the record's events, page after page (docs/specs/network-3-posts, C24, C25). The
// events are those of the live `pub` (read only, as in ./now.int.test.ts); the posts are made up here and
// never written, so ./now-posts is stood in for. Which posts a reach holds is in now-posts.int.test.ts.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sql } from '../db';
import { translator } from '../i18n/messages';
import { addDays, NOW_PAGE, nowWindow } from '../now/rules';
import { MAX_FEED_PAGES_COUNTRY, sealCursor } from './cursor-seal';
import { getNowFollowing, getNowPage, type NowItem, type NowList } from './now';
import type { FoundPost, NowPosts, PostsPart } from './now-posts';
import { feedClock } from './sections';

/** The posts there are; the place that has none of them; those hidden after they were found. */
const made = vi.hoisted(() => ({ posts: [] as FoundPost[], without: '', hidden: [] as string[], looks: 0 }));
/** How often the works of a scope were gone through for their events: the query that takes a second in a wide area. */
const works = vi.hoisted(() => ({ read: 0 }));
vi.mock('../db', async (original) => {
  const real = await original<typeof import('../db')>();
  const sql = new Proxy(real.sql, {
    apply(target, self, args: unknown[]) {
      if (Array.isArray(args[0]) && args[0].join('?').includes('group by e.d')) works.read += 1;
      return Reflect.apply(target as unknown as (...a: unknown[]) => unknown, self, args);
    },
  });
  return { ...real, sql };
});
vi.mock('./now-posts', () => {
  const newest = async (of: { placeId?: string }, { from, to, after, take }: PostsPart) => {
    made.looks += 1;
    if (made.without && of.placeId === made.without) return [];
    return made.posts.filter((p) => p.date >= from && p.date <= to && (!after || p.at < after.at || (p.at === after.at && p.id < after.id))).slice(0, take);
  };
  return {
    postsOfReach: newest,
    postsOfFollows: newest,
    nowPostItems: async (found: FoundPost[]) => found.filter(({ id }) => !made.hidden.includes(id)).map(({ id, date }) => ({ type: 'post', key: `post:${id}`, date, post: { id }, officeId: null, firmId: null, placeIds: [] })),
  };
});

const now = new Date();
const today = feedClock(now).today;
const posts: NowPosts = { viewer: null, lang: 'en', t: translator('en') };

/** So many posts on each of these days, one second after another; in the list's order. */
function onDays(counts: Record<string, number>): FoundPost[] {
  return Object.entries(counts)
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .flatMap(([date, n]) =>
      Array.from({ length: n }, (_, i) => {
        const second = String(n - 1 - i).padStart(2, '0');
        return { id: `${date.replaceAll('-', '')}${second}`.padEnd(22, 'x'), at: `${date}T06:00:${second}.123000Z`, date, officeId: null, firmId: null, placeIds: [] };
      }),
    );
}

/** One, none, three, sixty, two and none a day, over the days of a view: a day that fills a page, and days without. */
function overDays(older: boolean): FoundPost[] {
  const { from, to } = nowWindow(today, older);
  const counts: Record<string, number> = {};
  let i = 0;
  for (let day = to; day >= from; day = addDays(day, -1)) counts[day] = [1, 0, 3, 60, 2, 0][i++ % 6]!;
  return onDays(counts);
}

const keys = (items: NowItem[]) => items.map((i) => i.key);

type Ask = (options: { cursor?: string | null; posts?: NowPosts }) => Promise<NowList>;

/** Every page of a list, to its end. */
async function walk(ask: Ask, option?: NowPosts): Promise<NowList[]> {
  const pages: NowList[] = [];
  let cursor: string | null = null;
  do {
    const page = await ask({ cursor, posts: option });
    expect(page.items.length).toBeLessThanOrEqual(NOW_PAGE);
    pages.push(page);
    cursor = page.nextCursor;
  } while (cursor);
  return pages;
}

/** The order asked for, made the simple way: day by day, a day's posts and then its events. */
function dayByDay(items: NowItem[], some: FoundPost[]): string[] {
  const days = [...new Set([...items, ...some].map((i) => i.date))].sort().reverse();
  return days.flatMap((day) => [...some.filter((p) => p.date === day).map((p) => `post:${p.id}`), ...keys(items.filter((i) => i.date === day))]);
}

/** What a cursor holds: the last group of events and the last post shown so far. */
const said = (cursor: string) => JSON.parse(Buffer.from(cursor.split('.')[0]!, 'base64url').toString()) as ['N', group: unknown, post: unknown];

let lists: [string, Ask, older: boolean][];
let quiet: string;
let busiest: Ask;
/** The district with most, whose events are remembered (memoLive). */
let wide: { id: string; ask: Ask };

beforeAll(async () => {
  const busy = async (column: 'upazila_id' | 'district_id') => {
    const [{ id }] = await sql<{ id: string }[]>`
      select wp.${sql(column)} as id from pub.work_place wp join pub.work w using (work_id)
       where wp.${sql(column)} is not null and w.signed_at > ${today}::date - 30 group by 1 order by count(*) desc, 1 limit 1`;
    return id;
  };
  const [upazila, district] = [await busy('upazila_id'), await busy('district_id')];
  [{ id: quiet }] = await sql<{ id: string }[]>`
    select p.place_id as id from pub.place p where p.tier = 'union' and p.status = 'current'
       and not exists (select 1 from pub.work_place wp where wp.union_id = p.place_id) order by p.place_id limit 1`;
  const at =
    (place: string, reach: 'upazila' | 'district' | 'country', older = false): Ask =>
    async (o) =>
      (await getNowPage(place, { reach, older, now, ...o }))!;
  busiest = at(upazila, 'upazila');
  wide = { id: district, ask: at(district, 'district') };
  lists = [
    ['an upazila', busiest, false],
    ['an upazila, older', at(upazila, 'upazila', true), true],
    ['a district', wide.ask, false],
    ['the country', at('BD', 'country'), false],
    ['what is followed', (o) => getNowFollowing([{ kind: 'place', id: upazila }], { now, ...o }), false],
  ];
}, 120_000);
beforeEach(() => {
  Object.assign(made, { posts: [], without: '', hidden: [], looks: 0 });
});
afterAll(async () => {
  await sql.end({ timeout: 5 });
});

describe('posts and events in one list', () => {
  it('every post and every event once, day by day, to the end of the list', async () => {
    const handedOn = { groups: 0, posts: 0 };
    for (const [name, ask, older] of lists) {
      made.posts = [];
      const alone = (await walk(ask)).flatMap((p) => p.items);
      made.posts = overDays(older);
      const pages = await walk(ask, posts);
      const seen = pages.flatMap((p) => keys(p.items));
      expect(pages.length, `${name}: some pages`).toBeGreaterThan(3);
      expect(new Set(seen).size, `${name}: each once`).toBe(seen.length);
      const all = dayByDay(alone, made.posts);
      expect(seen, name).toEqual(all.slice(0, seen.length));
      if (name === 'the country') expect(pages, name).toHaveLength(MAX_FEED_PAGES_COUNTRY);
      if (!pages.at(-1)!.ended) expect(seen.length, `${name}: all of them`).toBe(all.length);
      // A page that shows nothing of one of the two hands its part of the cursor on as it was.
      const cursors = pages.flatMap((p) => p.nextCursor ?? []).map(said);
      for (let i = 1; i < cursors.length; i++) {
        const shown = pages[i]!.items.filter((item) => item.type === 'post').length;
        if (shown === 0 && ++handedOn.posts) expect(cursors[i]![2], `${name}, page ${i + 1}`).toEqual(cursors[i - 1]![2]);
        if (shown === pages[i]!.items.length && ++handedOn.groups) expect(cursors[i]![1], `${name}, page ${i + 1}`).toEqual(cursors[i - 1]![1]);
      }
    }
    expect(Math.min(handedOn.groups, handedOn.posts), 'pages of posts alone, and of events alone').toBeGreaterThan(0);
  }, 120_000);

  it('a post made between two pages waits for a new look; one that is hidden is gone from the next page', async () => {
    const tried: string[] = [];
    for (const [name, ask, older] of lists) {
      // The first page holds no post at all, so the second starts its posts from the newest.
      const alone = (await walk(ask)).flatMap((p) => p.items);
      const { from } = nowWindow(today, older);
      made.posts = onDays({ [from]: 4 });
      const first = await ask({ posts });
      if (!first.nextCursor || first.items.some((i) => i.type === 'post')) continue; // a short list: all on one page
      tried.push(name);
      const [gone] = made.posts.splice(1, 1);
      const came = onDays({ [first.items[0]!.date]: 1, [first.items.at(-1)!.date]: 2 });
      made.posts = [...came, ...made.posts];

      const rest: string[] = [];
      for (let cursor: string | null = first.nextCursor; cursor; ) {
        const page = await ask({ cursor, posts });
        rest.push(...keys(page.items));
        cursor = page.nextCursor;
      }
      const all = dayByDay(alone, onDays({ [from]: 4 }).filter((p) => p.id !== gone!.id));
      expect([...keys(first.items), ...rest], name).toEqual(all.slice(0, first.items.length + rest.length));
      expect(keys((await ask({ posts })).items), `${name}: a new look`).toEqual(expect.arrayContaining(came.slice(0, 1).map((p) => `post:${p.id}`)));
    }
    expect(tried, 'the lists that are long enough').toEqual(expect.arrayContaining(['an upazila, older', 'a district', 'the country']));
  }, 120_000);

  it('an event written since, on a day the posts have passed, waits for a new look too', async () => {
    // Not the country: the whole of its list can be one weekday.
    const alone = (await walk(wide.ask)).flatMap((p) => p.items);
    // A page of posts alone, down to the second day of the events: those of the day above it have come since.
    const day = alone.find((i) => i.date < alone[0]!.date)!.date;
    const [last, older] = onDays({ [day]: 2 }) as [FoundPost, FoundPost];
    made.posts = [last, older];
    const cursor = sealCursor(Buffer.from(JSON.stringify(['N', null, [last.at, last.id]])).toString('base64url'), `now:${wide.id}:new`, 1);
    const next = await wide.ask({ cursor, posts });
    expect(keys(next.items)).toEqual([`post:${older.id}`, ...keys(alone.filter((i) => i.date <= day))].slice(0, next.items.length));
    expect(next.items.length).toBeGreaterThan(1);
  }, 120_000);

  it('“People’s posts” reads no event and says nothing of how few there are; the country’s ends after five', async () => {
    made.posts = overDays(false);
    const only = { ...posts, only: true };
    const pages = await walk(busiest, only);
    expect(pages.flatMap((p) => keys(p.items))).toEqual(made.posts.map((p) => `post:${p.id}`));
    expect(pages[0]!.items).toHaveLength(NOW_PAGE);
    const country: Ask = async (o) => (await getNowPage('BD', { reach: 'country', now, ...o }))!;
    const followed: Ask = (o) => getNowFollowing([{ kind: 'place', id: 'BD' }], { now, ...o });
    for (const ask of [country, followed]) {
      const all = await walk(ask, only);
      expect(all).toHaveLength(MAX_FEED_PAGES_COUNTRY);
      expect(all.at(-1)).toMatchObject({ ended: true, nextCursor: null });
    }
    made.posts = [];
    const none = await getNowPage(quiet, { reach: 'union', now, posts: only });
    expect(none).toMatchObject({ reach: 'union', items: [], nextCursor: null });
    expect(Object.keys(none!).sort()).toEqual(['items', 'nextCursor', 'older', 'place', 'reach']);
  });

  it('a quiet place is thin however many posts it has, and shows another area only when it has nothing at all', async () => {
    const without = await getNowPage(quiet, { reach: 'union', now });
    expect(without).toMatchObject({ thin: true, wider: 'upazila', items: [], fallback: { items: expect.any(Array) } });
    const noPosts = await getNowPage(quiet, { reach: 'union', now, posts });
    expect(noPosts, 'no post anywhere: the same answer').toEqual({ ...without!, fallback: { ...without!.fallback!, nextCursor: noPosts!.fallback!.nextCursor } });
    made.posts = onDays({ [today]: 9 });
    const withPosts = await getNowPage(quiet, { reach: 'union', now, posts });
    expect(withPosts).toMatchObject({ thin: true, wider: 'upazila' });
    expect(withPosts!.items).toHaveLength(9);
    expect(withPosts!.fallback).toBeUndefined();
    // None here and some in the wider area: that area shows with its posts.
    made.without = quiet;
    const wider = await getNowPage(quiet, { reach: 'union', now, posts });
    expect(wider).toMatchObject({ thin: true, items: [] });
    expect(keys(wider!.fallback!.items).slice(0, 9)).toEqual(made.posts.map((p) => `post:${p.id}`));
  });

  it('a wide area remembers its events, never a post, and nobody writes into what it remembers', async () => {
    const [, ask] = lists.find(([name]) => name === 'the country')!;
    const alone = JSON.stringify(await ask({}));
    made.posts = onDays({ [today]: 3 });
    const first = JSON.stringify(await ask({ posts }));
    expect(JSON.stringify(await ask({ posts }))).toBe(first);
    const [hidden] = made.posts.splice(0, 1);
    const second = await ask({ posts });
    expect(keys(second.items).slice(0, 2)).toEqual(made.posts.map((p) => `post:${p.id}`));
    expect(JSON.stringify(second)).not.toContain(hidden!.id);
    expect(JSON.stringify(await ask({}))).toBe(alone);
  });

  it('a new post moves the pages of a wide area, and the works are not gone through again for it', async () => {
    made.posts = overDays(false);
    const before = await walk(wide.ask, posts);
    const read = works.read;
    made.posts = [...onDays({ [today]: 8 }), ...made.posts.filter((p) => p.date !== today)];
    const after = await walk(wide.ask, posts);
    expect(works.read).toBe(read);
    expect(keys(after[1]!.items)).not.toEqual(keys(before[1]!.items));
  }, 120_000);

  it('further down than what is remembered goes, the record itself is asked: a load may bring hundreds of new events between two pages', async () => {
    const day = addDays(today, -20);
    const cursor = sealCursor(Buffer.from(JSON.stringify(['N', [day, 0, '0'], null])).toString('base64url'), 'now:BD:new', 1);
    const [, ask] = lists.find(([name]) => name === 'the country')!;
    const { items } = await ask({ cursor, posts });
    expect(items).toHaveLength(NOW_PAGE);
    expect(items.every((i) => i.date <= day)).toBe(true);
  }, 120_000);

  it('a list is not entered from another one, nor deeper than it goes itself', async () => {
    made.posts = overDays(false);
    const only = { ...posts, only: true };
    const [mixed, chip] = [await busiest({ posts }), await busiest({ posts: only })];
    expect(mixed.nextCursor && chip.nextCursor, 'both go on').toBeTruthy();
    expect((await busiest({ cursor: chip.nextCursor, posts })).items, 'the chip’s cursor names any day').toEqual([]);
    expect((await busiest({ cursor: mixed.nextCursor, posts: only })).items).toEqual([]);
    // Every list of followed pages has one scope, and only that of the country ends after five.
    const followed = (id: string, cursor: string | null) => getNowFollowing([{ kind: 'place', id }], { now, cursor, posts });
    const [first] = made.posts;
    const sixth = sealCursor(Buffer.from(JSON.stringify(['N', null, [first!.at, first!.id]])).toString('base64url'), 'now:following:new', MAX_FEED_PAGES_COUNTRY);
    expect((await followed(wide.id, sixth)).items.length).toBeGreaterThan(0);
    expect(await followed('BD', sixth)).toEqual({ items: [], nextCursor: null, older: false });
  }, 120_000);

  it('a post hidden after it was found leaves no hole, and the next page goes on below it', async () => {
    made.posts = onDays({ [today]: 60 });
    const [last] = made.posts.slice(49, 50);
    made.hidden = [last!.id];
    const first = await busiest({ posts });
    expect(keys(first.items)).toEqual(made.posts.slice(0, 49).map((p) => `post:${p.id}`));
    const second = await busiest({ cursor: first.nextCursor, posts });
    expect(keys(second.items).slice(0, 10)).toEqual(made.posts.slice(50).map((p) => `post:${p.id}`));
  });

  it('without the option no post is looked for, and the two lists do not take each other’s cursors', async () => {
    made.posts = overDays(false);
    const plain = await busiest({});
    await getNowFollowing([{ kind: 'place', id: 'BD' }], { now });
    expect(made.looks).toBe(0);
    const mixed = await busiest({ posts });
    expect(plain.nextCursor && mixed.nextCursor, 'both go on').toBeTruthy();
    expect((await busiest({ cursor: plain.nextCursor, posts })).items).toEqual([]);
    expect((await busiest({ cursor: mixed.nextCursor })).items).toEqual([]);
    expect(await getNowFollowing([{ kind: 'place', id: 'BD' }], { now, cursor: mixed.nextCursor, posts })).toEqual({ items: [], nextCursor: null, older: false });
  });
});
