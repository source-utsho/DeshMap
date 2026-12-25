import type { Locator, Page } from '@playwright/test';
import sharp from 'sharp';
import { cleanSignup, e2eAccount } from '../src/lib/auth/testing/e2e';
import { cleanUp, e2eDb, seedBefore } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { cleanPosts, seedComment, seedNotice, seedPost, type SeedPost } from '../src/lib/posts/testing';
import { expect, test } from './fixtures';
import { madeUpPhone } from './made-up-phone';

// Network step 3, check C69: every screen of the step on a phone, 360 px wide, in Bangla and in
// English: nothing scrolls sideways, and everything a finger presses is at least 44 px each way.
// Run with E2E_NET3=1 (playwright.config.ts).
//
// One list. A card adds its screens under its own marker, and the loop at the foot measures them.
// E2E_SHOTS_DIR, when set, keeps a picture of each screen there for the reviewer.

interface Screen {
  /** In the test's name and the picture's. */
  name: string;
  /**
   * Opens it and answers the part to measure: the new section, the sheet, or the whole `main` of a
   * page of this step. Not the whole of a page that was there before: its tables hold smaller links.
   * The language is chosen already. `after` takes what removes the rows made here; the last one
   * given runs first, whatever happens.
   */
  open(page: Page, at: { lang: Lang; baseURL: string; after: (clean: () => Promise<unknown>) => void }): Promise<Locator>;
  /** A request of this screen fails on purpose, and the browser logs it. */
  fails?: true;
}

/** For the screens of card 5: a firm with a short address, another one for each screen and language, as they are opened side by side. */
const SHORT_ADDRESS = 'Bogra';
async function firmOf(screen: number, lang: Lang): Promise<string> {
  const [firm] = await e2eDb()<{ id: string }[]>`
    select f.firm_id::text as id from pub.firm f
     where f.address like ${`%${SHORT_ADDRESS}%`} and length(f.address) between 5 and 22 and exists (select 1 from pub.work w where w.firm_id = f.firm_id)
     order by f.firm_id offset ${screen * 2 + LANGS.indexOf(lang)} limit 1`;
  expect(firm, 'a firm with a short address').toBeTruthy();
  return firm!.id;
}

/** Opens the page of one of those firms as a member who has posted there: words and four photos, a long name, a long word. */
async function openPosts(page: Page, { lang, baseURL, after }: Parameters<Screen['open']>[1], screen: number, posts = 2): Promise<Locator> {
  const member = await e2eAccount({ displayName: 'e2e মোহাম্মদ আনোয়ারুল ইসলাম চৌধুরী' });
  after(() => cleanSignup({ accounts: [member.accountId], details: [member] }));
  after(() => cleanPosts({ accounts: [member.accountId] }));
  const firm = await firmOf(screen, lang);
  const photo = { placeId: 'U-166', rough: true, picture: await sharp(await makeJpeg(480, 360)).webp().toBuffer() };
  for (let i = 0; i < posts; i++) {
    await seedPost({
      accountId: member.accountId,
      page: { kind: 'firm', id: firm },
      body: i > 0 ? 'কাজ শুরু হয়নি।' : `রাস্তার কাজ তিন মাস ধরে বন্ধ।\nhttps://example.com/${'long-'.repeat(12)}\n${'দীর্ঘশব্দ'.repeat(9)}`,
      photos: i > 0 ? [] : [{ ...photo, tag: 'during' }, photo, photo, photo],
      likeCount: i > 0 ? 0 : 12,
      createdAt: new Date(Date.now() - (i + 1) * 60_000),
    });
  }
  await page.context().addCookies([{ ...member.cookie, url: baseURL }]);
  await page.goto(`/firm/${firm}`);
  const section = page.getByTestId('posts-section');
  await expect(section.getByTestId('post-card')).toHaveCount(Math.min(20, posts));
  await section.evaluate((el) => el.scrollIntoView());
  return section;
}

/** The post sheet (card 7) of a member with a long name, on the page of one of those firms. */
async function openPostSheet(page: Page, { lang, baseURL, after }: Parameters<Screen['open']>[1], screen: number): Promise<Locator> {
  const member = await e2eAccount({ displayName: 'e2e মোহাম্মদ আনোয়ারুল ইসলাম চৌধুরী' });
  after(() => cleanSignup({ accounts: [member.accountId], details: [member] }));
  after(() => cleanPosts({ accounts: [member.accountId] }));
  await page.context().addCookies([{ ...member.cookie, url: baseURL }]);
  await page.goto(`/firm/${await firmOf(screen, lang)}`);
  await page.getByTestId('posts-section').getByTestId('post-button').click();
  await expect(page.getByTestId('post-name-line')).toBeVisible({ timeout: 30_000 });
  return page.getByTestId('post-sheet');
}

/** A work with a pin: its page has every part a work's page can have. */
async function workPath(nth = 0): Promise<string> {
  const [{ id }] = await e2eDb()<{ id: string }[]>`
    select w.anchor_record_id as id from pub.work w join pub.work_place p using (work_id)
     where p.precision = 1 and p.feature_id is not null and w.anchor_record_id like 'C-%' and w.stage = 'under_way' order by w.work_id limit 1 offset ${nth}`;
  return `/w/${id}`;
}

/** A member with a long name reads their own post on a work at its own address: a long word in it, and two photos. */
async function openAddress(
  page: Page,
  { baseURL, after }: Parameters<Screen['open']>[1],
  over: Partial<SeedPost> = {},
  more: (postId: string, accountId: string) => Promise<unknown> = async () => {},
): Promise<Locator> {
  const member = await e2eAccount({ displayName: 'e2e মোহাম্মদ আনোয়ারুল ইসলাম চৌধুরী' });
  after(() => cleanSignup({ accounts: [member.accountId], details: [member] }));
  after(() => cleanPosts({ accounts: [member.accountId] }));
  const picture = await sharp(await makeJpeg(1600, 1200)).webp().toBuffer();
  const { postId } = await seedPost({
    accountId: member.accountId,
    page: { kind: 'work', id: (await workPath(1)).slice(3) }, // its photos go while other tests look at the first one
    body: `রাস্তার কাজ তিন মাস ধরে বন্ধ।\nhttps://example.com/${'long-'.repeat(12)}`,
    photos: [{ placeId: 'U-166', rough: true, tag: 'during', picture }, { atSite: true, picture }],
    likeCount: 12,
    ...over,
  });
  await more(postId, member.accountId);
  await page.context().addCookies([{ ...member.cookie, url: baseURL }]);
  await page.goto(`/p/${postId}`);
  return page.locator('main');
}

/** The blur editor over a post's own address, with a mark the size of a finger in the corner and one in the middle. */
async function openBlur(page: Page, at: Parameters<Screen['open']>[1]): Promise<Locator> {
  const main = await openAddress(page, at);
  await main.getByTestId('post-menu-button').click();
  await main.getByTestId('post-blur').click();
  await main.getByTestId('post-blur-photo').first().click();
  const sheet = page.getByTestId('blur-sheet');
  await sheet.getByTestId('blur-photo').tap({ position: { x: 3, y: 3 } });
  await sheet.getByTestId('blur-add').click();
  await expect(sheet.getByTestId('blur-mark')).toHaveCount(2);
  return sheet;
}

/** The camera over the post sheet on a work's page, with a good position and so many photos taken. */
async function openCamera(page: Page, { baseURL, after }: Parameters<Screen['open']>[1], photos: number) {
  const member = await e2eAccount({ displayName: 'e2e মোহাম্মদ আনোয়ারুল ইসলাম চৌধুরী' });
  after(() => cleanSignup({ accounts: [member.accountId], details: [member] }));
  const phone = await madeUpPhone(page);
  await page.context().addCookies([{ ...member.cookie, url: baseURL }]);
  await page.goto(await workPath());
  await page.getByTestId('contribute-entry').getByTestId('post-button').click();
  await expect(page.getByTestId('post-name-line')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('photo-add').click();
  await page.getByTestId('cam-open').click({ timeout: 30_000 });
  await phone.give({ lat: 24, lng: 90 });
  for (let n = 1; n <= photos; n++) {
    await page.getByTestId('cam-shutter').click();
    await expect(page.getByTestId('cam-count')).toHaveText(new RegExp(`^(${n}|${'০১২৩৪'[n]})/`));
  }
  return { phone, sheet: page.getByTestId('post-sheet'), camera: page.getByTestId('cam-sheet') };
}

/** A member with a long name, on a phone whose position and camera are made up (card 10). */
async function openPhone(page: Page, { baseURL, after }: Parameters<Screen['open']>[1], path: string) {
  const member = await e2eAccount({ displayName: 'e2e মোহাম্মদ আনোয়ারুল ইসলাম চৌধুরী' });
  after(() => cleanSignup({ accounts: [member.accountId], details: [member] }));
  const phone = await madeUpPhone(page);
  await page.context().addCookies([{ ...member.cookie, url: baseURL }]);
  await page.goto(path);
  return phone;
}
/** The camera view and one photo in it, taken where more than five works stand together: the sheet asks which work it is of. */
async function openWhich(page: Page, at: Parameters<Screen['open']>[1], more: { lat?: number; lng?: number; accuracy?: number } = {}) {
  const [spot] = await e2eDb()<{ lng: number; lat: number }[]>`
    select st_x(at) as lng, st_y(at) as lat
      from (select st_snaptogrid(p.geom, 0.001) as at, min(p.work_id) as first
              from pub.work_place p join pub.work w using (work_id)
             where p.precision = 1 and st_geometrytype(p.geom) = 'ST_Point' and w.stage is distinct from 'cancelled'
             group by 1 having count(distinct p.work_id) between 7 and 12) cell
     order by first limit 1`;
  const phone = await openPhone(page, at, '/?pane=camera');
  await page.getByTestId('camera-start-button').click({ timeout: 30_000 });
  const shutter = page.getByTestId('camera-shutter');
  await expect(page.getByTestId('shot-line')).not.toBeEmpty({ timeout: 30_000 });
  await phone.give({ ...spot!, ...more });
  await expect(shutter).not.toHaveAttribute('aria-disabled');
  await shutter.click();
  await expect(page.getByTestId('which-none')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('which-offered').locator('.dm-skeleton')).toHaveCount(0);
  return { phone, sheet: page.getByTestId('post-sheet') };
}

/** The feed of an upazila with works signed these days, for the screens of card 13; a member with a long name has posted there on such a work, and the reader follows the upazila. `work`: such a work is open on the map. */
async function openFeed(page: Page, { lang, baseURL, after }: Parameters<Screen['open']>[1], screen: number, posts: number, work = false): Promise<Locator> {
  const [area] = await e2eDb()<{ id: string; work: string }[]>`
    select upazila_id as id, min(anchor_record_id) as work from pub.work
     where signed_at > now() - interval '25 days' and anchor_record_id like 'C-%' and upazila_id like 'U-%' and upazila_id not in ('U-166', 'U-213')
     group by 1 having count(*) between 4 and 12 order by md5(upazila_id || 'layout') offset ${screen * 2 + LANGS.indexOf(lang)} limit 1`;
  const member = await e2eAccount({ displayName: 'e2e মোহাম্মদ আনোয়ারুল ইসলাম চৌধুরী' });
  after(() => cleanSignup({ accounts: [member.accountId], details: [member] }));
  after(() => cleanPosts({ accounts: [member.accountId] }));
  const photo = { placeId: area!.id, rough: true, picture: await sharp(await makeJpeg(480, 360)).webp().toBuffer() };
  for (let i = 0; i < posts; i++) {
    await seedPost({
      accountId: member.accountId,
      page: i > 0 ? { kind: 'place', id: area!.id } : { kind: 'work', id: area!.work },
      body: i > 0 ? 'কাজ শুরু হয়নি।' : `রাস্তার কাজ তিন মাস ধরে বন্ধ।\nhttps://example.com/${'long-'.repeat(12)}`,
      photos: i > 0 ? [] : [photo, photo, photo],
      likeCount: i > 0 ? 0 : 12,
      createdAt: new Date(Date.now() - (i + 1) * 60_000),
    });
  }
  await page.context().addCookies([{ ...member.cookie, url: baseURL }]);
  const since = new Date(Date.now() - 86_400_000).toISOString();
  await page.addInitScript((store) => localStorage.setItem('dm-follow-v1', JSON.stringify(store)), { v: 1, items: [{ kind: 'place', id: area!.id, since }], seen: {}, sync: false, pending: [], lastVisit: since });
  await page.goto(`/?place=${area!.id}${work ? `&work=${area!.work}` : ''}&pane=stories`);
  const view = page.getByTestId('now-view');
  await expect(view).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  return view;
}

/** "Post" in that feed, tapped: the sheet asks which page it is for, and offers the work and the place on the map. */
async function openQuestion(page: Page, at: Parameters<Screen['open']>[1], screen: number): Promise<Locator> {
  await openFeed(page, at, screen, 0, true);
  await page.getByTestId('feed-pane').getByTestId('post-button').click();
  await expect(page.getByTestId('post-near')).toHaveCount(2, { timeout: 30_000 });
  return page.getByTestId('post-sheet');
}

/** The foot of a sheet on the map, drawn up to its full height: three posts on a work, by a member with a long name, one of them with photos. */
async function openSheet(page: Page, { lang, after }: Parameters<Screen['open']>[1], kind: 'work' | 'place'): Promise<Locator> {
  // Another place for each language, as they are opened side by side.
  const upazila = { bn: 'U-17', en: 'U-229' }[lang];
  const [{ id }] = await e2eDb()<{ id: string }[]>`
    select anchor_record_id as id from pub.work where upazila_id = ${upazila} and anchor_record_id like 'C-%' order by work_id offset ${kind === 'work' ? 0 : 1} limit 1`;
  const member = await e2eAccount({ displayName: 'e2e মোহাম্মদ আনোয়ারুল ইসলাম চৌধুরী' });
  after(() => cleanSignup({ accounts: [member.accountId], details: [member] }));
  after(() => cleanPosts({ accounts: [member.accountId] }));
  const photo = { placeId: upazila, rough: true, picture: await sharp(await makeJpeg(480, 360)).webp().toBuffer() };
  const bodies = [`রাস্তার কাজ তিন মাস ধরে বন্ধ।\nhttps://example.com/${'long-'.repeat(12)}\n${'কেউ কিছু বলে না। '.repeat(14)}`, 'কাজ শুরু হয়নি।', 'দীর্ঘশব্দ'.repeat(9)];
  for (const [i, body] of bodies.entries()) {
    await seedPost({ accountId: member.accountId, page: { kind: 'work', id }, body, photos: i === 1 ? [{ ...photo, tag: 'during' }, photo] : [], likeCount: i * 12, createdAt: new Date(Date.now() - (i + 1) * 60_000) });
  }
  await page.goto(kind === 'work' ? `/?work=${id}` : `/?place=${upazila}`);
  const section = page.getByTestId('map-sheet-posts');
  await expect(section.getByTestId('post-card')).toHaveCount(3);
  await page.getByTestId('sheet-handle').focus();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByTestId('sheet')).toHaveAttribute('data-stop', 'full');
  await section.evaluate((el) => {
    const sheet = el.closest('.dm-sheet-body')!;
    sheet.scrollTop += el.getBoundingClientRect().top - sheet.getBoundingClientRect().top;
  });
  return section;
}

/** What stands too close: controls whose words stand out of them, and those that something else covers at an edge, where a finger then meets another one. */
function crowded(controls: Locator): Promise<string[]> {
  return controls.evaluateAll((all) =>
    all.flatMap((el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      const [x, y] = [(left + right) / 2, (top + bottom) / 2];
      const edges = [[x, top + 1], [x, bottom - 1], [left + 1, y], [right - 1, y]] as const;
      const name = el.getAttribute('data-testid') ?? el.textContent;
      return [...(el.scrollWidth > el.clientWidth ? [`${name}: its words stand out`] : []), ...(edges.some(([px, py]) => !el.contains(document.elementFromPoint(px, py))) ? [`${name}: covered at an edge`] : [])];
    }),
  );
}

/** A member with something new on "My page", signed in here: one hidden post. */
async function toldMember(page: Page, { baseURL, after }: Parameters<Screen['open']>[1]) {
  const member = await e2eAccount({ displayName: 'e2e মোহাম্মদ আনোয়ারুল ইসলাম চৌধুরী' });
  after(() => cleanSignup({ accounts: [member.accountId], details: [member] }));
  after(() => cleanPosts({ accounts: [member.accountId] }));
  const { postId } = await seedPost({ accountId: member.accountId, state: 'hidden', createdAt: new Date(Date.now() - 86_400_000) });
  await seedNotice({ accountId: member.accountId, kind: 'hidden', postId });
  await page.context().addCookies([{ ...member.cookie, url: baseURL }]);
  return member;
}

const SCREENS: Screen[] = [
  // The example: a page that was there before, opened by a member made for it.
  {
    name: 'my account',
    async open(page, { baseURL, after }) {
      const member = await e2eAccount();
      after(() => cleanSignup({ accounts: [member.accountId], details: [member] }));
      await page.context().addCookies([{ ...member.cookie, url: baseURL }]);
      await page.goto('/me');
      return page.locator('main');
    },
  },

  // — card 2: posting: words, delete, limits —

  // — card 3: the strip and the page facts —

  // — card 4: reading posts —

  // — card 5: the post card and the pages —
  {
    name: 'a page without posts',
    async open(page, { lang }) {
      await page.goto(`/firm/${await firmOf(0, lang)}`);
      await expect(page.getByTestId('posts-none')).toBeVisible();
      return page.getByTestId('posts-section');
    },
  },
  {
    name: 'posts on a page',
    async open(page, at) {
      const section = await openPosts(page, at, 1);
      // The strip is measured with the rest: here with one short line, held to 44 px by nothing but itself.
      const strip = section.getByTestId('record-strip').last();
      await expect(strip).toContainText(SHORT_ADDRESS);
      expect(await strip.locator('div').evaluate((el) => el.getClientRects().length && Math.round(el.getBoundingClientRect().height)), 'one line of words').toBeLessThan(30);
      return section;
    },
  },
  {
    name: 'the menu of a post',
    async open(page, at) {
      const section = await openPosts(page, at, 2);
      await section.getByTestId('post-menu-button').first().click();
      await expect(section.getByTestId('post-delete')).toBeVisible();
      return section;
    },
  },
  {
    name: 'the ways to share a post',
    async open(page, at) {
      await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }));
      const section = await openPosts(page, at, 3);
      await section.getByTestId('post-menu-button').first().click();
      await section.getByTestId('post-share').click();
      await expect(section.locator('[data-share=copy]')).toBeVisible();
      return section;
    },
  },
  {
    name: 'the question before a post is deleted',
    fails: true,
    async open(page, at) {
      const section = await openPosts(page, at, 4);
      await section.getByTestId('post-menu-button').last().click();
      await section.getByTestId('post-delete').click();
      // Signed out meanwhile: the longest line, with a link in it.
      await page.route('**/api/posts/*', (route) => route.fulfill({ status: 401, json: { error: 'signed_out' } }));
      await section.getByTestId('post-delete-yes').click();
      await expect(section.getByTestId('post-delete-problem').getByRole('link')).toBeVisible();
      return section;
    },
  },
  {
    name: 'older posts that did not come',
    fails: true,
    async open(page, at) {
      const section = await openPosts(page, at, 5, 21);
      await page.route('**/api/posts/page?**', (route) => route.abort('connectionreset'));
      const older = section.getByTestId('posts-older');
      await older.getByRole('button').click();
      await expect(older.getByRole('alert')).not.toBeEmpty();
      return section;
    },
  },

  // card 5b, a post at its own address
  {
    name: 'a post at its own address',
    async open(page, at) {
      const main = await openAddress(page, at);
      await expect(main.getByTestId('post-strip-line')).toBeVisible();
      return main;
    },
  },
  {
    name: 'a hidden post at its address, as its author',
    async open(page, at) {
      const main = await openAddress(page, at, { state: 'hidden', photos: [] });
      await main.getByTestId('post-menu-button').click();
      await expect(main.getByTestId('post-delete')).toBeVisible();
      return main;
    },
  },
  {
    name: 'a removed post at its address',
    async open(page, at) {
      const main = await openAddress(page, at, { state: 'removed' });
      await expect(main.getByTestId('post-closed')).toBeVisible();
      return main;
    },
  },
  {
    name: 'a post deleted at its address',
    async open(page, at) {
      const main = await openAddress(page, at);
      await main.getByTestId('post-menu-button').click();
      await main.getByTestId('post-delete').click();
      await main.getByTestId('post-delete-yes').click();
      await expect(main.getByTestId('post-gone').getByRole('link')).toBeVisible();
      return main;
    },
  },

  // — card 6: join before acting —
  {
    name: 'the ways in on a work’s page',
    async open(page) {
      await page.goto(await workPath());
      const entry = page.getByTestId('contribute-entry');
      await entry.scrollIntoViewIfNeeded();
      return entry;
    },
  },
  {
    name: 'the Join sheet with its reason',
    async open(page) {
      await page.goto(await workPath());
      await page.getByTestId('contribute-entry').getByTestId('post-button').click();
      await expect(page.getByTestId('join-lead')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('join-way-email')).toBeVisible({ timeout: 30_000 });
      return page.getByTestId('join-sheet');
    },
  },

  // — card 7: the post sheet —
  {
    name: 'the post sheet',
    open: (page, at) => openPostSheet(page, at, 6),
  },
  {
    name: 'the post sheet with too many letters',
    async open(page, at) {
      const sheet = await openPostSheet(page, at, 7);
      await sheet.getByTestId('post-words').fill('দীর্ঘশব্দ'.repeat(200));
      await expect(sheet.getByTestId('post-over')).not.toBeEmpty();
      return sheet;
    },
  },
  {
    name: 'the post sheet of a member who was signed out',
    fails: true,
    async open(page, at) {
      const sheet = await openPostSheet(page, at, 8);
      await sheet.getByTestId('post-words').fill('কাজ তিন মাস ধরে বন্ধ।');
      await page.context().clearCookies({ name: 'dm_session' });
      await sheet.getByTestId('post-send').click();
      await expect(sheet.getByTestId('post-problem')).not.toBeEmpty();
      return sheet;
    },
  },
  {
    name: 'a post that was sent',
    async open(page, at) {
      const sheet = await openPostSheet(page, at, 9);
      await sheet.getByTestId('post-words').fill('কাজ তিন মাস ধরে বন্ধ।');
      await sheet.getByTestId('post-send').click();
      await expect(sheet.getByTestId('post-see')).toBeVisible({ timeout: 30_000 });
      return sheet;
    },
  },

  // — card 8: photos on the server —

  // — card 9: the post camera and the member’s own blur —
  {
    name: 'which photo to blur',
    async open(page, at) {
      const main = await openAddress(page, at);
      await main.getByTestId('post-menu-button').click();
      await main.getByTestId('post-blur').click();
      await expect(main.getByTestId('post-blur-photo')).toHaveCount(2);
      return main;
    },
  },
  {
    name: 'blurring parts of a photo',
    async open(page, at) {
      return openBlur(page, at);
    },
  },
  {
    name: 'a blur that did not go through',
    fails: true,
    async open(page, at) {
      const sheet = await openBlur(page, at);
      // Signed out meanwhile: a long line, with a link under it.
      await page.route('**/blur', (route) => route.fulfill({ status: 401, json: { type: 'signed_out' } }));
      await sheet.getByTestId('blur-yes').click();
      await expect(sheet.getByTestId('blur-problem').getByRole('link')).toBeVisible();
      return sheet;
    },
  },

  {
    name: 'the camera’s card, which says why there is no camera',
    async open(page, { baseURL, after }) {
      const member = await e2eAccount();
      after(() => cleanSignup({ accounts: [member.accountId], details: [member] }));
      const phone = await madeUpPhone(page);
      await page.context().addCookies([{ ...member.cookie, url: baseURL }]);
      await page.goto(await workPath());
      await page.getByTestId('contribute-entry').getByTestId('post-button').click();
      await page.getByTestId('photo-add').click({ timeout: 30_000 });
      await page.getByTestId('cam-open').click({ timeout: 30_000 });
      await phone.refuse(1);
      await expect(page.getByTestId('cam-trouble')).not.toBeEmpty();
      return page.getByTestId('post-sheet');
    },
  },
  {
    name: 'the camera, whose shutter waits',
    async open(page, at) {
      const { phone, camera } = await openCamera(page, at, 1);
      await phone.give({ lat: 24, lng: 90, accuracy: 12_345 }); // the longest line
      await expect(camera.getByTestId('cam-shutter')).toHaveAttribute('aria-disabled', 'true');
      return camera;
    },
  },
  {
    name: 'photos in the post sheet, one of them not taken by the server',
    fails: true,
    async open(page, at) {
      const { sheet, camera } = await openCamera(page, at, 3);
      await camera.getByTestId('cam-done').click();
      await sheet.getByTestId('photo-during').first().click();
      await page.route('**/api/posts/photo', (route) => route.fulfill({ status: 201, json: { photoId: 'AAAAAAAAAAAAAAAAAAAAAA' } }));
      await page.route('**/api/posts', (route) => route.fulfill({ status: 422, json: { type: 'old', photoId: 'AAAAAAAAAAAAAAAAAAAAAA' } }));
      await sheet.getByTestId('post-send').click();
      await expect(sheet.getByTestId('post-problem')).not.toBeEmpty();
      return sheet;
    },
  },

  // — card 10: the camera-first flow —
  {
    name: 'the camera view before the camera is on',
    async open(page, at) {
      await openPhone(page, at, '/?pane=camera');
      await expect(page.getByTestId('camera-start-rules')).toBeVisible({ timeout: 30_000 });
      return page.getByTestId('camera-start');
    },
  },
  {
    name: 'the camera view, its shutter waiting, with a post to finish',
    async open(page, at) {
      const { phone, sheet } = await openWhich(page, at);
      await sheet.getByTestId('post-close').click();
      await expect(page.getByTestId('shot-finish')).toBeVisible();
      await phone.refuse(1); // Its line is the longest, with a button.
      await expect(page.getByTestId('shot-again')).toBeVisible();
      return page.locator('[data-camera-bottom]');
    },
  },
  {
    name: 'which work a photo is of',
    async open(page, at) {
      const { sheet } = await openWhich(page, at);
      await expect(sheet.getByTestId('which-near-work')).toHaveCount(5);
      await sheet.getByTestId('which-more').click();
      return sheet;
    },
  },
  {
    name: 'which work a photo is of, by a rough position, and nothing found',
    async open(page, at) {
      const { sheet } = await openWhich(page, at, { accuracy: 4_321 });
      await sheet.getByTestId('post-search').fill('zzqqxxyy'.repeat(6));
      await expect(sheet.getByTestId('post-none')).not.toBeEmpty({ timeout: 30_000 });
      return sheet;
    },
  },
  {
    name: 'the post sheet that asks whether this is the site',
    async open(page, at) {
      const { sheet } = await openWhich(page, at);
      await sheet.getByTestId('which-near-work').first().click();
      await sheet.getByTestId('site-yes').click();
      return sheet;
    },
  },
  {
    name: '“Add a photo” for a visitor',
    async open(page) {
      await page.goto('/capture');
      await expect(page.getByTestId('photo-post-take')).toBeVisible();
      return page.getByTestId('photo-post');
    },
  },
  {
    name: 'the post sheet with “Pin it here”',
    async open(page, at) {
      const [work] = await e2eDb()<{ id: string }[]>`
        select w.anchor_record_id as id from pub.work w
         where w.anchor_record_id like 'C-%' and w.site_kind = 'site' and w.stage = 'under_way' and not exists (select 1 from pub.work_place p where p.work_id = w.work_id and p.precision <= 2)
         order by w.work_id limit 1`;
      const phone = await openPhone(page, at, `/capture?work=${work!.id}`);
      await page.getByTestId('cam-open').click({ timeout: 30_000 });
      await phone.give({ lat: 24, lng: 90 });
      await page.getByTestId('cam-shutter').click();
      await page.getByTestId('cam-done').click();
      await page.getByTestId('pin-here-switch').check({ timeout: 30_000 });
      return page.getByTestId('post-sheet');
    },
  },

  // — card 11: the old forms close —
  {
    name: 'an address of the old photo form',
    async open(page) {
      const [work] = await e2eDb()<{ id: string }[]>`
        select w.anchor_record_id as id from pub.work w join pub.work_place p using (work_id)
         where w.anchor_record_id like 'C-%' and w.stage = 'under_way' and p.precision = 1 and st_geometrytype(p.geom) = 'ST_Point' order by w.work_id limit 1`;
      await page.goto(`/contribute/${work!.id}?add=photos`);
      await expect(page.getByRole('tab')).toHaveCount(2);
      return page.locator('main');
    },
  },
  {
    name: 'the contribute page with “Place” alone',
    async open(page) {
      const [work] = await e2eDb()<{ id: string }[]>`
        select w.anchor_record_id as id from pub.work w
         where w.anchor_record_id like 'C-%' and w.site_kind = 'site' and w.stage = 'under_way' and not exists (select 1 from pub.work_place p where p.work_id = w.work_id and p.precision <= 2)
         order by w.work_id limit 1`;
      await page.goto(`/contribute/${work!.id}?add=pin`);
      await expect(page.getByTestId('pin-map')).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
      return page.getByTestId('panel-pin');
    },
  },
  {
    name: 'an open report from before, with an answer',
    async open(page, { after }) {
      const picture = await sharp(await makeJpeg(480, 360)).webp().toBuffer();
      const report = await seedBefore({ kind: 'open', status: 'approved', placeId: 'UN-3369', picture });
      after(() => cleanUp({ identities: [report.identityId] }));
      const answer = await seedBefore({ kind: 'answer', status: 'approved', openReportId: report.id, recordId: 'C-410849' });
      after(() => cleanUp({ identities: [answer.identityId] }));
      await page.goto(`/open-report/${report.id}`);
      await expect(page.getByTestId('report-answer')).toHaveCount(1);
      return page.getByTestId('open-report-page');
    },
  },

  // — card 12: posts in the feed, the server —

  // — card 13: posts in the feed, the screen —
  {
    name: 'a post in the feed',
    async open(page, at) {
      const post = (await openFeed(page, at, 0, 2)).locator('li[data-key^="post:"]').first();
      await expect(post.getByTestId('now-mark')).toBeVisible();
      return post;
    },
  },
  {
    name: 'the chips of the feed',
    async open(page, at) {
      await openFeed(page, at, 1, 1);
      await page.getByTestId('now-posts-chip').click();
      return page.getByTestId('reach-row').locator('..');
    },
  },
  {
    name: 'the feed, people’s posts alone, none here',
    async open(page, at) {
      await openFeed(page, at, 2, 0);
      await page.getByTestId('now-posts-chip').click();
      await expect(page.getByTestId('now-wider')).toBeVisible();
      return page.getByTestId('now-posts-none').locator('..');
    },
  },
  {
    name: 'the head of the feed',
    async open(page, at) {
      await openFeed(page, at, 3, 0);
      return page.getByTestId('feed-tabs').locator('..');
    },
  },
  {
    name: 'the question which page a post is for',
    open: (page, at) => openQuestion(page, at, 4),
  },
  {
    name: 'that question with what was found',
    async open(page, at) {
      const sheet = await openQuestion(page, at, 5);
      await sheet.getByTestId('post-search').fill('Dhaka');
      for (const kind of ['place', 'work', 'firm', 'office']) await expect(sheet.locator(`[data-page^="${kind}:"]`).first()).toBeAttached({ timeout: 30_000 });
      return sheet;
    },
  },
  {
    name: 'the post sheet for the page that was chosen',
    async open(page, at) {
      const sheet = await openQuestion(page, at, 6);
      await sheet.getByTestId('post-near').first().click();
      await expect(sheet.getByTestId('post-name-line')).toBeVisible({ timeout: 30_000 });
      return sheet;
    },
  },
  {
    name: 'the line that says where a post is',
    async open(page, at) {
      const sheet = await openQuestion(page, at, 7);
      await sheet.getByTestId('post-search').fill('Dhaka');
      await sheet.locator('[data-page^="office:"]').first().click({ timeout: 30_000 });
      await sheet.getByTestId('post-words').fill('কাজ শুরু হয়নি।');
      await sheet.getByTestId('post-send').click({ timeout: 30_000 });
      await sheet.getByTestId('post-done').click({ timeout: 30_000 });
      return page.getByTestId('now-posted-where');
    },
  },

  // — card 14: comments and likes —
  {
    name: 'the comments of a post, one to be deleted, one written too long',
    async open(page, at) {
      const main = await openAddress(page, at, { photos: [] }, async (postId, accountId) => {
        const long = `রাস্তার কাজ বন্ধ।\nhttps://example.com/${'long-'.repeat(12)}\n${'দীর্ঘশব্দ'.repeat(9)}`;
        for (let i = 0; i < 51; i++) await seedComment({ postId, accountId, body: i === 0 ? long : `মন্তব্য ${i}`, createdAt: new Date(Date.now() - (60 - i) * 60_000) });
      });
      await expect(main.getByTestId('comments-more-button')).toBeVisible();
      await main.getByTestId('comment-button').click();
      await main.getByTestId('comment-words').fill('ক্ষি'.repeat(301));
      await expect(main.getByTestId('comment-who')).toContainText('e2e', { timeout: 30_000 });
      await expect(main.getByTestId('comment-problem')).not.toBeEmpty();
      await main.getByTestId('comment-delete').first().click();
      await expect(main.getByTestId('comment-delete-yes')).toBeVisible();
      return main;
    },
  },
  {
    name: 'a comment that did not go through',
    fails: true,
    async open(page, at) {
      const main = await openAddress(page, at, { photos: [] });
      await page.route('**/api/posts/*/comments', (route) => route.fulfill({ status: 429, headers: { 'retry-after': '30000' }, json: { type: 'comments_per_day' } }));
      await main.getByTestId('comment-button').click();
      await main.getByTestId('comment-words').fill('রাস্তার কাজ বন্ধ।');
      await main.getByTestId('comment-send').click();
      await expect(main.getByTestId('comment-problem')).not.toBeEmpty();
      return main;
    },
  },
  {
    name: 'a like that was refused',
    fails: true,
    async open(page, at) {
      const section = await openPosts(page, at, 6);
      await page.route('**/api/posts/*/like', (route) => route.fulfill({ status: 403, json: { type: 'blocked' } }));
      // The page answers before the code of its hearts is there, on a fast page: a tap in that moment is lost.
      await expect(async () => {
        await section.getByTestId('post-like').first().click();
        await expect(section.getByTestId('post-like-problem').first()).not.toBeEmpty({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      return section;
    },
  },

  // — card 15: My page and the way to it —
  {
    name: 'my posts and comments in every state, some with something new',
    async open(page, at) {
      const { accountId } = await toldMember(page, at);
      const photo = { placeId: 'U-166', rough: true, picture: await sharp(await makeJpeg(480, 360)).webp().toBuffer() };
      const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
      const open = await seedPost({ accountId, page: { kind: 'place', id: 'U-166' }, body: 'রাস্তার কাজ তিন মাস ধরে বন্ধ।', photos: [photo], createdAt: ago(9) });
      await seedPost({ accountId, state: 'waiting', body: 'দীর্ঘশব্দ'.repeat(9), createdAt: ago(8) });
      const removed = await seedPost({ accountId, page: { kind: 'place', id: 'U-166' }, state: 'removed', removedRule: 'crime', createdAt: ago(7) });
      await seedNotice({ accountId, kind: 'removed', postId: removed.postId, rule: 'crime', note: `${'কোনো সূত্র ছিল না। '.repeat(5)}${'long-'.repeat(14)}`, seenAt: ago(1) });
      await seedNotice({ accountId, kind: 'report_decided', postId: open.postId.split('').reverse().join(''), rule: 'hate' });
      for (const state of ['public', 'hidden', 'removed'] as const) await seedComment({ postId: open.postId, accountId, state, removedRule: 'pretend', body: `https://example.com/${'long-'.repeat(12)}`, createdAt: ago(6) });
      await page.goto('/me');
      const mine = page.getByTestId('my-posts');
      await expect(mine.getByTestId('own-item')).toHaveCount(7);
      await mine.locator('[data-item]').last().getByTestId('post-menu-button').click();
      await expect(mine.getByTestId('post-delete')).toBeVisible();
      return mine;
    },
  },
  {
    name: 'my page with nothing on it yet',
    async open(page, { baseURL, after }) {
      const member = await e2eAccount();
      after(() => cleanSignup({ accounts: [member.accountId], details: [member] }));
      await page.context().addCookies([{ ...member.cookie, url: baseURL }]);
      await page.goto('/me');
      return page.getByTestId('my-posts');
    },
  },
  {
    name: 'the way to my page in the bar of a page',
    async open(page, at) {
      await toldMember(page, at);
      await page.goto('/about');
      return page.getByTestId('my-page-link');
    },
  },
  {
    name: 'the way to my page in the sheet of a place',
    async open(page, at) {
      await toldMember(page, at);
      await page.goto('/?place=U-166');
      await expect(page.getByTestId('place-actions').locator('a, button'), 'Follow and Share come with the page’s code').toHaveCount(3);
      // The link reaches beyond the line it stands in.
      expect(await crowded(page.getByTestId('sheet').locator('[data-testid="place-close"], [data-testid="my-page-link"], [data-testid="place-actions"] :is(a, button)'))).toEqual([]);
      return page.getByTestId('my-page-link').locator('xpath=../..');
    },
  },
  {
    name: 'the way to my page in the sheet of a work',
    async open(page, at) {
      await toldMember(page, at);
      const [work] = await e2eDb()<{ id: string }[]>`select anchor_record_id as id from pub.work where upazila_id = 'U-166' and anchor_record_id like 'C-%' order by work_id limit 1`;
      await page.goto(`/?work=${work!.id}`);
      return page.getByTestId('work-open').locator('..');
    },
  },
  {
    name: 'the way to my page in the sheet of the country',
    async open(page, at) {
      await toldMember(page, at);
      await page.goto('/');
      await page.getByTestId('sheet-handle').focus();
      await page.keyboard.press('ArrowUp');
      const link = page.getByTestId('my-page-link');
      await expect(link).toBeVisible();
      return link.locator('xpath=ancestor::nav');
    },
  },
  {
    name: 'the way to my page in the feed',
    fails: true, // The country's feed holds the posts of every test that runs beside this one, and a seeded photo may have no file.
    async open(page, at) {
      await toldMember(page, at);
      await page.goto('/?pane=stories');
      const head = page.getByTestId('feed-pane').getByTestId('feed-tabs').locator('..');
      await expect(head.locator('a, button'), 'two tabs, “Post”, and this link').toHaveCount(4);
      expect(await crowded(head.locator('a, button'))).toEqual([]);
      expect(await head.evaluate((el) => Math.round(el.getBoundingClientRect().height)), 'one line of words each').toBeLessThanOrEqual(50);
      return head;
    },
  },

  // — card 16: latest posts on the map’s sheets —
  {
    name: 'the latest posts in a work’s sheet on the map',
    open: (page, at) => openSheet(page, at, 'work'),
  },
  {
    name: 'the latest posts in a place’s sheet on the map',
    open: (page, at) => openSheet(page, at, 'place'),
  },

  // — card 17: part 2 data, reports —

  // — card 18: reporting on screen, hidden lines —

  // — card 19: removal requests on the server —

  // — card 20: the removal form and the private link —

  // — card 21: blur requests —

  // — card 22: each moderator signs in as themselves —

  // — card 23: one queue on a phone —

  // — card 24: the item and the spot —

  // — card 25: the moderator’s acts on the server —

  // — card 26: the acts on screen —

  // — card 27: told and heard once —

  // — card 28: alerts at once —

  // — card 29: the hold —

  // — card 30: the rules for posts —

  // — card 31: Terms and Privacy —

  // — card 32: leaving, the member’s choice —

  // — card 33: docs —
];

/**
 * What a finger presses. A link in running text is left out (WCAG 2.5.8 leaves it out too); one that
 * is laid out as a box of its own is pressed like a button and is measured like one.
 */
const CONTROLS =
  'button, a[href], input:not([type=hidden]), textarea, select, summary, [role=button], [role=radio], [role=checkbox], [role=switch], [role=tab], [role=menuitem], [role=slider]';

/** What breaks C69 in this part of the page, in words; nothing when it is as it should be. */
async function faults(page: Page, part: Locator): Promise<string[]> {
  return part.evaluate(
    async (root, { controls, width }) => {
      // At rest: half-way through a sheet's rise a 44 px button reads 43.99997. Endless animations
      // (a loading shimmer) are not waited for.
      await document.fonts.ready;
      const moving = document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
      await Promise.all(moving.map((a) => a.finished.catch(() => {})));

      const found: string[] = [];
      const called = (el: Element) => `${el.tagName.toLowerCase()} "${el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40) ?? ''}"`;
      const all = [root, ...root.querySelectorAll('*')];

      // The page, against the phone's width: window.innerWidth grows with what is too wide. And what
      // scrolls by itself inside it.
      if (document.documentElement.scrollWidth > width) found.push(`the page is ${document.documentElement.scrollWidth} px wide`);
      for (const el of all) {
        if (['auto', 'scroll'].includes(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth) found.push(`${called(el)} scrolls sideways`);
      }

      const size = (el: Element) => {
        const { width: w, height: h } = el.getBoundingClientRect();
        return { w: Math.round(w * 10) / 10, h: Math.round(h * 10) / 10 };
      };
      for (const el of all.filter((e) => e.matches(controls) && e.checkVisibility({ visibilityProperty: true }))) {
        if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue;
        // A tick box, a radio and a file field are pressed through their label too.
        const labels = el.matches('input[type=checkbox], input[type=radio], input[type=file]') ? [...((el as HTMLInputElement).labels ?? [])] : [];
        const sizes = [el, ...labels].map(size);
        if (sizes.every(({ w, h }) => w <= 1 && h <= 1)) continue; // for a screen reader only
        if (!sizes.some(({ w, h }) => w >= 44 && h >= 44)) found.push(`${called(el)} is ${sizes.map(({ w, h }) => `${w}×${h}`).join(', label ')} px`);
      }
      return found;
    },
    { controls: CONTROLS, width: page.viewportSize()!.width },
  );
}

test.describe('network step 3: every screen at 360 px', () => {
  // Else it now and then takes the page's requests over before page.route sees them ("a like that was refused").
  test.use({ serviceWorkers: 'block' });
  test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');

  for (const screen of SCREENS) {
    for (const lang of LANGS) {
      test(`${screen.name} (${lang})`, async ({ page, context, baseURL, allowProblems }) => {
        allowProblems.value = screen.fails ?? false;
        const cleaning: (() => Promise<unknown>)[] = [];
        try {
          await context.addCookies([{ name: LANG_COOKIE, value: lang, url: baseURL! }]);
          const part = await screen.open(page, { lang, baseURL: baseURL!, after: (clean) => cleaning.unshift(clean) });
          await expect(part).toBeVisible();
          await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${lang}`));
          const found = await faults(page, part);
          if (process.env.E2E_SHOTS_DIR) await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/net3-${screen.name.replace(/[^\p{L}\p{N}]+/gu, '-')}-${lang}.png` });
          expect(found).toEqual([]);
        } finally {
          for (const clean of cleaning) await clean();
        }
      });
    }
  }

  test('the measuring itself: finds what is wrong and leaves the rest alone', async ({ page }) => {
    const box = (style: string) => `style="box-sizing:border-box;padding:0;border:0;${style}"`;
    const wrap = (inside: string) => `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0"><main>${inside}</main></body>`;
    const good = `
      <p>Words with <a href="#a">a link</a> in them.</p>
      <button ${box('width:44px;height:44px')}>44</button>
      <button hidden ${box('width:10px;height:10px')}>hidden</button>
      <label ${box('display:block;width:200px;height:44px')}><input type="checkbox"> a tick box in its label</label>
      <input type="file" style="position:absolute;width:1px;height:1px;clip-path:inset(50%)">`;
    await page.setContent(wrap(good));
    expect(await faults(page, page.locator('main'))).toEqual([]);

    await page.setContent(
      wrap(`${good}
      <button ${box('width:200px;height:40px')}>low</button>
      <a href="#b" ${box('display:block;width:40px;height:44px')}>narrow</a>
      <label for="t">A field’s label is not the field</label><input id="t" data-testid="field" ${box('display:block;width:200px;height:30px')}>
      <input type="radio" data-testid="bare" ${box('margin:0;width:20px;height:20px')}>
      <div data-testid="list" style="overflow-y:auto;width:300px"><div style="width:320px">wide</div></div>
      <div style="width:400px">too wide</div>`),
    );
    expect(await faults(page, page.locator('main'))).toEqual([
      expect.stringMatching(/^the page is 40[01] px wide$/), // 400, rounded where the phone zooms out to show it
      'div "list" scrolls sideways',
      'button "low" is 200×40 px',
      'a "narrow" is 40×44 px',
      'input "field" is 200×30 px',
      'input "bare" is 20×20 px',
    ]);
  });
});
