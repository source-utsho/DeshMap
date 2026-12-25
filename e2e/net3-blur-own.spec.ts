import { readdirSync } from 'node:fs';
import type { Locator, Page, Request } from '@playwright/test';
import sharp from 'sharp';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb, testIp } from '../src/lib/contrib/testing/e2e';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { markBox, type BlurRect } from '../src/lib/posts/blur-cells';
import { cleanPosts, refuseLive, seedPost, type SeedPost } from '../src/lib/posts/testing';
import type { PageRef } from '../src/lib/posts/types';
import { expect, OWN_PAGE, setOffline, test } from './fixtures';

// Network step 3, card 9a: a member blurs parts of a photo in a post of their own
// (docs/specs/network-3-posts, C17): marked with a finger or with keys, seen before it is done, and the
// clear picture destroyed. The pixels and where a mark goes are checked without a browser in
// src/components/posts/blur-canvas.test.ts. Before a photo is sent: e2e/net3-photo.spec.ts.
// Run with E2E_NET3=1 (playwright.config.ts).

test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');

const WORDS = {
  bn: {
    share: 'শেয়ার করুন', blur: 'ছবির অংশ ঝাপসা করুন', delete: 'মুছে ফেলুন', which: 'কোন ছবির?', photo: ['ছবি ১/২', 'ছবি ২/২'], forGood: 'এরপর পরিষ্কার ছবিটি একেবারে মুছে যাবে, আর ফেরানো যাবে না।',
    yes: 'এই অংশগুলো ঝাপসা করুন', retry: 'আবার চেষ্টা করুন', one: '১টি অংশ ঝাপসা হবে।', two: '২টি অংশ ঝাপসা হবে।', mark: ['ঝাপসা অংশ ১, সরিয়ে দিন', 'ঝাপসা অংশ ২, সরিয়ে দিন'], done: 'ঝাপসা করা হয়েছে। পরিষ্কার ছবিটি আর নেই।',
    late: 'ছবিটি হয়তো ঝাপসা হয়নি। পোস্টের মেনু থেকে আবার চেষ্টা করুন।', missing: 'ছবিটি আনা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।', part: 'এটি খোলা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চাপুন।',
    signedOut: 'আপনি বেরিয়ে গেছেন। আবার ঢুকে এখানে ফিরে আসুন, দাগগুলো থাকবে।', blocked: 'এই ফোন বা অ্যাকাউন্ট থেকে ছবি বদলানো বন্ধ আছে। পোস্টটি মুছে ফেলতে পারবেন।', gone: 'ছবিটি আর নেই, অথবা এখানে এখন অন্য একজন সদস্য ঢুকে আছেন।',
    offline: 'ইন্টারনেট সংযোগ নেই। দাগগুলো এখানেই আছে, সংযোগ পেলে আবার চেষ্টা করুন।', network: 'উত্তর আসার আগেই সংযোগ ভেঙে গেছে। দাগগুলো এখানেই আছে, আবার চেষ্টা করুন।', failed: 'কিছু একটা কাজ করেনি। দাগগুলো এখানেই আছে, আবার চেষ্টা করুন।', limit: 'অনেকবার চেষ্টা হয়েছে। ৫ মিনিট পরে আবার চেষ্টা করুন।',
  },
  en: {
    share: 'Share', blur: 'Blur part of a photo', delete: 'Delete', which: 'Which photo?', photo: ['Photo 1/2', 'Photo 2/2'], forGood: 'The clear picture is then destroyed. It cannot be brought back.',
    yes: 'Blur these parts', retry: 'Try again', one: '1 part will be blurred.', two: '2 parts will be blurred.', mark: ['Blurred part 1, remove', 'Blurred part 2, remove'], done: 'Blurred. The clear picture is gone.',
    late: 'The photo may not have been blurred. Try again from the post’s menu.', missing: 'The photo could not be loaded. Check the internet connection and try again.', part: 'This could not be opened. Check the internet connection and tap again.',
    signedOut: 'You are signed out. Sign in again and come back here: your marks stay.', blocked: 'Changing photos from this phone or account is blocked. You can still delete the post.', gone: 'The photo is no longer there, or another member is signed in here now.',
    offline: 'No internet connection. Your marks are still here. Try again when you are connected.', network: 'The connection broke before an answer came. Your marks are still here. Try again.', failed: 'Something did not work. Your marks are still here. Try again.', limit: 'Too many tries. Try again in 5 minutes.',
  },
} as const;

const RUN = `e2e blur ${testIp()} ${Date.now()}`;
const PICTURE = { width: 800, height: 600 };

/** Black and white bars of 8 px: two to a square of the blur, so that a blurred part is one grey and the rest is not. */
const bars = (() => {
  const raw = Buffer.alloc(PICTURE.width * PICTURE.height * 3, 0);
  for (let i = 0; i < raw.length; i++) if (Math.floor((Math.floor(i / 3) % PICTURE.width) / 8) % 2) raw[i] = 255;
  return sharp(raw, { raw: { ...PICTURE, channels: 3 } }).webp({ quality: 90 }).toBuffer();
})();

/** A work of Kapasia with a page of its own for each test and language, from the end of the list: other specs take the first ones. */
async function workPage(nth: number, lang: Lang): Promise<PageRef> {
  const [work] = await e2eDb()<{ id: string }[]>`
    select anchor_record_id as id from pub.work where upazila_id = 'U-166' and anchor_record_id like 'C-%' order by work_id desc offset ${nth * 2 + LANGS.indexOf(lang)} limit 1`;
  return { kind: 'work', id: work!.id };
}

const members: E2eAccount[] = [];
async function member(): Promise<E2eAccount> {
  const account = await e2eAccount({ displayName: 'e2e ঝাপসা' });
  members.push(account);
  return account;
}
async function seed(by: E2eAccount, page: PageRef, photos: number, post: Partial<SeedPost> = {}) {
  const picture = await bars;
  return seedPost({ body: `${RUN} কথা`, createdAt: new Date(Date.now() - 60_000), photos: Array.from({ length: photos }, () => ({ placeId: 'U-166', rough: true, picture })), ...post, accountId: by.accountId, page });
}

test.beforeAll(() => refuseLive(e2eDb()));
test.afterEach(async () => {
  const accounts = members.splice(0);
  if (accounts.length === 0) return;
  const ids = accounts.map((a) => a.accountId);
  await cleanPosts({ accounts: ids });
  await cleanSignup({ accounts: ids, details: accounts });
});

async function reads(page: Page, lang: Lang, as?: E2eAccount): Promise<void> {
  const url = new URL(test.info().project.use.baseURL!).origin;
  await page.context().addCookies([{ name: LANG_COOKIE, value: lang, url }, ...(as ? [{ ...as.cookie, url }] : [])]);
}
const card = (page: Page, words = RUN) => page.getByTestId('post-card').filter({ hasText: words });
const sheetOf = (page: Page) => page.getByTestId('blur-sheet');
const marksOf = (page: Page) => sheetOf(page).getByTestId('blur-mark');
const addresses = (page: Page) => card(page).getByRole('img').evaluateAll((all) => all.map((img) => img.getAttribute('src')!));

/** Opens the editor for the photo of a post with one. */
async function openEditor(page: Page): Promise<Locator> {
  await card(page).getByTestId('post-menu-button').click();
  await card(page).getByTestId('post-blur').click();
  await expect(sheetOf(page).locator('canvas')).toBeVisible();
  return sheetOf(page);
}

/** A finger on the photo, from one place to another, in fractions of it. */
async function drawPart(page: Page, { from, to }: Part): Promise<void> {
  const box = (await sheetOf(page).getByTestId('blur-photo').boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const at = (k: number) => [{ x: box.x + box.width * (from[0] + (to[0] - from[0]) * k), y: box.y + box.height * (from[1] + (to[1] - from[1]) * k), id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 8) });
  // A finger rests before it goes up. Without that Chrome takes the drag for a flick, and the tap that follows at once for the one that stops it.
  await page.waitForTimeout(120);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

/** A part of the bars: the difference between its darkest and its lightest pixel, on the editor's canvas. */
const shows = (page: Page, part: BlurRect) =>
  sheetOf(page)
    .locator('canvas')
    .evaluate((el: HTMLCanvasElement, { x, y, w, h }) => {
      const { data } = el.getContext('2d')!.getImageData(Math.round(x * el.width), Math.round(y * el.height), Math.round(w * el.width), Math.round(h * el.height));
      const grey = data.filter((_, i) => i % 4 === 0);
      return Math.max(...grey) - Math.min(...grey);
    }, part);
/** The same of a picture as DeshMap serves it. */
async function serves(page: Page, address: string, { x, y, w, h }: BlurRect): Promise<number> {
  const answer = await page.request.get(address, { headers: OWN_PAGE });
  expect(answer.status()).toBe(200);
  const image = sharp(await answer.body());
  const { width, height } = await image.metadata();
  // Not stats(): it reads the picture before it is cut.
  const grey = await image.extract({ left: Math.round(x * width), top: Math.round(y * height), width: Math.round(w * width), height: Math.round(h * height) }).greyscale().raw().toBuffer();
  return Math.max(...grey) - Math.min(...grey);
}
const BLURRED = 60;
const CLEAR = 180;

interface Part {
  from: [number, number];
  to: [number, number];
  within: BlurRect;
}
const LEFT: Part = { from: [0.1, 0.2], to: [0.4, 0.7], within: { x: 0.15, y: 0.25, w: 0.2, h: 0.4 } };
const RIGHT: Part = { from: [0.9, 0.95], to: [0.6, 0.5], within: { x: 0.65, y: 0.55, w: 0.2, h: 0.35 } };
const BETWEEN = { x: 0.45, y: 0.05, w: 0.1, h: 0.9 };

/** The files on the disk with this name in theirs. */
const files = (name: string) => readdirSync(process.env.DESHMAP_DATA_DIR!, { recursive: true, encoding: 'utf8' }).filter((file) => file.includes(name));

for (const lang of LANGS) {
  const w = WORDS[lang];

  test(`a member marks parts of a photo with a finger, sees them blurred, and the clear picture is destroyed (${lang})`, async ({ page }) => {
    const author = await member();
    const at = await workPage(0, lang);
    const { photos } = await seed(author, at, 2);
    await reads(page, lang, author);
    await page.goto(`/w/${at.id}`);
    await card(page).scrollIntoViewIfNeeded();
    await page.evaluate(() => Object.assign(window, { stays: true }));
    const before = await addresses(page);

    await card(page).getByTestId('post-menu-button').click();
    await expect(card(page).getByTestId('post-menu').getByRole('button')).toHaveText([w.share, w.blur, w.delete]);
    await card(page).getByTestId('post-blur').click();
    await expect(card(page).getByTestId('post-menu').getByRole('heading')).toHaveText(w.which);
    for (const name of w.photo) await expect(card(page).getByRole('button', { name, exact: true })).toBeVisible();
    await expect(card(page).getByRole('button', { name: w.photo[0], exact: true })).toBeFocused();
    const top = await page.evaluate(() => window.scrollY);
    await card(page).getByRole('button', { name: w.photo[1], exact: true }).click();

    const sheet = sheetOf(page);
    await expect(sheet.getByRole('heading')).toHaveText(w.blur);
    await expect(sheet.locator('canvas')).toBeVisible();
    await expect(sheet.getByTestId('blur-clear')).toHaveText(w.forGood);
    await expect(sheet.getByTestId('blur-yes')).toBeDisabled();

    // Two marks, up, down and to the side; neither the page nor the photo moves under them. One of them goes with a tap.
    const place = () =>
      sheet.getByTestId('blur-photo').evaluate(async (el) => {
        await Promise.allSettled(el.closest('dialog')!.getAnimations({ subtree: true }).map((moving) => moving.finished)); // the sheet has come up
        const { x, y, width, height } = el.getBoundingClientRect();
        return [x, y, width, height].map(Math.round);
      });
    const photoAt = await place();
    await drawPart(page, LEFT);
    await expect(sheet.getByTestId('blur-count')).toHaveText(w.one);
    await drawPart(page, RIGHT);
    await expect(sheet.getByTestId('blur-count')).toHaveText(w.two);
    expect(await page.evaluate(() => [window.scrollY, window.visualViewport!.scale])).toEqual([top, 1]);
    expect(await place()).toEqual(photoAt);
    for (const part of [LEFT, RIGHT]) expect(await shows(page, part.within)).toBeLessThan(BLURRED);
    expect(await shows(page, BETWEEN)).toBeGreaterThan(CLEAR);
    await marksOf(page).first().tap();
    await expect(marksOf(page)).toHaveCount(1);
    expect(await shows(page, LEFT.within), 'clear again').toBeGreaterThan(CLEAR);
    expect(await shows(page, RIGHT.within)).toBeLessThan(BLURRED);
    // What is drawn on the photo is what is blurred.
    const drawn = await marksOf(page).evaluate((el) => [el.style.left, el.style.top, el.style.width, el.style.height].map((side) => parseFloat(side) / 100));

    expect(files(photos[1]!.storedName).length, 'the clear picture’s files').toBeGreaterThan(0);
    const sent: Request[] = [];
    page.on('request', (request) => void (request.url().endsWith('/blur') && sent.push(request)));
    await sheet.getByTestId('blur-yes').dblclick();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: w.done })).toBeVisible();
    expect(sent).toHaveLength(1);
    const { spots } = sent[0]!.postDataJSON() as { spots: BlurRect[] };
    expect(spots).toHaveLength(1);
    [spots[0]!.x, spots[0]!.y, spots[0]!.w, spots[0]!.h].forEach((side, i) => expect(side).toBeCloseTo(drawn[i]!, 4));
    const box = markBox(spots[0]!, PICTURE.width, PICTURE.height)!;
    expect([box.left / PICTURE.width, box.width / PICTURE.width]).toEqual([spots[0]!.x, spots[0]!.w]);

    // The card shows the new picture, on the same page as before.
    await expect(card(page).getByTestId('post-menu-button')).toBeFocused();
    await expect.poll(() => addresses(page)).not.toEqual(before);
    const after = await addresses(page);
    expect(after[0]).toBe(before[0]);
    await expect.poll(() => card(page).getByRole('img').last().evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(480);
    expect(await page.evaluate(() => 'stays' in window), 'no page was loaded').toBe(true);

    for (const address of [after[1]!, after[1]!.replace('&size=thumb', '')]) {
      expect(await serves(page, address, RIGHT.within), address).toBeLessThan(BLURRED);
      expect(await serves(page, address, LEFT.within), address).toBeGreaterThan(address.includes('thumb') ? 100 : CLEAR);
    }
    expect(await serves(page, before[1]!, RIGHT.within), 'the address of before leads to the new picture too').toBeLessThan(BLURRED);
    expect(files(photos[1]!.storedName)).toEqual([]);
    expect(files(photos[0]!.storedName).length).toBeGreaterThan(0);
  });

  test(`at the post’s own address, and Back: every place shows the new picture without a reload (${lang})`, async ({ page }) => {
    const author = await member();
    const at = await workPage(1, lang);
    const { postId } = await seed(author, at, 1);
    await reads(page, lang, author);
    await page.goto(`/w/${at.id}`);
    await page.evaluate(() => Object.assign(window, { stays: true }));
    const [first] = await addresses(page);
    await card(page).getByTestId('post-comments').click();
    await expect(page).toHaveURL(new RegExp(`/p/${postId}$`));
    const [large] = await addresses(page);

    // Twice: each time the picture before is gone.
    for (const part of [LEFT, RIGHT]) {
      const [now] = await addresses(page);
      await openEditor(page);
      await drawPart(page, part);
      await sheetOf(page).getByTestId('blur-yes').click();
      await expect(sheetOf(page)).toHaveCount(0);
      await expect.poll(async () => (await addresses(page))[0]).not.toBe(now);
      await expect.poll(() => card(page).getByRole('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(PICTURE.width);
    }
    const [last] = await addresses(page);
    expect(last).not.toBe(large);
    for (const part of [LEFT, RIGHT]) expect(await serves(page, last!, part.within)).toBeLessThan(BLURRED);

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/w/${at.id}$`));
    await expect.poll(async () => (await addresses(page))[0]).toBe(`${last}&size=thumb`);
    await expect.poll(() => card(page).getByRole('img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(480);
    expect(`${last}&size=thumb`).not.toBe(first);
    expect(await page.evaluate(() => 'stays' in window), 'no page was loaded').toBe(true);
  });

  test(`without a finger: a mark is added, moved, made larger, taken away and undone with keys (${lang})`, async ({ page }) => {
    const author = await member();
    const at = await workPage(2, lang);
    await seed(author, at, 1);
    await reads(page, lang, author);
    await page.goto(`/w/${at.id}`);
    const sheet = await openEditor(page);
    const box = (nth = 0) => marksOf(page).nth(nth).evaluate((el) => [el.style.left, el.style.top, el.style.width, el.style.height].map((side) => Math.round(parseFloat(side) * 10) / 10));

    await sheet.getByTestId('blur-add').focus();
    await page.keyboard.press('Enter');
    await expect(marksOf(page)).toBeFocused();
    await expect(marksOf(page)).toHaveAccessibleName(w.mark[0]);
    await expect(marksOf(page)).toHaveAccessibleDescription(/\+/);
    const [x, y, width, height] = await box();
    expect(Math.abs(x! + width! / 2 - 50), 'in the middle').toBeLessThan(2);
    // A square is 2 % of the photo’s width.
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowUp']) await page.keyboard.press(key);
    await expect.poll(async () => (await box())[0]).toBe(x! + 4);
    expect((await box())[1]).toBeLessThan(y!);
    expect((await box()).slice(2, 3)).toEqual([width]);
    await page.keyboard.press('+');
    await expect.poll(async () => (await box())[2]).toBe(width! + 4);
    expect((await box())[3]).toBeGreaterThan(height!);
    await page.keyboard.press('-');
    await page.keyboard.press('-');
    await expect.poll(async () => (await box())[2]).toBe(width! - 4);
    expect(await shows(page, { x: 0.5, y: 0.45, w: 0.08, h: 0.08 }), 'the photo follows').toBeLessThan(BLURRED);

    // A second one does not hide the first. Taken away, the focus is on the one that is left, then on “Add”.
    await sheet.getByTestId('blur-add').focus();
    await page.keyboard.press('Enter');
    await expect(marksOf(page)).toHaveCount(2);
    await expect(marksOf(page).last()).toBeFocused();
    await expect(marksOf(page).last()).toHaveAccessibleName(w.mark[1]);
    expect(await box(1)).not.toEqual(await box(0));
    await page.keyboard.press('Enter');
    await expect(marksOf(page)).toHaveCount(1);
    await expect(marksOf(page)).toBeFocused();
    await page.keyboard.press('Delete');
    await expect(marksOf(page)).toHaveCount(0);
    await expect(sheet.getByTestId('blur-add')).toBeFocused();
    await expect(sheet.getByTestId('blur-count')).toBeEmpty();

    // “Undo” takes the last one, and again; it keeps the focus.
    for (const spot of [{ x: 40, y: 40 }, { x: 200, y: 150 }]) await sheet.getByTestId('blur-photo').tap({ position: spot });
    await expect(marksOf(page)).toHaveCount(2);
    const [left] = await box(0);
    await sheet.getByTestId('blur-undo').click();
    await expect(marksOf(page)).toHaveCount(1);
    expect((await box(0))[0]).toBe(left);
    await sheet.getByTestId('blur-undo').click();
    await expect(marksOf(page)).toHaveCount(0);
    await expect(sheet.getByTestId('blur-undo')).toBeFocused();
    await expect(sheet.getByTestId('blur-yes')).toBeDisabled();
  });

  test(`what goes wrong: one line, the marks stay, and it is tried again (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the browser logs each refusal
    const author = await member();
    const at = await workPage(3, lang);
    await seed(author, at, 1);
    await reads(page, lang, author);
    await page.goto(`/w/${at.id}`);
    const [before] = await addresses(page);
    const sheet = await openEditor(page);
    await drawPart(page, LEFT);
    const yes = sheet.getByTestId('blur-yes');
    const said = sheet.getByTestId('blur-problem');

    for (const [status, type, line, label] of [
      [401, 'signed_out', w.signedOut, w.retry],
      [403, 'blocked', w.blocked, w.yes],
      [404, 'not_found', w.gone, w.yes],
      [429, 'too_many', w.limit, w.retry],
      [500, 'internal', w.failed, w.retry],
    ] as const) {
      await page.route('**/api/posts/photo/*/blur', (route) => route.fulfill({ status, headers: { 'retry-after': '290' }, json: { type } }));
      await yes.click();
      await expect(said.locator('p')).toHaveText(line);
      await expect(said.getByRole('link')).toHaveCount(status === 401 ? 1 : 0);
      await expect(yes).toHaveText(label);
      await expect(marksOf(page)).toHaveCount(1);
      await page.unroute('**/api/posts/photo/*/blur');
    }
    await page.route('**/api/posts/photo/*/blur', (route) => route.abort('connectionreset'));
    await yes.click();
    await expect(said).toHaveText(w.network);
    await page.unroute('**/api/posts/photo/*/blur');
    await setOffline(page, true);
    await yes.click();
    await expect(said).toHaveText(w.offline);
    await setOffline(page, false);
    // The line speaks of the last try: it goes with the next mark.
    await sheet.getByTestId('blur-add').click();
    await expect(said).toBeEmpty();
    await sheet.getByTestId('blur-undo').click();

    // While the answer is awaited nothing closes the sheet, and nothing in it changes.
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/api/posts/photo/*/blur', async (route) => {
      await held;
      await route.continue();
    });
    await yes.click();
    await expect(yes).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Escape');
    for (const id of ['blur-close', 'blur-undo', 'blur-add']) await sheet.getByTestId(id).click({ force: true });
    await marksOf(page).click({ position: { x: 8, y: 8 } });
    await drawPart(page, RIGHT);
    await expect(marksOf(page)).toHaveCount(1);
    await expect(page).toHaveURL(new RegExp(`/w/${at.id}$`));
    answer();
    await expect(sheet).toHaveCount(0);
    await expect.poll(async () => (await addresses(page))[0]).not.toBe(before);
  });

  test(`an answer that was lost on the way: when the sheet closes, the page asks for the photo that is there now (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the browser logs the broken connection
    const author = await member();
    const at = await workPage(7, lang);
    await seed(author, at, 1);
    await reads(page, lang, author);
    await page.goto(`/w/${at.id}`);
    const [before] = await addresses(page);
    await page.route('**/api/posts/photo/*/blur', async (route) => {
      await route.fetch();
      await route.abort('connectionreset');
    });
    const sheet = await openEditor(page);
    await drawPart(page, LEFT);
    await sheet.getByTestId('blur-yes').click();
    await expect(sheet.getByTestId('blur-problem')).toHaveText(w.network);
    await sheet.getByTestId('blur-close').click();
    await expect.poll(async () => (await addresses(page))[0]).not.toBe(before);
    expect(await serves(page, (await addresses(page))[0]!, LEFT.within)).toBeLessThan(BLURRED);
  });

  test(`closing: the cross, Escape and the phone’s Back leave the page as it was, one step each; Back while it is being blurred too (${lang})`, async ({ page }) => {
    const author = await member();
    const at = await workPage(4, lang);
    await seed(author, at, 1);
    await reads(page, lang, author);
    await page.goto('/data');
    await page.goto(`/w/${at.id}`);
    const [before] = await addresses(page);
    const button = card(page).getByTestId('post-menu-button');
    for (const close of [() => sheetOf(page).getByTestId('blur-close').click(), () => page.keyboard.press('Escape'), () => page.goBack()]) {
      await openEditor(page);
      await drawPart(page, LEFT);
      await close();
      await expect(sheetOf(page)).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/w/${at.id}$`));
      await expect(button).toBeFocused();
      await expect(card(page).getByTestId('post-menu')).toHaveCount(0);
    }
    expect((await addresses(page))[0]).toBe(before);

    // Back while the answer is on its way: the sheet goes, and the page says what became of it.
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/api/posts/photo/*/blur', async (route) => {
      await held;
      await route.continue();
    });
    await openEditor(page);
    await drawPart(page, LEFT);
    await sheetOf(page).getByTestId('blur-yes').click();
    await page.goBack();
    await expect(sheetOf(page)).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: w.done })).toHaveCount(0);
    answer();
    await expect(page.getByRole('status').filter({ hasText: w.done })).toBeVisible();
    await expect.poll(async () => (await addresses(page))[0]).not.toBe(before);
    // The page's own step back is the next one.
    await page.goBack();
    await expect(page).toHaveURL(/\/data$/);
  });

  test.describe('what does not come', () => {
    // The worker fetches the page's code itself, out of a test's reach.
    test.use({ serviceWorkers: 'block' });

    test(`the editor’s code or the photo does not come: one line and a way to try again (${lang})`, async ({ page, allowProblems }) => {
      allowProblems.value = true; // the browser logs what did not come
      const author = await member();
      const at = await workPage(5, lang);
      await seed(author, at, 1);
      await reads(page, lang, author);
      // The file with the editor's own code, known by a word that is in no other.
      let blocked = true;
      await page.route('**/_next/static/**/*.js', async (route) => {
        if (!blocked) return route.continue();
        const response = await route.fetch();
        const body = await response.text();
        return body.includes('blur-draft') ? route.abort() : route.fulfill({ response, body });
      });
      await page.route(/\/api\/posts\/photo\/[^/]+\?v=[^&]+$/, (route) => route.abort());
      await page.goto(`/w/${at.id}`);
      await card(page).getByTestId('post-menu-button').click();
      await card(page).getByTestId('post-blur').click();
      const sheet = sheetOf(page);
      await expect(sheet.getByTestId('blur-part-failed')).toHaveText(w.part);
      blocked = false;
      await sheet.getByTestId('blur-part-retry').click();
      await expect(sheet.getByTestId('blur-missing').locator('p')).toHaveText(w.missing);
      await expect(sheet.getByTestId('blur-yes')).toBeDisabled();
      await page.unroute(/\/api\/posts\/photo\/[^/]+\?v=[^&]+$/);
      await sheet.getByTestId('blur-missing').getByRole('button').click();
      await expect(sheet.locator('canvas')).toBeVisible();
      await expect(sheet.getByTestId('blur-missing')).toBeEmpty();
    });
  });

  test(`nobody else has it: a visitor, another member, and a post without a photo (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the browser logs the two refusals
    const [author, other] = [await member(), await member()];
    const at = await workPage(6, lang);
    const { photos } = await seed(author, at, 1);
    await seed(author, at, 0, { body: `${RUN} ছবি ছাড়া` });
    await reads(page, lang, author);
    await page.goto(`/w/${at.id}`);
    await card(page, 'ছবি ছাড়া').getByTestId('post-menu-button').click();
    await expect(card(page, 'ছবি ছাড়া').getByTestId('post-menu').getByRole('button')).toHaveText([w.share, w.delete]);

    for (const as of [undefined, other]) {
      await page.context().clearCookies({ name: author.cookie.name });
      await reads(page, lang, as);
      await page.goto(`/w/${at.id}`);
      await card(page, 'কথা').getByTestId('post-menu-button').click();
      await expect(card(page, 'কথা').getByTestId('post-menu').getByRole('button')).toHaveText([w.share]);
      const answer = await page.evaluate((id) => fetch(`/api/posts/photo/${id}/blur`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"spots":[{"x":0,"y":0,"w":1,"h":1}]}' }).then((r) => r.status), photos[0]!.photoId);
      expect(answer).toBe(as ? 404 : 401);
    }
    expect(files(photos[0]!.storedName).length).toBeGreaterThan(0);
  });
}
