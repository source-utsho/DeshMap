import type { Locator, Page } from '@playwright/test';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb, testIp } from '../src/lib/contrib/testing/e2e';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { LAYERS, SOURCES } from '../src/lib/map/data-layers';
import { buildBasemapStyle } from '../src/lib/map/style';
import { cleanPosts, refuseLive, seedPost } from '../src/lib/posts/testing';
import type { PageRef } from '../src/lib/posts/types';
import { expect, mapReady, test } from './fixtures';

// Network step 3, card 16: the latest three posts on the map's sheet of a work and of a place
// (docs/specs/network-3-posts, C26, C71): as server HTML, below a work's facts and a place's first
// list of works, with a way to the page; and the map itself gains nothing. The whole card of a post:
// net3-post-card.spec.ts; the size of `/`: map-budget.spec.ts. Run with E2E_NET3=1.

test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');
test.describe.configure({ mode: 'default' }); // one set of posts for all

/** Bheramara: its pages are in no other test. Nobody posts about Louhajang. */
const UPAZILA = 'U-306';
const QUIET = 'U-205';
const SAID = `e2e sheet ${testIp()} ${Date.now()}`;
/** All the letters a post may have, in many lines, with a word that has no end. */
const LONG = `${SAID} 3\n${'দীর্ঘশব্দ'.repeat(12)}\n${'কাজ তিন মাস ধরে বন্ধ।\n'.repeat(20)}`.slice(0, 500).trim();

const WORDS = {
  bn: { title: 'মানুষের সবশেষ পোস্ট', all: 'এই পাতার সব পোস্ট' },
  en: { title: 'Latest posts from people', all: 'All posts on this page' },
} as const;

/** The work with four posts, another one of its upazila with one, and one nobody posts about. */
let busy: string;
let other: string;
let quiet: string;
let author: E2eAccount;
/** The newest post of the busy work. */
let newest: string;

test.beforeAll(async ({}, { project }) => {
  if (!project.use.isMobile) return; // it runs before a test is skipped
  const db = e2eDb();
  await refuseLive(db);
  const worksOf = (upazila: string) => db<{ id: string }[]>`select anchor_record_id as id from pub.work where upazila_id = ${upazila} and anchor_record_id like 'C-%' order by work_id limit 2`;
  [busy, other] = (await worksOf(UPAZILA)).map((w) => w.id);
  [quiet] = (await worksOf(QUIET)).map((w) => w.id);
  author = await e2eAccount({ displayName: 'e2e মোহাম্মদ আনোয়ারুল ইসলাম চৌধুরী' });
  const post = async (page: PageRef, minutes: number, body: string) =>
    (await seedPost({ accountId: author.accountId, page, body, createdAt: new Date(Date.now() - minutes * 60_000) })).postId;
  const work = { kind: 'work', id: busy } as const;
  await post(work, 40, `${SAID} 1`);
  await post(work, 30, `${SAID} 2`);
  await post(work, 20, LONG);
  newest = await post(work, 10, `${SAID} 4`);
  await post({ kind: 'place', id: UPAZILA }, 6, `${SAID} place`);
  await post({ kind: 'work', id: other }, 5, `${SAID} other`);
});

test.afterAll(async () => {
  if (!author) return; // nothing was made
  await cleanPosts({ accounts: [author.accountId] });
  await cleanSignup({ accounts: [author.accountId], details: [author] });
});

async function open(page: Page, query: string, lang: Lang): Promise<Locator> {
  await page.context().addCookies([{ name: LANG_COOKIE, value: lang, url: new URL(test.info().project.use.baseURL!).origin }]);
  await page.goto(`/?${query}`);
  return page.getByTestId('map-sheet-posts');
}

/** The way to the page's own section, where all its posts are, whole. */
async function follow(page: Page, section: Locator, lang: Lang): Promise<Locator> {
  const all = section.getByRole('link', { name: WORDS[lang].all, exact: true });
  await expect(all).toHaveCount(1);
  await all.click();
  const posts = page.getByTestId('posts-section');
  await expect(posts).toBeInViewport({ timeout: 30_000 });
  return posts;
}

for (const lang of LANGS) {
  test(`a work’s sheet: its latest three posts under its facts, and the way to all (${lang})`, async ({ page }) => {
    const section = await open(page, `work=${busy}`, lang);
    await expect(section.getByRole('heading', { level: 2 })).toHaveText(WORDS[lang].title);
    await expect(section.getByTestId('post-body')).toHaveText([`${SAID} 4`, LONG, `${SAID} 2`]);
    // The sheet's own work is not named again; and it is the bare card: nothing in it to press but links.
    await expect(section.getByTestId('post-page')).toHaveCount(0);
    await expect(section.getByRole('button')).toHaveCount(0);
    expect(await section.evaluate((el) => el.previousElementSibling?.getAttribute('data-testid')), 'what stands before it').toBe('work-open');

    // A long post is cut after a few lines, a short one is not, and nothing makes the page wider.
    const lines = await section.getByTestId('post-body').evaluateAll((all) =>
      all.map((el) => {
        const line = parseFloat(getComputedStyle(el).lineHeight);
        return { shown: Math.round(el.clientHeight / line), all: Math.round(el.scrollHeight / line) };
      }),
    );
    expect(lines[1].shown).toBe(4);
    expect(lines[1].all).toBeGreaterThan(8);
    for (const i of [0, 2]) expect(lines[i].shown).toBe(lines[i].all);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

    const posts = await follow(page, section, lang);
    expect(new URL(page.url()).pathname).toBe(`/w/${busy}`);
    await expect(posts.getByTestId('post-body')).toHaveText([`${SAID} 4`, LONG, `${SAID} 2`, `${SAID} 1`]);
    expect(await posts.getByTestId('post-body').nth(1).evaluate((el) => el.scrollHeight - el.clientHeight), 'whole on the page').toBeLessThan(6);
  });

  test(`a place’s sheet: the latest three of the place and its works, under its first works, and the way to all (${lang})`, async ({ page }) => {
    const section = await open(page, `place=${UPAZILA}`, lang);
    await expect(section.getByRole('heading', { level: 2 })).toHaveText(WORDS[lang].title);
    await expect(section.getByTestId('post-body')).toHaveText([`${SAID} other`, `${SAID} place`, `${SAID} 4`]);
    // A post on one of its works says which.
    await expect(section.getByTestId('post-page')).toHaveCount(2);

    // The sheet opens on what it showed before: the posts start below its first view, under its first list
    // (open tenders, or the works under way where none is open). And a thumb gets there: a long list waits
    // for "Show more".
    const sheet = page.locator('.dm-sheet-body');
    const top = () => section.evaluate((el) => Math.round(el.getBoundingClientRect().top - el.closest('.dm-sheet-body')!.getBoundingClientRect().top));
    const [view, first] = [await sheet.evaluate((el) => el.clientHeight), await top()];
    expect(first).toBeGreaterThan(view);
    const list = sheet.locator('[data-section]:has([data-testid="work-card"])').first();
    expect(await section.evaluate((el) => el.previousElementSibling?.getAttribute('data-section')), 'what stands before it').toBe(await list.getAttribute('data-section'));
    const works = list.getByTestId('work-card');
    const drawn = await works.count();
    let screens = 0;
    for (; (await top()) > view / 2 && screens < 12; screens++) {
      await sheet.evaluate((el) => (el.scrollTop += el.clientHeight));
      await page.waitForTimeout(400); // a list that grows by itself would ask for its next part now
    }
    expect(screens, 'half-open screens to the posts').toBeLessThan(12);
    await expect(works).toHaveCount(drawn);
    if (drawn >= 20) await expect(list.getByTestId('work-list-more')).toBeVisible();

    const posts = await follow(page, section, lang);
    await expect(page.getByTestId('place-page')).toHaveAttribute('data-place', UPAZILA);
    await expect(posts.getByTestId('post-card').filter({ hasText: SAID })).toHaveCount(6);
  });
}

test('it comes from the server and brings no client part; the country’s sheet has none, nor has a page without posts', async ({ page }) => {
  const get = async (query: string) => {
    const response = await page.request.get(`/?${query}lang=en`);
    expect(response.status()).toBe(200);
    const html = await response.text();
    // Each client part of a page is named in the data that comes with its HTML: `5:I[module,[files],"Name"]`.
    const parts = new Set([...html.matchAll(/:I\[.*?,\\"([^"\\]*)\\"\]\\n/g)].map((m) => m[1]));
    return { drawn: html.replace(/<script[\s\S]*?<\/script>/g, ''), parts: [...parts].sort() };
  };
  const [work, place, noWork, noPlace, country] = [await get(`work=${busy}&`), await get(`place=${UPAZILA}&`), await get(`work=${quiet}&`), await get(`place=${QUIET}&`), await get('')];
  for (const { drawn } of [work, place]) {
    expect(drawn).toContain(WORDS.en.title);
    expect(drawn).toContain(`${SAID} 4`);
  }
  for (const { drawn } of [noWork, noPlace, country]) {
    expect(drawn).toContain('data-testid="sheet"');
    expect(drawn).not.toContain('map-sheet-posts');
    expect(drawn).not.toContain(WORDS.en.title);
  }
  expect(work.parts.length).toBeGreaterThan(5);
  expect(work.parts).toEqual(noWork.parts);
  expect(place.parts).toEqual(noPlace.parts);
});

test('a hidden post is gone from both sheets at the next request', async ({ page }) => {
  await e2eDb()`update app.post set state = 'hidden' where post_id = ${newest}`;
  try {
    await expect((await open(page, `work=${busy}`, 'bn')).getByTestId('post-body')).toHaveText([LONG, `${SAID} 2`, `${SAID} 1`]);
    await expect((await open(page, `place=${UPAZILA}`, 'bn')).getByTestId('post-body')).toHaveText([`${SAID} other`, `${SAID} place`, LONG]);
  } finally {
    await e2eDb()`update app.post set state = 'public' where post_id = ${newest}`;
  }
});

test('the map gains nothing: no layer, no source, no marker', async ({ page }) => {
  // What the map draws by its own code, which knows nothing of posts: what it draws with posts off.
  const basemap = buildBasemapStyle({ theme: 'light', lang: 'bn', tiles: '', fonts: { bn: 'bn', latin: 'latin' } });
  const own = { layers: [...basemap.layers.map((l) => l.id), ...Object.values(LAYERS)], sources: [...Object.keys(basemap.sources), ...Object.values(SOURCES)] };
  for (const query of [`place=${UPAZILA}`, `work=${busy}`]) {
    await expect((await open(page, query, 'bn')).getByTestId('post-card')).toHaveCount(3);
    await mapReady(page);
    const drawn = await page.evaluate(() => {
      const { layers, sources } = window.__deshmap!.getMap().getStyle();
      return { layers: layers.map((l) => l.id), sources: Object.keys(sources), markers: document.querySelectorAll('.maplibregl-marker').length };
    });
    expect(drawn.layers.length).toBeGreaterThan(basemap.layers.length);
    expect(drawn.layers.filter((id) => !own.layers.includes(id) || /post/i.test(id))).toEqual([]);
    expect(drawn.sources.filter((id) => !own.sources.includes(id) || /post/i.test(id))).toEqual([]);
    expect(drawn.markers).toBe(0);
  }
});

test('a post deleted at its own address is not on the sheet under the feed either, which Back shows as it was drawn before', async ({ page }) => {
  const me = await e2eAccount({ displayName: 'e2e me' });
  try {
    const { postId } = await seedPost({ accountId: me.accountId, page: { kind: 'place', id: QUIET }, body: `${SAID} mine` });
    await page.context().addCookies([{ ...me.cookie, url: new URL(test.info().project.use.baseURL!).origin }]);
    const section = await open(page, `place=${QUIET}&pane=stories`, 'en');
    await expect(section).toHaveCount(1, { timeout: 30_000 });
    const inFeed = page.getByTestId('now-view').locator(`li[data-key="post:${postId}"]`);
    await inFeed.getByTestId('post-comments').click({ timeout: 30_000 });
    const post = page.getByTestId('open-post');
    await post.getByTestId('post-menu-button').click({ timeout: 30_000 });
    await post.getByTestId('post-delete').click();
    await post.getByTestId('post-delete-yes').click();
    await expect(page.getByTestId('post-gone')).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('now-view')).toBeVisible({ timeout: 30_000 });
    await expect(inFeed).toHaveCount(0);
    await expect(section).toHaveCount(0, { timeout: 30_000 });
  } finally {
    await cleanPosts({ accounts: [me.accountId] });
    await cleanSignup({ accounts: [me.accountId], details: [me] });
  }
});
