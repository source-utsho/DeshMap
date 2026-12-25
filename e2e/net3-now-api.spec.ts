import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb, testIp } from '../src/lib/contrib/testing/e2e';
import type { NowFoldItem, NowItem, NowList, NowPostItem } from '../src/lib/data/now';
import { cleanPosts, refuseLive, seedPost } from '../src/lib/posts/testing';
import { expect, OWN_PAGE, test } from './fixtures';

// Network step 3, checks C24, C25 and C36 at the feed's two addresses: a post is in them at once, for
// whom and in which words, "People's posts" alone, and nothing is kept by anybody. Which posts a reach
// holds and their place among the events is tested in src/lib/data/now-posts.int.test.ts and
// now-with-posts.int.test.ts; what the screen does with them in net3-feed.spec.ts (card 13).
// Run with E2E_NET3=1 (playwright.config.ts).

test.skip(({ isMobile }) => !isMobile, 'no screen: once is enough');
test.describe.configure({ mode: 'serial' }); // one set of posts for all

interface Work {
  work: string;
  work_id: string;
  office: string;
  firm: string;
  union: string;
  upazila: string;
  district: string;
}
let work: Work;
let author: E2eAccount;
/** On the work, and on a page of the union it is in. */
let onWork: string;
let onUnion: string;
const SAID = `e2e now ${testIp()} ${Date.now()}`;

test.beforeAll(async ({}, { project }) => {
  if (!project.use.isMobile) return; // it runs before a test is skipped
  const db = e2eDb();
  await refuseLive(db);
  // A work signed these days with everything a mark goes by, away from the pages of the other tests.
  work = (await db<Work[]>`
    select anchor_record_id as work, work_id::text, office_id::text as office, firm_id::text as firm, union_id as union, upazila_id as upazila, district_id as district
      from pub.work where signed_at > now() - interval '25 days' and anchor_record_id like 'C-%' and office_id is not null and firm_id is not null and union_id is not null
       and upazila_id not in ('U-166', 'U-213') order by md5(work_id::text) limit 1`)[0]!;
  author = await e2eAccount();
  onUnion = (await seedPost({ accountId: author.accountId, page: { kind: 'place', id: work.union }, body: `${SAID} union`, createdAt: new Date(Date.now() - 1_000) })).postId;
  onWork = (await seedPost({ accountId: author.accountId, page: { kind: 'work', id: work.work }, body: `${SAID} work`, photos: [{ placeId: work.upazila, rough: true }] })).postId;
});

test.afterAll(async () => {
  if (!author) return; // nothing was made
  await cleanPosts({ accounts: [author.accountId] });
  await cleanSignup({ accounts: [author.accountId], details: [author] });
});

const headers = () => ({ ...OWN_PAGE, 'x-real-ip': testIp() });
const now = (query: Record<string, string>) => `/api/now?${new URLSearchParams({ place: work.upazila, ...query })}`;
const mine = (list: NowList) => list.items.filter((i): i is NowPostItem => i.type === 'post' && [onWork, onUnion].includes(i.post.id));
const ids = (list: NowList) => mine(list).map((i) => i.post.id);

test('a post is in the feed at once, among the events, and the answer is kept nowhere', async ({ context }) => {
  const answer = await context.request.get(now({}), { headers: headers() });
  expect(answer.status()).toBe(200);
  expect(answer.headers()['cache-control']).toBe('private, no-store');
  const list = (await answer.json()) as NowList;
  expect(ids(list), 'the newest first').toEqual([onWork, onUnion]);
  const days = list.items.map((i) => i.date);
  expect(days).toEqual([...days].sort().reverse());
  const first = list.items.findIndex((i) => i.type !== 'post');
  expect(first, 'events too').toBeGreaterThan(1);
  expect(mine(list)[0]!.date >= list.items[first]!.date).toBe(true);
  // The same two for every wider reach, the ones whose events are remembered too.
  for (const reach of ['district', 'country']) expect(ids((await (await context.request.get(now({ reach }), { headers: headers() })).json()) as NowList), reach).toEqual([onWork, onUnion]);
  expect((await context.request.get(now({ reach: 'district', cursor: 'AAAAAAAAAAAA' }), { headers: headers() })).headers()['cache-control']).toBe('private, no-store');
});

test('an item holds what a card and the "You follow" mark need, and never an account', async ({ context, baseURL }) => {
  const read = async () => mine((await (await context.request.get(now({ posts: '1' }), { headers: headers() })).json()) as NowList);
  const [visitor] = await read();
  expect(Object.keys(visitor!).sort()).toEqual(['date', 'firmId', 'key', 'officeId', 'placeIds', 'post', 'type']);
  expect(Object.keys(visitor!.post).sort()).toEqual(
    ['at', 'body', 'comments', 'id', 'liked', 'likes', 'mark', 'mine', 'name', 'page', 'photos', 'planStaleThen', 'readAt', 'stageThen', 'state', 'strip'],
  );
  expect(visitor).toMatchObject({ key: `post:${onWork}`, officeId: work.office, firmId: work.firm, placeIds: [work.union, work.upazila, work.district], post: { mine: false, name: author.displayName, body: `${SAID} work` } });
  expect(visitor!.post.strip).toMatchObject({ kind: 'work' });
  expect(JSON.stringify(visitor)).not.toContain(author.accountId);

  await context.addCookies([{ ...author.cookie, url: baseURL! }]);
  const [own] = await read();
  expect(own!.post.mine).toBe(true);
  expect(JSON.stringify(own)).not.toContain(author.accountId);
});

test('the strip is in the reader’s language', async ({ context, baseURL }) => {
  const where = async () => {
    const list = (await (await context.request.get(now({ posts: '1' }), { headers: headers() })).json()) as NowList;
    const { strip } = mine(list)[1]!.post;
    return strip?.kind === 'place' ? strip.where : null;
  };
  expect(await where()).toMatch(/[ঀ-৿]/);
  await context.addCookies([{ name: 'lang', value: 'en', url: baseURL! }]);
  expect(await where()).toMatch(/[A-Za-z]/);
});

test('“People’s posts” gives posts alone, here and of what is followed', async ({ context }) => {
  const types = (items: NowItem[]) => [...new Set(items.map((i) => i.type))];
  const alone = (await (await context.request.get(now({ posts: '1' }), { headers: headers() })).json()) as NowList;
  expect(types(alone.items)).toEqual(['post']);
  expect(ids(alone)).toEqual([onWork, onUnion]);
  const fold = ((await (await context.request.get(now({ reach: 'country', posts: '0' }), { headers: headers() })).json()) as NowList).items.find((i): i is NowFoldItem => i.type === 'fold');
  expect(fold, 'events again without it').toBeTruthy();
  const opened = await context.request.get(`/api/now?${new URLSearchParams({ fold: fold!.open })}`, { headers: headers() });
  expect([opened.status(), opened.headers()['cache-control']]).toEqual([200, 'private, no-store']);

  const follow = async (data: object) => context.request.post('/api/now/following', { headers: headers(), data });
  for (const [items, expected] of [
    [[{ kind: 'firm', id: work.firm }], [onWork]],
    [[{ kind: 'place', id: work.union }], [onWork, onUnion]],
  ] as const) {
    const both = await follow({ items });
    expect(both.headers()['cache-control']).toBe('private, no-store');
    const list = (await both.json()) as NowList;
    expect(ids(list)).toEqual(expected);
    expect(types(list.items).length, 'events too').toBeGreaterThan(1);
    const posts = (await (await follow({ items, posts: true })).json()) as NowList;
    expect(types(posts.items)).toEqual(['post']);
    expect(ids(posts)).toEqual(expected);
  }
  expect((await follow({ items: [], posts: 'yes' })).status()).toBe(400);
  expect((await context.request.get(now({ posts: 'yes' }), { headers: headers() })).status()).toBe(400);
});

test('the map’s page with the feed open has the post in its first answer', async ({ context }) => {
  const html = await (await context.request.get(`/?${new URLSearchParams({ place: work.upazila, pane: 'stories' })}`)).text();
  expect(html).toContain(`post:${onWork}`);
  expect(html).not.toContain(author.accountId);
});

test('a post that is hidden is gone at the next request, of a remembered reach and of what is followed too', async ({ context }) => {
  await e2eDb()`update app.post set state = 'hidden' where post_id = ${onWork}`;
  for (const reach of ['upazila', 'district', 'country']) expect(ids((await (await context.request.get(now({ reach }), { headers: headers() })).json()) as NowList), reach).toEqual([onUnion]);
  const followed = await context.request.post('/api/now/following', { headers: headers(), data: { items: [{ kind: 'work', id: work.work }] } });
  expect(ids((await followed.json()) as NowList)).toEqual([]);
});
