import type { Page } from '@playwright/test';
import sharp from 'sharp';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { cleanUp, closeE2eDb, e2eDb, identityOf, seedBefore, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { capture as captureBn } from '../src/lib/i18n/messages/bn/capture';
import { contrib as contribBn } from '../src/lib/i18n/messages/bn/contrib';
import { capture as captureEn } from '../src/lib/i18n/messages/en/capture';
import { contrib as contribEn } from '../src/lib/i18n/messages/en/contrib';
import { cleanPosts, refuseLive, seedPost } from '../src/lib/posts/testing';
import { expect, mapReady, test } from './fixtures';
import { madeUpPhone, type MadeUpPhone } from './made-up-phone';

// Network step 3, card 11: a photo is taken with the live camera, and no screen offers a file or the gallery
// (docs/specs/network-3-posts, C9). Every screen with a camera or a photo step is opened here, and looked
// through for a file field, a hidden one too, and for "From the gallery". Run with E2E_NET3=1.

test.use({ serviceWorkers: 'block' });
test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');
test.beforeEach(() => test.slow()); // the dev server builds each page as it is first asked for

/** The two buttons of today: their words are not to be read anywhere, in either language. */
const GALLERY = [captureBn['photo.pick'], contribBn['photos.pick'], captureEn['photo.pick'], contribEn['photos.pick']].map(String);
const UNION = 'UN-3369';
const FEED = '/?pane=stories';

let sited: string[];
let unplaced: string[];
const members: E2eAccount[] = [];
const identities: (string | null)[] = [];
/** Whatever asked the phone for a file, shown or not. */
let choosers: string[] = [];

test.beforeAll(async () => {
  const db = e2eDb();
  await refuseLive(db);
  sited = (await db<{ id: string }[]>`
    select w.anchor_record_id as id from pub.work w join pub.work_place p using (work_id)
     where w.anchor_record_id like 'C-%' and w.stage = 'under_way' and p.precision = 1 and st_geometrytype(p.geom) = 'ST_Point' order by random() limit 20`).map((w) => w.id);
  unplaced = (await db<{ id: string }[]>`
    select w.anchor_record_id as id from pub.work w
     where w.anchor_record_id like 'C-%' and w.site_kind = 'site' and w.stage = 'under_way' and w.upazila_id is not null and not exists (select 1 from pub.work_place p where p.work_id = w.work_id and p.precision <= 2)
     order by random() limit 20`).map((w) => w.id);
});
test.beforeEach(async ({ page, context }) => {
  await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
  choosers = [];
  page.on('filechooser', () => void choosers.push(page.url()));
});
test.afterEach(async ({ context }) => {
  identities.push(await identityOf(context).catch(() => null));
  const gone = members.splice(0);
  const accounts = gone.map((m) => m.accountId);
  if (gone.length > 0) await cleanPosts({ accounts });
  await cleanUp({ identities: identities.splice(0), accounts });
  if (gone.length > 0) await cleanSignup({ accounts, details: gone });
  expect(choosers, 'no file was asked for').toEqual([]);
});
test.afterAll(() => closeE2eDb());

const read = (page: Page, lang: Lang) => page.context().addCookies([{ name: LANG_COOKIE, value: lang, url: test.info().project.use.baseURL! }]);
async function signIn(page: Page): Promise<E2eAccount> {
  const who = await e2eAccount();
  members.push(who);
  await page.context().addCookies([{ ...who.cookie, url: test.info().project.use.baseURL! }]);
  return who;
}

/** The screen as it stands, with what lies hidden in it: all but the page's own data, which carries whole catalogues. */
async function noFile(page: Page, where: string): Promise<void> {
  await expect(page.locator('input[type="file"]'), `${where}: a file field`).toHaveCount(0);
  const words = await page.evaluate(() => {
    const all: string[] = [];
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) if (!texts.currentNode.parentElement?.closest('script, style, template, noscript')) all.push(texts.currentNode.textContent ?? '');
    for (const el of document.body.querySelectorAll('[aria-label], [title], [alt]')) for (const name of ['aria-label', 'title', 'alt']) all.push(el.getAttribute(name) ?? '');
    return all;
  });
  expect(words.length, where).toBeGreaterThan(10);
  expect(words.filter((one) => GALLERY.some((label) => one.includes(label))), where).toEqual([]);
}

/** One photo by the post camera, which stands in a sheet or on a page: before it, while it is on, and after. */
async function photo(page: Page, phone: MadeUpPhone, where: string): Promise<void> {
  await expect(page.getByTestId('cam-card').last()).toBeVisible({ timeout: 45_000 });
  await noFile(page, `${where}, before the camera`);
  await page.getByTestId('cam-open').last().click();
  await phone.give({ lat: 24.12, lng: 90.57 });
  await expect(page.getByTestId('cam-shutter')).not.toHaveAttribute('aria-disabled');
  await noFile(page, `${where}, the camera on`);
  await page.getByTestId('cam-shutter').click();
  await page.getByTestId('cam-done').click();
  await expect(page.getByTestId('post-sheet')).toBeVisible({ timeout: 30_000 });
  await noFile(page, `${where}, with the photo`);
}

for (const lang of LANGS) {
  test(`the camera view, for a visitor and for a member, up to the post and the blur (${lang})`, async ({ page }) => {
    await read(page, lang);
    const phone = await madeUpPhone(page);
    for (const member of [false, true]) {
      if (member) await signIn(page);
      const who = member ? 'a member' : 'a visitor';
      await page.goto('/?pane=camera');
      await mapReady(page);
      await expect(page.getByTestId('camera-start')).toBeVisible({ timeout: 30_000 });
      await noFile(page, `the camera’s first card, ${who}`);
      await page.getByTestId('camera-start-button').click();
      await expect(page.getByTestId('camera-shutter')).toBeVisible({ timeout: 30_000 });
      await noFile(page, `the camera view, ${who}`);
      if (!member) {
        await page.getByTestId('camera-shutter').click();
        await expect(page.getByTestId('join-lead')).toBeVisible({ timeout: 30_000 });
        await noFile(page, 'its shutter, the Join sheet');
      }
    }
    await expect.poll(async () => (await phone.now()).watching).toBeGreaterThan(0);
    await phone.give({ lat: 24.12, lng: 90.57 });
    await expect(page.getByTestId('camera-shutter')).not.toHaveAttribute('aria-disabled');
    await page.getByTestId('camera-shutter').click();
    await expect(page.getByTestId('which-none')).toBeVisible({ timeout: 30_000 });
    await noFile(page, 'which work is it');
    await page.getByTestId('which-none').click();
    await expect(page.getByTestId('photo-row')).toHaveCount(1, { timeout: 30_000 });
    await noFile(page, 'the post sheet after the camera view');
    await page.getByTestId('photo-blur').click();
    await expect(page.getByTestId('blur-photo')).toBeVisible({ timeout: 30_000 });
    await noFile(page, 'the blur');
  });

  test(`/capture, with a work and without, for a visitor and for a member (${lang})`, async ({ page }) => {
    await read(page, lang);
    const phone = await madeUpPhone(page);
    const work = unplaced.pop()!;
    for (const path of ['/capture', `/capture?work=${work}`]) {
      await page.goto(path);
      await expect(page.getByTestId('photo-post-take')).toBeVisible();
      await noFile(page, `${path}, a visitor`);
    }
    await signIn(page);
    for (const path of ['/capture', `/capture?work=${work}`]) {
      await page.goto(path);
      await photo(page, phone, path);
    }
  });

  for (const kind of ['work', 'place', 'office', 'firm'] as const) {
    test(`the page of ${kind === 'office' ? 'an' : 'a'} ${kind}, its post sheet and the camera in it (${lang})`, async ({ page }) => {
      await read(page, lang);
      const phone = await madeUpPhone(page);
      await signIn(page);
      const idOf = async (table: 'office' | 'firm') => (await e2eDb().unsafe<{ id: string }[]>(`select ${table}_id::text as id from pub.${table} order by random() limit 1`))[0]!.id;
      const path = kind === 'work' ? `/w/${sited.pop()!}` : kind === 'place' ? '/place/U-166' : `/${kind}/${await idOf(kind)}`;
      await page.goto(path);
      await noFile(page, path);
      await page.getByTestId('post-button').first().click();
      await expect(page.getByTestId('post-words')).toBeVisible({ timeout: 45_000 });
      await noFile(page, `${path}, its post sheet`);
      await page.getByTestId('photo-add').click();
      await photo(page, phone, `${path}, its post sheet`);
    });
  }

  test(`a post’s own page, and “Post” in the feed (${lang})`, async ({ page }) => {
    await read(page, lang);
    const who = await signIn(page);
    const { postId } = await seedPost({ accountId: who.accountId, page: { kind: 'work', id: sited.pop()! }, photos: [{ placeId: 'U-166', picture: await sharp(await makeJpeg(480, 360)).webp().toBuffer() }] });
    await page.goto(`/p/${postId}`);
    await expect(page.getByTestId('post-card')).toBeVisible();
    await noFile(page, 'a post');
    await page.goto(FEED);
    await page.getByTestId('feed-pane').getByTestId('post-button').click({ timeout: 45_000 });
    await expect(page.getByTestId('post-search')).toBeVisible({ timeout: 30_000 });
    await noFile(page, 'the feed: which page is it for');
  });

  test(`what stays open without an account: the contribute page at each address, an open report, corrections (${lang})`, async ({ page }) => {
    await read(page, lang);
    const work = sited.pop()!;
    const picture = await sharp(await makeJpeg(480, 360)).webp().toBuffer();
    const report = await seedBefore({ kind: 'open', status: 'approved', placeId: UNION, picture });
    identities.push(report.identityId);
    for (const add of ['', '?add=pin', '?add=confirm', '?add=photos', '?add=report']) {
      await page.goto(`/contribute/${work}${add}`);
      await expect(page.getByTestId('contrib-send')).toBeVisible();
      await noFile(page, `/contribute${add}`);
    }
    for (const path of [`/open-report/${report.id}`, `/corrections?record=${work}`, '/me', '/following', `/place/${UNION}`]) {
      await page.goto(path);
      await expect(page.locator('main').first()).toBeVisible();
      await noFile(page, path);
    }
  });

  test(`“Help find” (${lang})`, async ({ page }) => {
    await read(page, lang);
    const phone = await madeUpPhone(page);
    const [spot] = await e2eDb()<{ lng: number; lat: number }[]>`select st_x(p) as lng, st_y(p) as lat from (select st_pointonsurface(geom) as p from pub.place where place_id = ${UNION}) x`;
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(async () => (await phone.now()).watching).toBeGreaterThan(0);
    await phone.give(spot!);
    await page.getByTestId('live-find').click({ timeout: 30_000 });
    await expect(page.getByTestId('findit-item').first()).toBeVisible({ timeout: 30_000 });
    await noFile(page, 'Help find');
  });
}
