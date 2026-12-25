import type { Page } from '@playwright/test';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { adminSignIn, cleanUp, closeE2eDb, e2eDb, identityOf, sameOrigin, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { cleanPosts, seedComment, seedPost } from '../src/lib/posts/testing';
import type { PageRef } from '../src/lib/posts/types';
import { expect, OWN_PAGE, test } from './fixtures';

// Network step 3 (posts) with its switch (DESHMAP_NET_POSTS) off: the site behaves exactly as before
// the step (docs/specs/network-3-posts, C70). Every new address answers "not found", no page shows
// a post or a way to make one, and the old forms and the console work as before.
//
// It runs in the normal suite (steps 1 and 2 off too) and with E2E_NET2=1 (steps 1 and 2 on: what
// the private preview shows until this step is switched on). Every card of the step keeps this file
// green; the tests of the switched-on step are e2e/net3-*.spec.ts, run with E2E_NET3=1
// (playwright.config.ts).
//
// A switch somebody forgot shows only where there is something to show. So posts are put in the
// database first, on four real pages. Never in the live database, though: there the ids below are
// made up and the tests that need a post are skipped.

const NET2 = process.env.E2E_NET2 === '1';
/** Kotalipara: its pages are in no other test, so these posts are in nobody's way. */
const UPAZILA = 'U-170';

/** One work and the pages of its upazila, its office and its firm. */
interface Sample {
  work: string;
  office: string;
  firm: string;
}
let sample: Sample;
/** Made up, until posts are seeded. */
const made = { postId: 'e2eOffPost_0123456789a', photoId: 'e2eOffPhoto_0123456789', commentId: 'e2eOffComment_01234567' };
/** What every seeded post and comment says: on no page while posts are off. */
const SAID = `e2e off ${testIp()}`;
let posts: string[] = [];
let author: E2eAccount | null = null;
/** Why there is no post to look for, or null. */
let noPosts: string | null = null;

const pagesOf = (s: Sample): (PageRef & { path: string })[] => [
  { kind: 'work', id: s.work, path: `/w/${s.work}` },
  { kind: 'place', id: UPAZILA, path: `/place/${UPAZILA}` },
  { kind: 'office', id: s.office, path: `/office/${s.office}` },
  { kind: 'firm', id: s.firm, path: `/firm/${s.firm}` },
];

test.beforeAll(async () => {
  const db = e2eDb();
  [sample] = await db<Sample[]>`
    select anchor_record_id as work, office_id::text as office, firm_id::text as firm from pub.work
     where upazila_id = ${UPAZILA} and stage = 'under_way' and anchor_record_id like 'C-%' and office_id is not null and firm_id is not null
     order by work_id limit 1`;
  const [{ name, has }] = await db<{ name: string; has: boolean }[]>`select current_database() as name, to_regclass('app.post') is not null as has`;
  if (name === 'deshmap') noPosts = 'test posts are never made in the live database (scripts/x4-scratch-db.sh)';
  else if (!has) noPosts = `migration 170 is not in ${name}`;
  if (noPosts) return;

  if (NET2) author = await e2eAccount(); // the contact key of the run is needed for it
  const accountId = author?.accountId ?? null;
  for (const page of pagesOf(sample)) {
    const post = await seedPost({ accountId, page, body: SAID, photos: [{ tag: 'during', placeId: UPAZILA, rough: true }] });
    posts.push(post.postId);
    made.commentId = await seedComment({ postId: post.postId, accountId, body: SAID });
    Object.assign(made, { postId: post.postId, photoId: post.photos[0].photoId });
  }
  // Two for a moderator: one that members' reports have hidden, one made under a hold.
  for (const state of ['hidden', 'waiting'] as const) posts.push((await seedPost({ accountId, page: { kind: 'place', id: UPAZILA }, body: SAID, state })).postId);
});

test.afterAll(async () => {
  if (posts.length) await cleanPosts({ posts, accounts: author ? [author.accountId] : [] });
  if (author) await cleanSignup({ accounts: [author.accountId], details: [{ way: author.way, detail: author.detail }] });
  posts = [];
  await closeE2eDb();
});

/** docs/specs/network-3-posts/PLAN.md §4: every new address with each method it answers. */
function addresses(): { method: 'GET' | 'POST' | 'DELETE'; path: string; data?: object }[] {
  const { postId, photoId, commentId } = made;
  const spots = [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2 }];
  return [
    { method: 'POST', path: '/api/posts', data: { page: { kind: 'place', id: UPAZILA }, body: SAID, photos: [] } },
    { method: 'DELETE', path: `/api/posts/${postId}` },
    { method: 'GET', path: `/api/posts/page?kind=place&id=${UPAZILA}` },
    { method: 'POST', path: '/api/posts/photo', data: Buffer.from('e2e') },
    { method: 'GET', path: `/api/posts/photo/${photoId}` },
    { method: 'GET', path: `/api/posts/photo/${photoId}?size=thumb` },
    { method: 'POST', path: `/api/posts/photo/${photoId}/blur`, data: { spots } },
    { method: 'GET', path: `/api/posts/${postId}/comments` },
    { method: 'POST', path: `/api/posts/${postId}/comments`, data: { body: SAID } },
    { method: 'DELETE', path: `/api/comments/${commentId}` },
    { method: 'POST', path: `/api/posts/${postId}/like`, data: { on: true } },
    { method: 'POST', path: '/api/posts/report', data: { target: 'post', id: postId, reason: 'false', body: '' } },
    { method: 'POST', path: '/api/posts/ask', data: { postId, reason: 'mine', body: SAID, true: true } },
    { method: 'POST', path: '/api/posts/ask-blur', data: { photoId, spots } },
    { method: 'POST', path: '/api/posts/message', data: { noticeId: '1', body: SAID } },
    { method: 'POST', path: '/api/admin/posts', data: { act: 'remove', postId, rule: 'x' } },
    { method: 'POST', path: '/api/admin/hold', data: { on: true, page: { kind: 'place', id: UPAZILA } } },
    { method: 'GET', path: `/p/${postId}` },
    { method: 'GET', path: '/ask/e2e-off-0123456789abcdef' },
    { method: 'GET', path: '/post-rules' },
  ];
}

/** Words of SPEC §5 that a page carries only with posts on, each a part with no apostrophe in it. */
const NEW_WORDS = [
  'নথি ও মানুষের পোস্ট থেকে তৈরি',
  'This page is made from the public record and people',
  'পোস্ট মানুষের নিজের কথা',
  'own words, under names they chose',
  'কেন দেরি বা কার দোষ, নথি তা বলে না',
  'does not say why it is late or who is at fault',
  'শুধু সরাসরি ক্যামেরা',
  'Live camera only',
  'এখন নতুন পোস্ট ও মন্তব্য একজন মডারেটর',
  'New posts and comments here now appear',
];
/** Parts of the step, by test id (a component's name in small letters), and the addresses they lead to. */
const NEW_PARTS = ['posts-section', 'post-card', 'post-button', 'record-strip', 'my-page-link', 'map-sheet-posts', 'my-posts'];
const NEW_LINKS = /href="\/(?:p\/|post-rules|ask\/)/;

function nothingNew(html: string, where: string): void {
  const found = [...NEW_WORDS.filter((w) => html.includes(w)), ...NEW_PARTS.filter((id) => html.includes(`"${id}"`)), ...(html.match(NEW_LINKS) ?? []), ...(html.includes(SAID) ? ['a seeded post'] : [])];
  expect(found, where).toEqual([]);
}

/** Every screen a post, or a way to make one, goes on. */
const screens = () => [...pagesOf(sample).map((p) => p.path), `/?place=${UPAZILA}`, `/?place=${UPAZILA}&pane=stories`, `/?work=${sample.work}`, '/me', '/following', '/capture', '/terms', '/privacy'];

async function openAndLook(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForLoadState('load');
  await expect(page.locator('h1, [data-testid="pane-rail"], main').first()).toBeVisible();
  nothingNew(await page.content(), path);
}

test.describe('network step 3, switched off', () => {
  test('the new addresses do not exist', async ({ page, baseURL, isMobile }) => {
    test.skip(!isMobile, 'no screen: once is enough');
    const headers = { ...OWN_PAGE, origin: new URL(baseURL!).origin };
    for (const { method, path, data } of addresses()) {
      const response = await page.request.fetch(path, { method, headers, data, maxRedirects: 0 });
      expect(response.status(), `${method} ${path}`).toBe(404);
      nothingNew(await response.text(), `${method} ${path}`);
    }
  });

  // In English; the four pages are opened in Bangla below.
  test('no page has a post on it, as it comes from the server', async ({ page, baseURL, isMobile }) => {
    test.skip(!isMobile, 'no screen: once is enough');
    test.skip(noPosts !== null, noPosts ?? '');
    test.slow(); // thirteen pages, each built at its first visit on a development server
    // Signed in as the author, where there is sign-up: "My page" would list what they posted.
    if (author) await page.context().addCookies([{ ...author.cookie, url: baseURL! }]);
    for (const path of screens()) {
      const response = await page.request.get(`${path}${path.includes('?') ? '&' : '?'}lang=en`);
      expect(response.status(), path).toBe(200);
      nothingNew(await response.text(), path);
    }
  });

  for (const [n, what] of ['the work', 'the place', 'the office', 'the firm'].entries()) {
    test(`${what} page is as before, opened`, async ({ page }) => {
      await openAndLook(page, pagesOf(sample)[n].path);
    });
  }

  test('the feed is as before', async ({ page, baseURL, isMobile }) => {
    test.skip(!isMobile, 'no screen: once is enough');
    test.skip(!NET2, 'the feed is step 1’s: E2E_NET2=1');
    const headers = { ...OWN_PAGE, origin: new URL(baseURL!).origin };
    const place = await page.request.get(`/api/now?place=${UPAZILA}`, { headers });
    expect(place.status()).toBe(200);
    // With posts it is never kept by the browser: a hidden post must be gone at the next look.
    expect(place.headers()['cache-control']).toBe('private, max-age=60');
    const following = await page.request.post('/api/now/following', { headers, data: { items: pagesOf(sample).map(({ kind, id }) => ({ kind, id })) } });
    expect(following.status()).toBe(200);
    for (const answer of [place, following]) {
      expect(Object.keys(await answer.json())).not.toContain('posts');
      nothingNew(await answer.text(), answer.url());
    }
  });

  test('the old forms take a photo and a report, from the gallery too', async ({ page, context, baseURL }) => {
    test.slow(); // three pages, opened
    await page.goto(`/w/${sample.work}`);
    for (const kind of ['photos', 'pin', 'report']) await expect(page.getByTestId(`contribute-${kind}`)).toBeAttached();
    await page.goto(`/contribute/${sample.work}?add=photos`);
    for (const id of ['tab-photos', 'tab-pin', 'tab-report', 'photo-take', 'photo-pick']) await expect(page.getByTestId(id)).toBeVisible();
    await expect(page.getByTestId('photo-input')).toBeAttached();
    await page.goto('/capture');
    await expect(page.getByTestId('capture-take')).toBeVisible();
    await expect(page.getByTestId('capture-pick')).toBeVisible();

    const headers = sameOrigin(baseURL!, testIp());
    try {
      const upload = await context.request.post('/api/media', { headers: { ...headers, 'content-type': 'image/jpeg' }, data: await makeJpeg(640, 480) });
      expect(upload.status()).toBe(201);
      const { mediaId } = await upload.json();
      for (const data of [
        { kind: 'photos', recordId: sample.work, photos: [{ mediaId, tag: 'during' }] },
        { kind: 'report', recordId: sample.work, category: 'stopped', text: 'e2e off' },
      ]) {
        expect((await context.request.post('/api/contrib', { headers, data })).status(), data.kind).toBe(201);
      }
    } finally {
      await cleanUp({ identities: [await identityOf(context)] });
    }
  });

  test('the console signs in with the key and a label, and has no post in it', async ({ page, context, baseURL }) => {
    await page.goto('/admin');
    for (const id of ['admin-label', 'admin-key', 'admin-signin']) await expect(page.getByTestId(id)).toBeVisible();
    const label = await adminSignIn(context.request, baseURL!, `e2e-off-${Date.now()}`);
    try {
      await openAndLook(page, '/admin');
      await expect(page.getByTestId('admin-key')).toHaveCount(0);
    } finally {
      await cleanUp({ moderators: [label] });
    }
  });
});
