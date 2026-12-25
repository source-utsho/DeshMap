import { randomBytes } from 'node:crypto';
import type { Page, Request, Route } from '@playwright/test';
import sharp from 'sharp';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb } from '../src/lib/contrib/testing/e2e';
import { formatDate } from '../src/lib/format';
import { fill } from '../src/lib/i18n/core';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { compose as composeBn } from '../src/lib/i18n/messages/bn/compose';
import { compose as composeEn } from '../src/lib/i18n/messages/en/compose';
import { cleanPosts, refuseLive } from '../src/lib/posts/testing';
import { WRITTEN_BY } from '../src/lib/posts/types';
import { expect, PREVIEW_KEY, test } from './fixtures';
import { madeUpPhone, type Given, type MadeUpPhone } from './made-up-phone';

// Network step 3, card 9b: photos in the post sheet, by the live camera and with the phone's position
// (docs/specs/network-3-posts, C3, C9 to C12, C15 and C17 before posting). Run with E2E_NET3=1. How old a
// position is, what goes on and off, and what is sent again are checked without a browser too:
// photo-fix.test.ts, post-cam.test.ts and post-draft-photos.test.ts in src/components/posts.
//
// Every member is this spec's own ("e2e…") and goes with its posts. PHOTO_SHOTS=<dir> writes a picture of
// each step into <dir>.

const SHOTS = process.env.PHOTO_SHOTS;

/** SPEC §5, letter by letter. The other words are the card's own, from its catalogue. */
const SPEC = {
  bn: {
    rule: 'ছবির জন্য ফোনের অবস্থান লাগে। অবস্থান না দিলে শুধু লেখা পোস্ট করা যায়।',
    sent: 'ছবির সাথে আপনার ফোনের সঠিক অবস্থান DeshMap-এ যায়। সবাই দেখেন শুধু ইউনিয়ন বা উপজেলার নাম; সঠিক জায়গাটি দেখেন শুধু মডারেটর।',
    live: 'শুধু সরাসরি ক্যামেরা। গ্যালারির পুরোনো ছবি নেওয়া হয় না।',
    live4all: 'পোস্ট হয়ে গেছে। এখন সবাই দেখতে পাচ্ছেন।',
    byPosition: 'ফোনের অবস্থান',
    during: 'কাজ চলাকালে',
    partFailed: 'এটি খোলা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চাপুন।',
  },
  en: {
    rule: 'A photo needs the phone’s position. Without it you can post words only.',
    sent: 'Your phone’s exact position goes to DeshMap with the photo. Everybody sees only the name of the union or upazila; only the moderator sees the exact spot.',
    live: 'Live camera only. Old photos from the gallery are not taken.',
    live4all: 'Posted. It is live for everyone now.',
    byPosition: 'by the phone’s position',
    during: 'During the work',
    partFailed: 'This could not be opened. Check the internet connection and tap again.',
  },
} as const;
const say = (lang: Lang, key: keyof typeof composeBn, values?: Record<string, string | number>) => fill((lang === 'bn' ? composeBn : composeEn)[key], lang, values);
const digits = (n: number, lang: Lang) => (lang === 'bn' ? String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]!) : String(n));
/** Of today's lines about a position that stays on the phone: none is true here. */
const STAYS = /(position|it) stays on (this|your|the) phone|never leaves (this|your) phone|অবস্থান (এই )?ফোনেই থাকে|ফোন থেকে কোথাও যায় না/i;

test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');
test.beforeEach(() => test.slow()); // the dev server builds each page as it is first asked for

/* ───────────── who, and where ───────────── */

interface Place {
  lat: number;
  lng: number;
  id: string;
  bn: string;
  en: string;
}
const members: E2eAccount[] = [];
let works: string[];
let firms: string[];
/** A spot in each of two unions of Kapasia, beside the middle. */
let places: Place[];

test.beforeAll(async () => {
  const db = e2eDb();
  await refuseLive(db);
  // Pages without a post, drawn by lot: each test takes one of its own, and the workers do not meet.
  works = (
    await db<{ id: string }[]>`
      select anchor_record_id as id from pub.work w
       where anchor_record_id like 'C-%' and upazila_id is not null and not exists (select 1 from app.post p where p.page_kind = 'work' and p.page_id = w.anchor_record_id)
       order by random() limit 40`
  ).map((w) => w.id);
  firms = (
    await db<{ id: string }[]>`
      select f.firm_id::text as id from pub.firm f
       where exists (select 1 from pub.work w where w.firm_id = f.firm_id) and not exists (select 1 from app.post p where p.page_kind = 'firm' and p.page_id = f.firm_id::text)
       order by random() limit 40`
  ).map((f) => f.id);
  places = await db<Place[]>`
    select st_x(x.pt) as lng, st_y(x.pt) as lat, u.place_id as id, u.name_bn as bn, u.name_en as en
      from pub.place u join pub.place z on z.place_id = u.parent_id
      cross join lateral (select st_translate(st_pointonsurface(st_intersection(u.geom, z.geom)), 0.0023456, 0.0013579) as pt) x
     where z.place_id = 'U-166' and u.tier = 'union' and u.status = 'current' and st_contains(u.geom, x.pt)
     order by u.place_id limit 2`;
});
test.afterEach(async () => {
  const accounts = members.splice(0);
  if (accounts.length === 0) return;
  await cleanPosts({ accounts: accounts.map((a) => a.accountId) });
  await cleanSignup({ accounts: accounts.map((a) => a.accountId), details: accounts });
});

const origin = () => new URL(test.info().project.use.baseURL!).origin;
async function memberOn(page: Page, lang: Lang): Promise<E2eAccount> {
  const who = await e2eAccount({ displayName: `e2e c9 ${randomBytes(3).toString('hex')}` });
  members.push(who);
  await page.context().addCookies([
    { name: LANG_COOKIE, value: lang, url: origin() },
    { ...who.cookie, url: origin() },
  ]);
  return who;
}
/** By what the server tells the member who is signed in on this page from another. */
const tagHere = (page: Page) => page.evaluate(async () => ((await (await fetch('/api/auth/account')).json()) as { member: string }).member);
const freshWork = () => `/w/${works.pop()!}`;
const freshFirm = () => `/firm/${firms.pop()!}`;

/* ───────────── the sheet and the camera ───────────── */

const sheet = (page: Page) => page.getByTestId('post-sheet');
const words = (page: Page) => page.getByTestId('post-words');
const send = (page: Page) => page.getByTestId('post-send');
const problem = (page: Page) => page.getByTestId('post-problem');
const addPhoto = (page: Page) => page.getByTestId('photo-add');
const openCamera = (page: Page) => page.getByTestId('cam-open');
const camera = (page: Page) => page.getByTestId('cam-sheet');
const shutter = (page: Page) => page.getByTestId('cam-shutter');
const line = (page: Page) => page.getByTestId('cam-line');
const rows = (page: Page) => page.getByTestId('photo-row');

async function openSheet(page: Page) {
  await page.getByTestId('post-button').first().click();
  await expect(page.getByTestId('post-name-line')).toBeVisible({ timeout: 30_000 });
}
/** From the sheet to the camera's picture, with a good position. */
async function toCamera(page: Page, phone: MadeUpPhone, at: Given = places[0]!) {
  await addPhoto(page).click();
  await openCamera(page).click({ timeout: 30_000 });
  await phone.give(at);
  await expect(shutter(page)).not.toHaveAttribute('aria-disabled');
}
async function shoot(page: Page, lang: Lang, nth: number) {
  await shutter(page).click();
  await expect(page.getByTestId('cam-count')).toHaveText(`${digits(nth, lang)}/${digits(4, lang)}`);
}
const off = (phone: MadeUpPhone) => expect.poll(async () => (({ watching, light }) => ({ watching, light }))(await phone.now()), 'the camera and the position are off').toEqual({ watching: 0, light: false });
const entryIndex = (page: Page) => page.evaluate(() => (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation.currentEntry.index);

interface PostedPhoto {
  photoId: string;
  position: { lat: number; lng: number; accuracy: number; at: number };
  takenAt: number;
  tag?: string;
}
/** What this page sends to the addresses of posts, in order. */
function leaving(page: Page): Request[] {
  const all: Request[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname.startsWith('/api/posts')) all.push(r);
  });
  return all;
}
const pathsOf = (requests: Request[]) => requests.map((r) => new URL(r.url()).pathname);
const photosOf = (requests: Request[]) => (requests.at(-1)!.postDataJSON() as { photos: PostedPhoto[] }).photos;
const refusal = (status: number, type: string, more: object = {}) => (route: Route) =>
  route.fulfill({ status, contentType: 'application/problem+json', body: JSON.stringify({ type, title: type, status, ...more }) });
/** The server does what it was asked, and nobody hears of it. */
const cut = async (route: Route) => {
  await route.fetch();
  await route.abort('connectionreset');
};
/** Whose each request says it is. */
const byWhom = (requests: Request[]) => Promise.all(requests.map((r) => r.headerValue(WRITTEN_BY)));
/** How far apart dark and light are, in a square of 32 px at this place of a picture of 1280×720: over 200 in the bars of the camera's picture, and next to nothing in one grey. */
async function spread(picture: Buffer, left: number, top: number): Promise<number> {
  const grey = await sharp(picture).extract({ left, top, width: 32, height: 32 }).greyscale().raw().toBuffer();
  return Math.max(...grey) - Math.min(...grey);
}

/** The tab is hidden, or seen again, as far as the page can tell. */
const seen = (page: Page, visible: boolean) =>
  page.evaluate((v) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => !v });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'visible' : 'hidden') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, visible);

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(400); // a sheet's rise
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/* ───────────── in both languages ───────────── */

for (const lang of LANGS) {
  const w = SPEC[lang];

  test(`a photo of this moment and this place is a post: everybody reads the union, and the spot is nowhere (${lang})`, async ({ page, context }) => {
    const who = await memberOn(page, lang);
    const here = places[0]!;
    const phone = await madeUpPhone(page, { real: true });
    await context.grantPermissions(['geolocation', 'camera'], { origin: origin() });
    await context.setGeolocation({ latitude: here.lat, longitude: here.lng, accuracy: 14 });
    const requests = leaving(page);
    /** Everything this page asks for, wherever it goes. */
    const all: string[] = [];
    page.on('request', (r) => all.push(`${r.url()} ${r.postData() ?? ''}`));
    /** What the member has read on the way. */
    const read: string[] = [];
    const look = async () => read.push(await sheet(page).innerText());

    await page.goto(freshWork());
    await openSheet(page);
    await expect(send(page)).toBeDisabled();
    await look();
    await addPhoto(page).click();
    // Before the phone is asked for anything.
    await expect(page.getByTestId('cam-rule')).toHaveText(w.rule, { timeout: 30_000 });
    await expect(page.getByTestId('cam-sent')).toHaveText(w.sent);
    await expect(page.getByTestId('cam-live')).toHaveText(w.live);
    await expect(openCamera(page)).toBeFocused();
    expect(await phone.now()).toEqual({ asked: 0, cameras: 0, watching: 0, light: false });
    await look();
    await shot(page, `${lang}-1-card`);

    await openCamera(page).click();
    await expect(camera(page)).toBeVisible();
    await expect(shutter(page)).not.toHaveAttribute('aria-disabled');
    await expect(line(page)).toHaveText(say(lang, 'camera.ready', { n: 4 }));
    await look();
    const before = Date.now();
    await shoot(page, lang, 1);
    await expect(line(page)).toHaveText(say(lang, 'camera.taken', { n: 1, total: 4 }));
    await look();
    await shot(page, `${lang}-2-camera`);
    expect(await phone.now()).toMatchObject({ cameras: 1, watching: 1, light: true });
    await page.getByTestId('cam-done').click();
    await expect(camera(page)).toHaveCount(0);
    await off(phone);
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByTestId('cam-card')).toHaveCount(0);
    await expect(addPhoto(page)).toBeFocused();

    // Of a work: before, during or after it; and the same again takes the mark off.
    const during = rows(page).getByTestId('photo-during');
    await rows(page).getByTestId('photo-after').click();
    await rows(page).getByTestId('photo-after').click();
    await expect(rows(page).getByTestId('photo-after')).toHaveAttribute('aria-pressed', 'false');
    await during.click();
    await expect(during).toHaveAttribute('aria-pressed', 'true');
    await look();
    await shot(page, `${lang}-3-sheet`);
    expect(pathsOf(requests), 'nothing leaves the phone before “Post”').toEqual([]);
    for (const n of [here.lat, here.lng]) expect(all.filter((one) => one.includes(n.toFixed(4).slice(0, -1))), 'nor does the position go anywhere else').toEqual([]);

    await send(page).click(); // without a word
    await expect(page.getByTestId('post-title')).toHaveText(w.live4all, { timeout: 45_000 });
    expect(pathsOf(requests)).toEqual(['/api/posts/photo', '/api/posts']);
    expect(await requests[0]!.headerValue('content-type')).toBe('image/jpeg');
    const [photo] = photosOf(requests);
    expect(photo).toMatchObject({ position: { lat: here.lat, lng: here.lng, accuracy: 14 }, tag: 'during' });
    expect(photo!.takenAt - before, 'the time of the photo').toBeLessThan(30_000);
    expect(photo!.takenAt).toBeGreaterThanOrEqual(before);

    const [row] = await e2eDb()<{ place: string; body: string }[]>`select ph.place_id as place, p.body from app.post_photo ph join app.post p using (post_id) where ph.account_id = ${who.accountId}`;
    expect(row).toEqual({ place: here.id, body: '' });
    await page.getByTestId('post-done').click();
    const card = page.getByTestId('posts-section').getByTestId('post-card').first();
    await expect(card).toContainText(w.byPosition, { timeout: 30_000 });
    await expect(card).toContainText(here[lang]);
    await expect(card).toContainText(w.during);
    const html = await page.content();
    for (const n of [here.lat, here.lng]) expect(html, 'the spot').not.toContain(n.toFixed(4));
    for (const text of read) expect(text).not.toMatch(STAYS);
  });

  test(`every way to have no camera has its line, and the words can go (${lang})`, async ({ page }) => {
    const who = await memberOn(page, lang);
    const phone = await madeUpPhone(page);
    await page.clock.install();
    await page.goto(freshFirm());
    await openSheet(page);
    await words(page).fill('e2e শুধু লেখা');
    await addPhoto(page).click();
    const trouble = page.getByTestId('cam-trouble');
    const status = page.getByTestId('cam-status');
    const sizes = { distance: say(lang, 'camera.km', { n: 6 }), limit: say(lang, 'camera.km', { n: 5 }) };
    const [here] = places;

    const ways: [string, () => Promise<unknown>][] = [
      [say(lang, 'camera.no.refused'), () => phone.refuse(1)],
      [say(lang, 'camera.no.nowhere'), async () => (await phone.refuse(2), await phone.refuse(2))],
      [say(lang, 'camera.no.outside'), () => phone.give({ lat: 28.6, lng: 77.2 })],
      [
        say(lang, 'camera.no.rough', sizes),
        async () => {
          await phone.give({ ...here!, accuracy: 6000 });
          await expect(status).toHaveText(say(lang, 'camera.wait.rough', sizes));
          await page.clock.fastForward(61_000);
        },
      ],
      [say(lang, 'camera.no.cameraRefused'), async () => (await phone.camera('NotAllowedError'), await phone.give(here!))],
      [say(lang, 'camera.no.noCamera'), async () => (await phone.camera('NotFoundError'), await phone.give(here!))],
      [say(lang, 'camera.no.cameraBroken'), async () => (await phone.camera('NotReadableError'), await phone.give(here!))],
    ];
    for (const [i, [says, happens]] of ways.entries()) {
      await openCamera(page).click({ timeout: 30_000 });
      await expect(status).toHaveText(say(lang, 'camera.looking'));
      await expect(trouble).toBeEmpty();
      await happens();
      await expect(trouble).toHaveText(says);
      await expect(openCamera(page)).toBeInViewport({ ratio: 1 }); // “Try again”, under a line that has just come
      await expect(status).toBeEmpty();
      await expect(camera(page)).toHaveCount(0);
      await off(phone);
      expect((await phone.now()).cameras, 'the camera is asked for only with a good position').toBe(Math.max(0, i - 3));
      if (i === 0) await shot(page, `${lang}-4-refused`);
      if (i === 3) await shot(page, `${lang}-5-rough`);
    }
    // What is left stands above all the time: the rule, and the words.
    await expect(page.getByTestId('cam-rule')).toHaveText(w.rule);
    await expect(words(page)).toHaveValue('e2e শুধু লেখা');
    await send(page).click();
    await expect(page.getByTestId('post-title')).toHaveText(w.live4all, { timeout: 45_000 });
    expect(await e2eDb()`select body, photo_count from app.post where account_id = ${who.accountId}`).toMatchObject([{ body: 'e2e শুধু লেখা', photo_count: 0 }]);
  });

  test(`inside another app, which has no camera: “open DeshMap in your phone’s own browser” (${lang})`, async ({ page }) => {
    await memberOn(page, lang);
    await page.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true }));
    const phone = await madeUpPhone(page);
    await page.goto(freshFirm());
    await openSheet(page);
    await addPhoto(page).click();
    await openCamera(page).click({ timeout: 30_000 });
    await expect(page.getByTestId('cam-trouble')).toHaveText(say(lang, 'camera.no.otherBrowser'));
    expect((await phone.now()).asked, 'the position is not asked for').toBe(0);
    await expect(words(page)).toBeEditable();
  });

  test(`the shutter waits while the position is rough or old, and works again by itself; each photo keeps its own (${lang})`, async ({ page }) => {
    const who = await memberOn(page, lang);
    const phone = await madeUpPhone(page);
    const requests = leaving(page);
    const [first, second] = places;
    const kilometres = (n: number) => ({ distance: say(lang, 'camera.km', { n }), limit: say(lang, 'camera.km', { n: 5 }) });
    await page.clock.install();
    await page.goto(freshFirm());
    await openSheet(page);
    await addPhoto(page).click();
    await openCamera(page).click({ timeout: 30_000 });
    // An old one that the browser had at hand counts for nothing; a rough one does not open the camera; a good one does, by itself.
    await phone.give({ ...first!, behindMs: 600_000 });
    await expect(page.getByTestId('cam-status')).toHaveText(say(lang, 'camera.looking'));
    await phone.give({ ...first!, accuracy: 6000 });
    await expect(page.getByTestId('cam-status')).toHaveText(say(lang, 'camera.wait.rough', kilometres(6)));
    expect((await phone.now()).cameras).toBe(0);
    await phone.give({ ...first!, accuracy: 4900 });
    await expect(shutter(page)).not.toHaveAttribute('aria-disabled');
    await shoot(page, lang, 1);

    await page.clock.fastForward(61_000);
    await expect(line(page)).toHaveText(say(lang, 'camera.wait.old', { n: 60 }));
    await expect(shutter(page)).toHaveAttribute('aria-disabled', 'true');
    await shutter(page).click({ force: true });
    await shot(page, `${lang}-6-old`);
    await phone.give({ ...second!, accuracy: 5400 });
    await expect(line(page)).toHaveText(say(lang, 'camera.wait.rough', kilometres(5.4)));
    await expect(shutter(page)).toHaveAttribute('aria-disabled', 'true');
    await phone.give({ ...second!, accuracy: 30 });
    await expect(line(page)).toHaveText(say(lang, 'camera.taken', { n: 1, total: 4 }));
    await expect(shutter(page)).not.toHaveAttribute('aria-disabled');
    await shoot(page, lang, 2);
    await page.getByTestId('cam-done').click();
    await expect(rows(page)).toHaveCount(2);
    // On a page that is no work's there is nothing to mark.
    await expect(page.getByTestId('photo-before')).toHaveCount(0);

    await send(page).click();
    await expect(page.getByTestId('post-title')).toHaveText(w.live4all, { timeout: 45_000 });
    const photos = photosOf(requests);
    expect(photos.map(({ position }) => position)).toMatchObject([
      { lat: first!.lat, lng: first!.lng, accuracy: 4900 },
      { lat: second!.lat, lng: second!.lng, accuracy: 30 },
    ]);
    for (const { takenAt, position } of photos) expect(Math.abs(takenAt - position.at)).toBeLessThanOrEqual(60_000);
    expect(photos[1]!.takenAt - photos[0]!.takenAt).toBeGreaterThan(60_000);
    const stored = await e2eDb()<{ place: string }[]>`select place_id as place from app.post_photo where account_id = ${who.accountId} order by seq`;
    expect(stored.map((row) => row.place)).toEqual(['U-166', second!.id]); // 4,900 m is good for the upazila alone
  });

  test(`blurred before it is posted: the clear picture never leaves the phone (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the answer 503
    await memberOn(page, lang);
    const phone = await madeUpPhone(page);
    const uploads: Buffer[] = [];
    await page.route('**/api/posts/photo', async (route) => {
      uploads.push(route.request().postDataBuffer()!);
      await route.continue();
    });
    await page.goto(freshWork());
    await openSheet(page);
    await toCamera(page, phone);
    await shoot(page, lang, 1);
    await page.getByTestId('cam-done').click();
    await rows(page).getByTestId('photo-blur').click();
    const editor = page.getByTestId('blur-sheet');
    await expect(editor.getByRole('heading')).toHaveText(say(lang, 'photo.blur.nth', { n: 1 }));
    await expect(editor.getByTestId('blur-clear')).toHaveText(say(lang, 'blur.onPhone'), { timeout: 30_000 });
    await editor.getByTestId('blur-add').click(); // a mark in the middle
    await expect(editor.getByTestId('blur-mark')).toHaveCount(1);
    await shot(page, `${lang}-7-blur`);
    await editor.getByTestId('blur-yes').click();
    await expect(editor).toHaveCount(0);
    await expect(sheet(page)).toBeVisible();
    await expect(rows(page).getByTestId('photo-blur')).toBeFocused();
    expect(uploads).toEqual([]);

    // The post does not go through: by now DeshMap has a picture, and the editor does not say otherwise.
    await page.route('**/api/posts', refusal(503, 'busy'), { times: 1 });
    await send(page).click();
    await expect(problem(page)).toHaveText(say(lang, 'photo.failed'));
    await rows(page).getByTestId('photo-blur').click();
    await expect(editor.getByTestId('blur-clear')).toHaveText(say(lang, 'blur.wasSent'));
    await page.goBack();
    await expect(editor).toHaveCount(0);
    await send(page).click();
    await expect(page.getByTestId('post-title')).toHaveText(w.live4all, { timeout: 45_000 });

    expect(uploads, 'sent once').toHaveLength(1);
    expect(await sharp(uploads[0]!).metadata()).toMatchObject({ width: 1280, height: 720, format: 'jpeg' });
    expect(await spread(uploads[0]!, 16, 16), 'the bars of the clear picture').toBeGreaterThan(200);
    expect(await spread(uploads[0]!, 624, 344), 'one grey in the middle').toBeLessThan(60);
  });

  test(`photos are nobody else’s and do not stay in the tab: each time they go, a line says so (${lang})`, async ({ page, context, allowProblems }) => {
    allowProblems.value = true; // the cut, and 409
    const first = await memberOn(page, lang);
    const phone = await madeUpPhone(page);
    const requests = leaving(page);
    const work = freshWork();
    await page.goto(work);
    const firstTag = await tagHere(page);
    await openSheet(page);
    await words(page).fill('e2e whose');
    await toCamera(page, phone);
    await shoot(page, lang, 1);
    await page.getByTestId('cam-done').click();
    await page.route('**/api/posts/photo', (route) => route.abort('connectionreset'), { times: 1 });
    await send(page).click();
    await expect(problem(page)).toHaveText(say(lang, 'sheet.network'), { timeout: 30_000 });
    // Loaded again: the words waited in the tab.
    await page.goto(work);
    await openSheet(page);
    const gone = page.getByTestId('photos-gone');
    await expect(words(page)).toHaveValue('e2e whose');
    await expect(rows(page)).toHaveCount(0);
    await expect(gone).toHaveText(say(lang, 'photo.gone.left'));
    await shot(page, `${lang}-12-photos-left`);
    await toCamera(page, phone);
    await shoot(page, lang, 1);
    await page.getByTestId('cam-done').click();
    await expect(rows(page)).toHaveCount(1);
    await expect(gone).toBeEmpty();

    // Another member signs in, in a window beside this one, which hears nothing of it.
    const second = await e2eAccount({ displayName: `e2e c9 ${randomBytes(3).toString('hex')}` });
    members.push(second);
    await context.addCookies([{ ...second.cookie, url: origin() }]);
    await send(page).click();
    await expect(problem(page)).toHaveText(say(lang, 'sheet.another'));
    await expect(gone).toHaveText(say(lang, 'photo.gone.another'));
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByTestId('post-name-line')).toContainText(second.displayName);
    await expect(words(page)).toHaveValue('e2e whose');
    await shot(page, `${lang}-13-another-member`);
    expect(await e2eDb()`select 1 from app.post_photo where account_id = ${second.accountId}`, 'nothing of the first went out in their name').toHaveLength(0);
    // The words are on the screen, over the second one's name: they may be sent as theirs.
    await send(page).click();
    await expect(page.getByTestId('post-title')).toHaveText(w.live4all, { timeout: 45_000 });
    const secondTag = await tagHere(page);
    expect(secondTag).not.toBe(firstTag);
    expect(await byWhom(requests)).toEqual([firstTag, firstTag, secondTag]);
    expect(await e2eDb()`select account_id, photo_count from app.post where account_id in (${first.accountId}, ${second.accountId})`).toEqual([{ account_id: second.accountId, photo_count: 0 }]);
  });

  test(`changed after a lost answer: the sheet says that the first try stands, and what is here is a second post only on a new tap (${lang})`, async ({ page, context, allowProblems }) => {
    allowProblems.value = true; // the cut
    const who = await memberOn(page, lang);
    const phone = await madeUpPhone(page);
    const requests = leaving(page);
    await page.goto(freshWork());
    await openSheet(page);
    await words(page).fill('e2e first');
    await toCamera(page, phone);
    await shoot(page, lang, 1);
    await page.getByTestId('cam-done').click();
    await page.route('**/api/posts', cut, { times: 1 });
    await send(page).click();
    await expect(problem(page)).toHaveText(say(lang, 'sheet.network'), { timeout: 30_000 });
    await words(page).fill('e2e second');
    await expect(problem(page)).toBeEmpty();
    await send(page).click();
    await expect(problem(page)).toHaveText(say(lang, 'sheet.already'), { timeout: 30_000 });
    const posts = () => e2eDb()<{ id: string; body: string; photos: number }[]>`select post_id as id, body, photo_count as photos from app.post where account_id = ${who.accountId} order by created_at`;
    const [first, ...more] = await posts();
    expect([first, more]).toEqual([{ id: expect.any(String), body: 'e2e first', photos: 1 }, []]);
    await expect(words(page)).toHaveValue('e2e second');
    await expect(rows(page)).toHaveCount(1);
    await expect(send(page)).toHaveText(say(lang, 'post.button'));
    await shot(page, `${lang}-14-already`);
    const [its] = await Promise.all([context.waitForEvent('page'), page.getByTestId('post-already').click()]);
    await expect(its.getByTestId('post-body')).toHaveText('e2e first', { timeout: 45_000 });
    expect(new URL(its.url()).pathname).toBe(`/p/${first!.id}`);
    await its.close();
    // A post has photos of its own: this one's is sent again.
    await send(page).click();
    await expect(page.getByTestId('post-title')).toHaveText(w.live4all, { timeout: 45_000 });
    expect(await posts()).toEqual([first, { id: expect.any(String), body: 'e2e second', photos: 1 }]);
    expect(pathsOf(requests)).toEqual(['/api/posts/photo', '/api/posts', '/api/posts', '/api/posts/photo', '/api/posts']);
  });

  test(`what the server does not take, it says why: the photo is named, and the rest stays (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // 422, 429
    await memberOn(page, lang);
    const phone = await madeUpPhone(page);
    let n = 0;
    await page.route('**/api/posts/photo', (route) => route.fulfill({ status: 201, json: { photoId: `${'A'.repeat(21)}${++n}`, width: 1280, height: 720 } }));
    await page.goto(freshWork());
    await openSheet(page);
    await words(page).fill('e2e কথা');
    await toCamera(page, phone);
    for (const nth of [1, 2]) await shoot(page, lang, nth);
    await page.getByTestId('cam-done').click();

    for (const [type, reason] of [['clock', 'clock'], ['old', 'old'], ['stale', 'stale'], ['outside', 'outside'], ['too_coarse', 'rough'], ['invalid', 'position']] as const) {
      await page.route('**/api/posts', (route) => refusal(422, type, { photoId: `${'A'.repeat(21)}${n}` })(route), { times: 1 }); // the last one that was sent
      await send(page).click();
      const [start, end] = say(lang, `photo.refused.${reason}`, { n: 2, time: '|' }).split('|');
      await expect(problem(page)).toContainText(start!);
      if (end !== undefined) {
        // With the date and the time of this phone: a clock that is wrong is seen.
        await expect(problem(page)).toContainText(formatDate(Date.now(), lang));
        await expect(problem(page)).toContainText(end);
      }
      if (type === 'old') await shot(page, `${lang}-8-old-photo`);
      await expect(send(page), 'this photo has to go').toBeDisabled();
      await expect(words(page)).toHaveValue('e2e কথা');
      await rows(page).nth(1).getByTestId('photo-remove').click();
      await expect(problem(page)).toBeEmpty();
      await expect(send(page)).toBeEnabled();
      await expect(rows(page).first().getByTestId('photo-remove')).toBeFocused();
      if (type === 'invalid') break;
      await toCamera(page, phone);
      await shoot(page, lang, 2);
      await page.getByTestId('cam-done').click();
    }

    // Limits: an hour's uploads, and photos that are in no post. Without the photos the words can go.
    const says: [ReturnType<typeof refusal>, string][] = [
      [refusal(429, 'rate_limited', { retryAfter: 1200 }), say(lang, 'photo.hour', { time: '|' }).split('|')[1]!],
      [refusal(429, 'too_many_unsent'), say(lang, 'photo.unsent')],
    ];
    for (const [answer, text] of says) {
      await rows(page).first().getByTestId('photo-remove').click();
      await expect(rows(page)).toHaveCount(0);
      await expect(addPhoto(page)).toBeFocused();
      await expect(problem(page)).toBeEmpty();
      await toCamera(page, phone);
      await shoot(page, lang, 1);
      await page.getByTestId('cam-done').click();
      await page.route('**/api/posts/photo', answer, { times: 1 });
      await send(page).click();
      await expect(problem(page)).toContainText(text);
    }
  });
}

/* ───────────── what language does not change ───────────── */

test('four photos and no fifth; a double tap takes one; one taken away makes room', async ({ page }) => {
  await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  await page.goto(freshFirm());
  await openSheet(page);
  await toCamera(page, phone);
  await shutter(page).dblclick();
  await expect(page.getByTestId('cam-count')).toHaveText('1/4');
  await page.waitForTimeout(600);
  for (const nth of [2, 3, 4]) await shoot(page, 'en', nth);
  await expect(line(page)).toHaveText(say('en', 'camera.full', { n: 4 }));
  await expect(shutter(page)).toHaveAttribute('aria-disabled', 'true');
  await shutter(page).click({ force: true });
  await shot(page, 'en-9-four');
  await page.getByTestId('cam-done').click();
  await expect(rows(page)).toHaveCount(4);
  await expect(page.getByTestId('photo-count')).toHaveText('4/4');
  await expect(addPhoto(page)).toHaveCount(0);
  await expect(rows(page).last().getByTestId('photo-remove'), 'the focus is on a photo, as “Add a photo” is gone').toBeFocused();
  await shot(page, 'en-10-four-in-sheet');
  await rows(page).nth(1).getByTestId('photo-remove').click();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(1).getByTestId('photo-remove')).toBeFocused();
  await expect(addPhoto(page)).toBeVisible();
});

test('the network is lost at the second photo: “Try again” sends only what has not arrived, and one post', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the lost requests
  const who = await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  const requests = leaving(page);
  await page.goto(freshFirm());
  await openSheet(page);
  await toCamera(page, phone);
  for (const nth of [1, 2, 3]) await shoot(page, 'en', nth);
  await page.getByTestId('cam-done').click();
  let uploads = 0;
  await page.route('**/api/posts/photo', (route) => (++uploads === 2 ? route.abort('connectionreset') : route.continue()));
  await send(page).click();
  await expect(problem(page)).toHaveText(say('en', 'sheet.network'), { timeout: 30_000 });
  await expect(send(page)).toHaveText('Try again');
  await expect(rows(page)).toHaveCount(3);
  await send(page).click();
  await expect(page.getByTestId('post-title')).toHaveText(SPEC.en.live4all, { timeout: 45_000 });
  expect(pathsOf(requests)).toEqual([...Array<string>(4).fill('/api/posts/photo'), '/api/posts']);
  expect(await e2eDb()`select photo_count from app.post where account_id = ${who.accountId}`).toMatchObject([{ photo_count: 3 }]);
  expect(await e2eDb()`select 1 from app.post_photo where account_id = ${who.accountId}`, 'no upload is left over').toHaveLength(3);
});

// The post is public at once, so everybody may have the clear picture while its member has only heard “Try again”.
test('blurred after a lost answer: everybody’s copy is blurred before the editor closes, and “Try again” ends in one post', async ({ page, browser, allowProblems }) => {
  allowProblems.value = true; // the cuts
  const who = await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  const requests = leaving(page);
  await page.goto(freshWork());
  await openSheet(page);
  await toCamera(page, phone);
  await shoot(page, 'en', 1);
  await page.getByTestId('cam-done').click();
  await page.route('**/api/posts', cut, { times: 1 });
  await send(page).click();
  await expect(problem(page)).toHaveText(say('en', 'sheet.network'), { timeout: 30_000 });
  const visitor = await browser.newContext();
  await visitor.request.get(`${origin()}/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
  const [{ id }] = await e2eDb()<{ id: string }[]>`select photo_id as id from app.post_photo where account_id = ${who.accountId}`;
  const everybodys = async () => (await visitor.request.get(`${origin()}/api/posts/photo/${id}`, { headers: { 'sec-fetch-site': 'same-origin' } })).body();
  expect(await spread(await everybodys(), 624, 344), 'the clear picture is public').toBeGreaterThan(200);

  const inSheet = await entryIndex(page);
  await rows(page).getByTestId('photo-blur').click();
  const editor = page.getByTestId('blur-sheet');
  await expect(editor.getByTestId('blur-clear')).toHaveText(say('en', 'blur.wasSent'), { timeout: 30_000 });
  await editor.getByTestId('blur-add').click();
  await shot(page, 'en-15-blur-was-sent');
  // No connection at first: the editor stays, says so, and nothing is said to be blurred.
  await page.route('**/api/posts/photo/*/blur', (route) => route.abort('internetdisconnected'), { times: 1 });
  await editor.getByTestId('blur-yes').click();
  await expect(editor.getByTestId('blur-problem')).not.toBeEmpty();
  expect(await spread(await everybodys(), 624, 344)).toBeGreaterThan(200);
  await editor.getByTestId('blur-yes').click();
  await expect(editor).toHaveCount(0, { timeout: 30_000 });
  expect(await spread(await everybodys(), 624, 344), 'one grey in the middle').toBeLessThan(60);
  expect(await spread(await everybodys(), 16, 16)).toBeGreaterThan(200);
  await expect.poll(() => entryIndex(page)).toBe(inSheet);
  await expect(rows(page).getByTestId('photo-blur')).toBeFocused();
  await expect(problem(page)).toBeEmpty();

  await send(page).click();
  await expect(page.getByTestId('post-title')).toHaveText(SPEC.en.live4all, { timeout: 45_000 });
  expect(await e2eDb()`select photo_count from app.post where account_id = ${who.accountId}`).toEqual([{ photo_count: 1 }]);
  expect(pathsOf(requests)).toEqual(['/api/posts/photo', '/api/posts', `/api/posts/photo/${id}/blur`, `/api/posts/photo/${id}/blur`, '/api/posts']);
  await visitor.close();
});

test('another member comes in while the blur editor is open: it goes with its photo, and Back still closes one thing', async ({ page, context }) => {
  await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  await page.goto(freshFirm());
  await openSheet(page);
  await toCamera(page, phone);
  await shoot(page, 'en', 1);
  await page.getByTestId('cam-done').click();
  await expect(camera(page)).toHaveCount(0); // and with it its step in the history
  const inSheet = await entryIndex(page);
  await rows(page).getByTestId('photo-blur').click();
  await expect(page.getByTestId('blur-clear')).toBeVisible({ timeout: 30_000 });
  const second = await e2eAccount({ displayName: `e2e c9 ${randomBytes(3).toString('hex')}` });
  members.push(second);
  await seen(page, false);
  await context.addCookies([{ ...second.cookie, url: origin() }]);
  await seen(page, true);
  await expect(page.getByTestId('blur-sheet')).toHaveCount(0);
  await expect(page.getByTestId('photos-gone')).toHaveText(say('en', 'photo.gone.another'));
  await expect(page.getByTestId('post-name-line')).toContainText(second.displayName);
  await expect.poll(() => entryIndex(page)).toBe(inSheet);
  await page.goBack();
  await expect(sheet(page)).toHaveCount(0);
});

test('closed while a photo is on its way: a line says what became of it, the reason too', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the refusal
  const who = await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  await page.goto(freshFirm());
  await openSheet(page);
  await words(page).fill('e2e on its way');
  await toCamera(page, phone);
  await shoot(page, 'en', 1);
  await page.getByTestId('cam-done').click();
  let go: () => void = () => {};
  const held = () => new Promise<void>((resolve) => (go = resolve));
  let gate = held();
  let refused = true;
  await page.route('**/api/posts/photo', async (route) => (await gate, route.continue()));
  await page.route('**/api/posts', async (route) => {
    await gate;
    const { photos } = route.request().postDataJSON() as { photos: PostedPhoto[] };
    return refused ? refusal(422, 'stale', { photoId: photos[0]!.photoId })(route) : route.continue();
  });
  const leaveIt = async (label: string) => {
    await send(page).click();
    await expect(send(page)).toContainText(label);
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    go();
  };
  await leaveIt('Sending photo 1 of 1…');
  await expect(page.locator('.dm-toast')).toContainText(say('en', 'photo.refused.stale', { n: 1 }), { timeout: 30_000 });

  // Opened again: words and photo are there. This time it arrives.
  await openSheet(page);
  await expect(words(page)).toHaveValue('e2e on its way');
  await expect(rows(page)).toHaveCount(1);
  refused = false;
  gate = held();
  await leaveIt(say('en', 'sheet.sending'));
  await expect(page.locator('.dm-toast').filter({ hasText: SPEC.en.live4all })).toBeVisible({ timeout: 30_000 });
  expect(await e2eDb()`select body, photo_count from app.post where account_id = ${who.accountId}`).toMatchObject([{ body: 'e2e on its way', photo_count: 1 }]);
  expect(await page.evaluate(() => sessionStorage.getItem('deshmap.words')), 'nothing waits in the tab any more').toBeNull();
});

test('in the feed: the photos stay when another page is chosen, and “before” goes with the work', async ({ page }) => {
  const who = await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  const [on] = await e2eDb()<{ work: string; place: string }[]>`select anchor_record_id as work, upazila_id as place from pub.work where anchor_record_id = ${works.pop()!}`;
  await page.goto(`/?${new URLSearchParams({ ...on, pane: 'stories' })}`);
  const post = page.getByTestId('feed-pane').getByTestId('post-button');
  const near = (of: string) => page.locator(`[data-testid="post-near"][data-page="${of}"]`);
  const before = rows(page).getByTestId('photo-before');
  const isFor = (of: string) => expect(page.getByTestId('post-for')).toHaveAttribute('data-page', of, { timeout: 30_000 });

  await post.click({ timeout: 30_000 });
  await near(`work:${on!.work}`).click({ timeout: 30_000 });
  await toCamera(page, phone);
  await shoot(page, 'en', 1);
  await page.getByTestId('cam-done').click();
  await before.click();
  // Closed and opened again: for the same page, though no word stands in it.
  await page.getByTestId('post-close').click();
  await expect(sheet(page)).toHaveCount(0);
  await post.click();
  await isFor(`work:${on!.work}`);
  await expect(before).toHaveAttribute('aria-pressed', 'true');

  await page.getByTestId('post-another').click();
  await near(`place:${on!.place}`).click();
  await isFor(`place:${on!.place}`);
  await expect(rows(page)).toHaveCount(1);
  await expect(before).toHaveCount(0);
  await shot(page, 'en-12-another-page');
  await send(page).click();
  await expect(page.getByTestId('post-title')).toHaveText(SPEC.en.live4all, { timeout: 45_000 });
  expect(await e2eDb()`select p.page_kind || ':' || p.page_id as page, f.tag from app.post p join app.post_photo f using (post_id) where p.account_id = ${who.accountId}`).toEqual([{ page: `place:${on!.place}`, tag: null }]);
});

test('the tab hidden: everything is off; seen again: the camera comes back; signed out meanwhile: it does not', async ({ page, context, allowProblems }) => {
  allowProblems.value = true; // 401
  const who = await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  await page.goto(freshFirm());
  const first = await entryIndex(page);
  await openSheet(page);
  await toCamera(page, phone);
  await shoot(page, 'en', 1);
  await seen(page, false);
  await off(phone);
  await seen(page, true);
  // Its position of a moment ago is still good.
  await expect(shutter(page)).not.toHaveAttribute('aria-disabled');
  expect(await phone.now()).toMatchObject({ cameras: 2, watching: 1, light: true });
  await shoot(page, 'en', 2);

  await seen(page, false);
  await off(phone);
  await context.clearCookies({ name: 'dm_session' });
  await seen(page, true);
  await expect(camera(page)).toHaveCount(0);
  await expect(problem(page)).toContainText(say('en', 'sheet.signedOut'));
  await expect(problem(page)).toContainText(say('en', 'photo.stay'));
  await expect(rows(page)).toHaveCount(2);
  await expect(addPhoto(page)).toBeDisabled();
  expect(await phone.now()).toMatchObject({ cameras: 2, watching: 0, light: false });
  await shot(page, 'en-11-signed-out');

  // Signed in again: the photos are there, and the camera can be opened.
  await context.addCookies([{ ...who.cookie, url: origin() }]);
  await seen(page, true);
  await expect(problem(page)).toBeEmpty();
  await toCamera(page, phone);
  await page.getByTestId('cam-done').click();
  await expect(rows(page)).toHaveCount(2);
  await page.getByTestId('post-close').click();
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(() => entryIndex(page), 'no history entry is left behind').toBe(first);
});

test('another tab signs out while both are seen: the camera and the position go off', async ({ page, context }) => {
  await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  await page.goto(freshFirm());
  await openSheet(page);
  await toCamera(page, phone);
  const other = await context.newPage();
  await other.goto('/robots.txt');
  await other.evaluate(() => new BroadcastChannel('dm-here-stop').postMessage('stop')); // as the account page says it
  await expect(camera(page)).toHaveCount(0);
  await off(phone);
  await expect(sheet(page)).toBeVisible();
  await other.close();
});

test('each way to close the camera turns it off, and leaves the sheet, its words and the photos', async ({ page }) => {
  await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  await page.goto(freshFirm());
  await openSheet(page);
  await words(page).fill('e2e words');
  const inSheet = await entryIndex(page);
  const ways = [() => page.getByTestId('cam-close').click(), () => page.keyboard.press('Escape'), () => page.goBack(), () => page.getByTestId('cam-done').click()];
  for (const [i, close] of ways.entries()) {
    await toCamera(page, phone);
    if (i < 2) await shoot(page, 'en', i + 1);
    await close();
    await expect(camera(page)).toHaveCount(0);
    await off(phone);
    await expect(sheet(page)).toBeVisible();
    await expect(words(page)).toHaveValue('e2e words');
    await expect(rows(page)).toHaveCount(Math.min(2, i + 1));
    await expect(addPhoto(page)).toBeFocused();
    await expect.poll(() => entryIndex(page)).toBe(inSheet);
  }
  // Closed with the whole sheet, while the phone still looks for a position; and the photos are there again.
  await addPhoto(page).click();
  await openCamera(page).click();
  expect((await phone.now()).watching).toBe(1);
  await page.getByTestId('post-close').click();
  await off(phone);
  await openSheet(page);
  await expect(rows(page)).toHaveCount(2);
});

test.describe('the camera’s code does not come', () => {
  test.use({ serviceWorkers: 'block' });

  test('one line and a way to try again; the words stay', async ({ page, allowProblems }) => {
    allowProblems.value = true; // the aborted file
    await memberOn(page, 'en');
    const phone = await madeUpPhone(page);
    let blocking = true;
    await page.route('**/_next/static/**/*.js', async (route) => {
      if (!blocking) return route.continue();
      const response = await route.fetch();
      const body = await response.text();
      return /["']cam-shutter["']/.test(body) ? route.abort('internetdisconnected') : route.fulfill({ response, body });
    });
    await page.goto(freshFirm());
    await openSheet(page);
    await words(page).fill('e2e words');
    await addPhoto(page).click();
    await expect(page.getByTestId('cam-part-failed')).toHaveText(SPEC.en.partFailed, { timeout: 30_000 });
    await expect(words(page)).toHaveValue('e2e words');
    await expect(send(page)).toBeEnabled();
    blocking = false;
    await page.getByTestId('cam-part-retry').click();
    await openCamera(page).click({ timeout: 30_000 });
    await phone.give(places[0]!);
    await expect(shutter(page)).not.toHaveAttribute('aria-disabled');
  });
});
