import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb, testIp } from '../src/lib/contrib/testing/e2e';
import { cleanPosts, refuseLive, seedPost } from '../src/lib/posts/testing';
import type { CommentList, PageRef, PostList } from '../src/lib/posts/types';
import { expect, OWN_PAGE, test } from './fixtures';

// Network step 3, check C73: nothing in bulk. A list of posts comes 20 at a time and ends at the
// page's newest 200 (the whole country's at 100), the comments of a post 50 at a time and end at the
// oldest 500, a cursor works only for the list it came from,
// nobody can ask for a member's posts or for more at once, and an answer holds a name and words,
// never an account id or a coordinate. Which posts a page lists is tested in
// src/lib/posts/read.int.test.ts; here one post of a real work is read on every one of its pages.
// Run with E2E_NET3=1 (playwright.config.ts).

test.skip(({ isMobile }) => !isMobile, 'no screen: once is enough');
test.describe.configure({ mode: 'serial' }); // one set of posts for all

/** Gafargaon: its pages are in no other test. */
const UPAZILA = 'U-213';
/** What the posts of this run say, and what their ids are made of. */
const SAID = `e2e no bulk ${testIp()} ${Date.now()}`;
/** One list ends after ten requests, so five of these are never listed on their own page. */
const POSTS = 205;

interface Work {
  work: string;
  title: string;
  district: string;
  office: string;
  firm: string;
}
let works: Work[];
let author: E2eAccount;
/** The newest of the posts, with a photo. */
let withPhoto: Awaited<ReturnType<typeof seedPost>>;

test.beforeAll(async ({}, { project }) => {
  if (!project.use.isMobile) return; // it runs before a test is skipped, and a second set of posts would stand on the same page
  const db = e2eDb();
  await refuseLive(db);
  works = await db<Work[]>`
    select anchor_record_id as work, coalesce(headline_bn, headline_en) as title, district_id as district, office_id::text as office, firm_id::text as firm from pub.work
     where upazila_id = ${UPAZILA} and anchor_record_id like 'C-%' and office_id is not null and firm_id is not null
     order by work_id limit 2`;
  author = await e2eAccount();
  // Long ago, so that they stand below what other tests post on the country's page meanwhile.
  await db`
    insert into app.post (post_id, account_id, page_kind, page_id, title_bn, title_en, body, created_at)
    select left(md5(${SAID} || i::text), 22), ${author.accountId}, 'work', ${works[0]!.work}, 'পরীক্ষার পাতা', 'A test page', ${SAID}, '2020-01-01T00:00:00Z'::timestamptz + i * interval '1 second'
      from generate_series(1, ${POSTS - 1}::int) i`;
  withPhoto = await seedPost({ accountId: author.accountId, page: { kind: 'work', id: works[0]!.work }, body: SAID, photos: [{ placeId: UPAZILA, rough: true }], createdAt: new Date('2020-01-02T00:00:00Z') });
});

test.afterAll(async () => {
  if (!author) return; // nothing was made
  await cleanPosts({ accounts: [author.accountId] });
  await cleanSignup({ accounts: [author.accountId], details: [author] });
});

const address = ({ kind, id }: PageRef, cursor?: string | null) => `/api/posts/page?${new URLSearchParams({ kind, id, ...(cursor ? { cursor } : {}) })}`;
const ownPage = (): PageRef => ({ kind: 'work', id: works[0]!.work });

test('a list comes 20 at a time and ends at the newest 200, the country’s at 100', async ({ context }) => {
  for (const [ref, requests] of [
    [ownPage(), 10],
    [{ kind: 'place', id: 'BD' }, 5],
  ] as [PageRef, number][]) {
    const seen = new Set<string>();
    let last = '9';
    let cursor: string | null = null;
    for (let request = 1; request <= requests; request++) {
      const answer = await context.request.get(address(ref, cursor), { headers: OWN_PAGE });
      expect(answer.status()).toBe(200);
      const list = (await answer.json()) as PostList;
      expect(list.posts, `${ref.id}, request ${request}`).toHaveLength(20);
      for (const post of list.posts) {
        expect(seen.has(post.id), `twice: ${post.id}`).toBe(false);
        seen.add(post.id);
        expect(post.at <= last, 'newest first').toBe(true);
        last = post.at;
      }
      // The last request says that there is more, and gives no way to it.
      expect({ next: list.next !== null, ended: list.ended }, `${ref.id}, request ${request}`).toEqual(request < requests ? { next: true, ended: undefined } : { next: false, ended: true });
      cursor = list.next;
    }
    if (ref.kind === 'work') expect(seen.size).toBe(200);
  }
});

test('a cursor works only for the list it came from', async ({ context }) => {
  const read = async (path: string) => {
    const answer = await context.request.get(path, { headers: OWN_PAGE });
    return { status: answer.status(), type: ((await answer.json()) as { type?: string }).type };
  };
  const { next } = (await (await context.request.get(address(ownPage()), { headers: OWN_PAGE })).json()) as { next: string };
  const [raw, depth, seal] = next.split('.');
  expect(await read(address(ownPage(), next))).toEqual({ status: 200, type: undefined });
  for (const path of [
    address({ kind: 'work', id: works[1]!.work }, next),
    address({ kind: 'place', id: UPAZILA }, next),
    address({ kind: 'place', id: 'BD' }, next),
    address(ownPage(), 'AAAAAAAAAAAA'),
    address(ownPage(), `${raw}.0.${seal}`), // the same place in the list, as if it were the first request
    address(ownPage(), `${raw}A.${depth}.${seal}`),
  ])
    expect(await read(path), path).toEqual({ status: 400, type: 'bad_request' });
});

test('there is no way to ask for a member’s posts, or for more at once', async ({ context }) => {
  for (const query of [
    '',
    'kind=place',
    'id=U-213',
    `kind=member&id=${author.accountId}`,
    `kind=place&id=U-213&account=${author.accountId}`,
    'kind=place&id=U-213&limit=1000',
    'kind=place&id=nowhere',
    "kind=work&id=C-1'--",
    `kind=place&id=U-213&cursor=${'A'.repeat(601)}`,
  ]) {
    const answer = await context.request.get(`/api/posts/page?${query}`, { headers: OWN_PAGE });
    expect(answer.status(), query).toBe(400);
  }
  // A page of the right form that is in no data lists nothing.
  const nowhere = await context.request.get(address({ kind: 'place', id: 'U-999999' }), { headers: OWN_PAGE });
  expect([nowhere.status(), await nowhere.json()]).toEqual([200, { posts: [], next: null }]);
});

test('an answer says a name and words, never an account or a coordinate, and is kept nowhere', async ({ context }) => {
  const answer = await context.request.get(address(ownPage()), { headers: OWN_PAGE });
  expect(answer.headers()['cache-control']).toBe('private, no-store');
  const text = await answer.text();
  const post = (JSON.parse(text) as PostList).posts[0]!;
  expect(post.id).toBe(withPhoto.postId);
  expect(Object.keys(post).sort()).toEqual(['at', 'body', 'comments', 'id', 'liked', 'likes', 'mark', 'mine', 'name', 'page', 'photos', 'planStaleThen', 'readAt', 'stageThen', 'state', 'strip']);
  expect(Object.keys(post.photos[0]!).sort()).toEqual(['atSite', 'height', 'id', 'placeBn', 'placeEn', 'rough', 'tag', 'thumbHeight', 'thumbWidth', 'v', 'width']);
  for (const secret of [author.accountId, withPhoto.photos[0]!.storedName, 'spot', 'account']) expect(text).not.toContain(secret);
  // A coordinate would be a number with decimals.
  const numbers: number[] = [];
  JSON.parse(text, (_, value: unknown) => (typeof value === 'number' ? void numbers.push(value) : value));
  expect(numbers.length).toBeGreaterThan(0);
  expect(numbers.filter((n) => !Number.isInteger(n))).toEqual([]);
});

test('only DeshMap’s own pages are answered', async ({ context }) => {
  for (const headers of [{}, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'none' }, { origin: 'https://elsewhere.example.com' }] as Record<string, string>[]) {
    const answer = await context.request.get(address(ownPage()), { headers });
    expect([answer.status(), ((await answer.json()) as { type: string }).type], JSON.stringify(headers)).toEqual([403, 'forbidden']);
  }
});

test('a work’s post is on the pages of its places, its office and its firm, with the work’s name; its author sees that it is theirs', async ({ context, baseURL }) => {
  const [{ work, title, district, office, firm }] = works as [Work];
  await context.addCookies([{ ...author.cookie, url: baseURL! }]);
  for (const ref of [{ kind: 'work', id: work }, { kind: 'place', id: UPAZILA }, { kind: 'place', id: district }, { kind: 'office', id: office }, { kind: 'firm', id: firm }] as PageRef[]) {
    // Other posts may stand above it on a page that is not ours alone.
    let found = false;
    for (let cursor: string | null | undefined; !found && cursor !== null; ) {
      const list: PostList = await (await context.request.get(address(ref, cursor), { headers: OWN_PAGE })).json();
      const post = list.posts.find((p) => p.id === withPhoto.postId);
      if (post) expect(post, `${ref.kind} ${ref.id}`).toMatchObject({ mine: true, page: { kind: 'work', id: work, titleBn: title, gone: false } });
      found = post !== undefined;
      cursor = list.next;
    }
    expect(found, `${ref.kind} ${ref.id}`).toBe(true);
  }
});

test('the comments of a post come 50 at a time and end at the oldest 500; a cursor is for that post alone, and no answer says whose account', async ({ context }) => {
  const [{ postId }, other] = [withPhoto, await seedPost({ accountId: author.accountId, page: { kind: 'work', id: works[1]!.work }, body: SAID, createdAt: new Date('2020-01-01T00:00:00Z') })];
  await e2eDb()`
    insert into app.post_comment (comment_id, post_id, account_id, body, created_at)
    select left(md5(${SAID} || 'comment' || i::text), 22), ${postId}, ${author.accountId}, 'no. ' || i, '2020-01-03T00:00:00Z'::timestamptz + i * interval '1 second' from generate_series(1, 505) i`;
  const ask = (query: Record<string, string> = {}, { post = postId, headers = OWN_PAGE as Record<string, string> } = {}) => context.request.get(`/api/posts/${post}/comments?${new URLSearchParams(query)}`, { headers });

  const read: string[] = [];
  let list: CommentList = { comments: [], next: null };
  for (let request = 1; request <= 10; request++) {
    const answer = await ask(list.next ? { cursor: list.next } : {});
    expect(answer.status(), `request ${request}`).toBe(200);
    expect(answer.headers()['cache-control']).toBe('private, no-store');
    const text = await answer.text();
    for (const secret of [author.accountId, 'account']) expect(text).not.toContain(secret);
    list = JSON.parse(text) as CommentList;
    expect(list.comments, `request ${request}`).toHaveLength(50);
    expect(Object.keys(list.comments[0]!).sort()).toEqual(['at', 'body', 'id', 'mark', 'mine', 'name']);
    read.push(...list.comments.map((c) => c.body));
    if (request > 1) continue;
    const [raw, depth, seal] = list.next!.split('.');
    for (const [cursor, post] of [
      [list.next!, other.postId],
      [`${raw}.0.${seal}`, postId], // as if it were the first request
      [`${raw}A.${depth}.${seal}`, postId],
      ['AAAAAAAAAAAA', postId],
    ] as const)
      expect((await ask({ cursor }, { post })).status(), cursor).toBe(400);
  }
  expect(read).toEqual(Array.from({ length: 500 }, (_, i) => `no. ${i + 1}`));
  expect([list.next, list.ended]).toEqual([null, true]);

  for (const query of [{ limit: '500' }, { offset: '50' }, { by: author.accountId }] as Record<string, string>[]) expect((await ask(query)).status(), JSON.stringify(query)).toBe(400);
  for (const headers of [{}, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'none' }, { origin: 'https://elsewhere.example.com' }] as Record<string, string>[]) expect((await ask({}, { headers })).status(), JSON.stringify(headers)).toBe(403);
});
