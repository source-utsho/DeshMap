import { randomBytes } from 'node:crypto';
import type { Page, Request } from '@playwright/test';
import { cleanSignup, e2eAccount, readOutbox, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { cleanUp, closeE2eDb, e2eDb } from '../src/lib/contrib/testing/e2e';
import { fill } from '../src/lib/i18n/core';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { compose as composeBn } from '../src/lib/i18n/messages/bn/compose';
import { camera as cameraEn } from '../src/lib/i18n/messages/en/camera';
import { compose as composeEn } from '../src/lib/i18n/messages/en/compose';
import { cleanPosts, refuseLive } from '../src/lib/posts/testing';
import { expect, mapReady, test } from './fixtures';
import { madeUpPhone, type Given, type MadeUpPhone } from './made-up-phone';

// Network step 3, card 10: the ways that begin with the camera end in a member's post
// (docs/specs/network-3-posts, C15, C16; C10 at the camera view; C1 at its shutter). Run with E2E_NET3=1.
// What the draft holds and sends of a pin and of an answer about the site, and what is asked by which
// position, are checked without a browser too: post-draft-first.test.ts and which-work.test.ts.
//
// Every member is this spec's own ("e2e…") and goes with what it sent. FIRST_SHOTS=<dir> writes a picture
// of each step into <dir>.

test.use({ serviceWorkers: 'block' }); // some answers are given or held back here
test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');
test.beforeEach(() => test.slow()); // the dev server builds each page as it is first asked for

const SHOTS = process.env.FIRST_SHOTS;
const FAKE = `http://127.0.0.1:${process.env.E2E_FB_PORT}`;

/** SPEC, letter by letter: §5, C15 and C16. The other words are the card's own, from its catalogue. */
const SPEC = {
  bn: {
    rule: 'ছবির জন্য ফোনের অবস্থান লাগে। অবস্থান না দিলে শুধু লেখা পোস্ট করা যায়।',
    sent: 'ছবির সাথে আপনার ফোনের সঠিক অবস্থান DeshMap-এ যায়। সবাই দেখেন শুধু ইউনিয়ন বা উপজেলার নাম; সঠিক জায়গাটি দেখেন শুধু মডারেটর।',
    live: 'শুধু সরাসরি ক্যামেরা। গ্যালারির পুরোনো ছবি নেওয়া হয় না।',
    which: 'কোন কাজের ছবি?',
    none: 'এগুলোর কোনোটাই নয়',
    pin: 'এখানেই পিন দিন',
    pinThen: 'মডারেটর অনুমোদন দিলে মানচিত্রে কাজটি এই জায়গায় দেখানো হবে।',
    posted: 'পোস্ট হয়ে গেছে। এখন সবাই দেখতে পাচ্ছেন।',
    lead: 'পোস্ট করতে DeshMap-এ যোগ দিন। আপনার বেছে নেওয়া নাম পোস্টের পাশে থাকবে।',
    otherBrowser: 'এখানে ক্যামেরা খোলা যায় না। ছবি দিতে DeshMap আপনার ফোনের নিজের ব্রাউজারে (যেমন Chrome) খুলুন।',
  },
  en: {
    rule: 'A photo needs the phone’s position. Without it you can post words only.',
    sent: 'Your phone’s exact position goes to DeshMap with the photo. Everybody sees only the name of the union or upazila; only the moderator sees the exact spot.',
    live: 'Live camera only. Old photos from the gallery are not taken.',
    which: 'Which work is this photo of?',
    none: 'None of these',
    pin: 'Pin it here',
    pinThen: 'If a moderator approves, the map will show the work at this spot.',
    posted: 'Posted. It is live for everyone now.',
    lead: 'Join DeshMap to post. The name you choose will stand beside your post.',
    otherBrowser: 'The camera cannot open here. To add photos, open DeshMap in your phone’s own browser, such as Chrome.',
  },
} as const;
const say = (lang: Lang, key: keyof typeof composeBn, values?: Record<string, string | number>) => fill((lang === 'bn' ? composeBn : composeEn)[key], lang, values);
/** Of today's lines about a position that stays on the phone: none is true here. */
const STAYS = /(position|it) stays on (this|your|the) phone|never leaves (this|your) phone|অবস্থান (এই )?ফোনেই থাকে|ফোন থেকে কোথাও যায় না/i;

/* ───────────── who, and where ───────────── */

interface Spot {
  lat: number;
  lng: number;
  /** The union it is in. */
  union: string;
}
interface Site extends Spot {
  /** The work that stands there. */
  id: string;
}
/** Drawn by lot: each test takes its own, and the workers do not meet. */
let alone: Site[];
let crowded: Site[];
let unplaced: string[];
let empty: Spot[];
const members: E2eAccount[] = [];

test.beforeAll(async () => {
  const db = e2eDb();
  await refuseLive(db);
  const sites = await db<(Site & { near: number; pins: number; lines: number })[]>`
    with s as (
      select w.anchor_record_id as id, u.place_id as "union", p.geom
        from pub.work_place p join pub.work w using (work_id) join pub.place u on u.tier = 'union' and u.status = 'current' and st_contains(u.geom, p.geom)
       where p.precision = 1 and st_geometrytype(p.geom) = 'ST_Point' and w.stage is distinct from 'cancelled' and w.anchor_record_id like 'C-%')
    select id, "union", st_x(geom) as lng, st_y(geom) as lat,
           (select count(distinct o.work_id)::int from pub.work_place o where o.precision <= 2 and st_dwithin(o.geom, s.geom, 0.005)) as near,
           (select count(distinct o.work_id)::int from pub.work_place o where o.precision = 1 and st_dwithin(o.geom, s.geom, 0.0026)) as pins,
           (select count(*)::int from pub.work_place o where o.precision = 2 and st_dwithin(o.geom, s.geom, 0.005)) as lines
      from s order by random()`;
  alone = sites.filter((s) => s.near === 1);
  crowded = sites.filter((s) => s.pins >= 7 && s.pins <= 15 && s.lines === 0);
  unplaced = (
    await db<{ id: string }[]>`
      select w.anchor_record_id as id from pub.work w
       where w.anchor_record_id like 'C-%' and w.site_kind = 'site' and w.stage = 'under_way' and w.upazila_id is not null
         and not exists (select 1 from pub.work_place p where p.work_id = w.work_id and p.precision <= 2)
       order by random() limit 40`
  ).map((w) => w.id);
  empty = await db<Spot[]>`
    select st_x(x.pt) as lng, st_y(x.pt) as lat, u.place_id as "union"
      from pub.place u join pub.place z on z.place_id = u.parent_id
      cross join lateral (select st_pointonsurface(st_intersection(u.geom, z.geom)) as pt) x
     where z.place_id = 'U-166' and u.tier = 'union' and u.status = 'current' and st_contains(u.geom, st_buffer(x.pt, 0.001))
       and not exists (select 1 from pub.work_place p where p.precision <= 2 and st_dwithin(p.geom, x.pt, 0.006))
     order by random()`;
});
test.afterEach(async ({ context }) => {
  const accounts = members.splice(0);
  const ids = accounts.map((a) => a.accountId);
  if (ids.length > 0) await cleanPosts({ accounts: ids });
  const device = (await context.cookies()).find((c) => c.name === 'dm_id')?.value;
  await cleanUp({ identities: device ? [device.slice(0, device.lastIndexOf('.'))] : [], accounts: ids });
  if (ids.length > 0) await cleanSignup({ accounts: ids, details: accounts });
});
test.afterAll(() => closeE2eDb());

const origin = () => new URL(test.info().project.use.baseURL!).origin;
async function account(options: Parameters<typeof e2eAccount>[0] = {}): Promise<E2eAccount> {
  const who = await e2eAccount({ displayName: `e2e c10 ${randomBytes(3).toString('hex')}`, ...options });
  members.push(who);
  return who;
}
const read = (page: Page, lang: Lang) => page.context().addCookies([{ name: LANG_COOKIE, value: lang, url: origin() }]);
async function memberOn(page: Page, lang: Lang, options?: Parameters<typeof account>[0]): Promise<E2eAccount> {
  const who = await account(options);
  await read(page, lang);
  await page.context().addCookies([{ ...who.cookie, url: origin() }]);
  return who;
}
/** So many metres to the north of it. */
const beside = ({ lat, lng }: Spot, metres: number, more: Partial<Given> = {}): Given => ({ lat: lat + metres / 111_320, lng, ...more });

interface Sent {
  kind: string;
  record_id: string;
  status: string;
  answer: string | null;
  place_key: string | null;
  lng: number | null;
  lat: number | null;
  accuracy_m: number | null;
}
const postsOf = (who: E2eAccount) =>
  e2eDb()<{ page: string; state: string; photos: number; body: string }[]>`
    select page_kind || ':' || page_id as page, state, photo_count::int as photos, body from app.post where account_id = ${who.accountId} order by created_at`;
/** What waits for a moderator of theirs. */
const waiting = (who: E2eAccount) => e2eDb()<Sent[]>`select kind, record_id, status, answer, place_key, lng, lat, accuracy_m from app.contribution where account_id = ${who.accountId} order by contribution_id`;

/* ───────────── the screens ───────────── */

const pane = (page: Page) => page.getByTestId('camera-pane');
const shutter = (page: Page) => page.getByTestId('camera-shutter');
const line = (page: Page) => page.getByTestId('shot-line');
const sheet = (page: Page) => page.getByTestId('post-sheet');
const title = (page: Page) => page.getByTestId('post-title');
const near = (page: Page) => page.getByTestId('which-near-work');
const whichLine = (page: Page) => page.getByTestId('which-line');
const postFor = (page: Page) => page.getByTestId('post-for');
const rows = (page: Page) => page.getByTestId('photo-row');
const words = (page: Page) => page.getByTestId('post-words');
const send = (page: Page) => page.getByTestId('post-send');
const pinSwitch = (page: Page) => page.getByTestId('pin-here-switch');

/** The camera and the position, as far as this page asked for them. */
const resting = (phone: MadeUpPhone, rests = true) =>
  expect.poll(async () => (({ watching, light }) => ({ watching: watching > 0, light }))(await phone.now()), rests ? 'the camera and the position are off' : 'the camera and the position are on').toEqual({ watching: !rests, light: !rests });

async function toStart(page: Page) {
  await page.goto('/?pane=camera');
  await mapReady(page);
  await expect(page.getByTestId('camera-start')).toBeVisible({ timeout: 30_000 });
}
/** The camera view with its picture, and a position when one is given. */
async function toPane(page: Page, phone: MadeUpPhone, at?: Given) {
  await toStart(page);
  await page.getByTestId('camera-start-button').click();
  await expect(pane(page)).toHaveAttribute('data-phase', 'on');
  await expect(shutter(page)).toBeVisible({ timeout: 30_000 });
  await resting(phone, false);
  if (at) await ready(page, phone, at);
}
async function ready(page: Page, phone: MadeUpPhone, at: Given) {
  await phone.give(at);
  await expect(shutter(page)).not.toHaveAttribute('aria-disabled');
}
/** One photo at the camera view, and the question under it. */
async function shoot(page: Page, lang: Lang) {
  await shutter(page).click();
  await expect(title(page)).toHaveText(SPEC[lang].which, { timeout: 30_000 });
  await expect(whichLine(page)).not.toHaveText(say(lang, 'which.looking'), { timeout: 30_000 });
}
/** The post camera on /capture, or from the sheet's "Add a photo": one photo, and back to the sheet. */
async function photoOnPage(page: Page, phone: MadeUpPhone, at: Given, leave = () => page.getByTestId('cam-done').click()) {
  await page.getByTestId('cam-open').last().click({ timeout: 30_000 }); // The page's own lies under the sheet.
  await phone.give(at); // The camera opens once there is one.
  await expect(page.getByTestId('cam-shutter')).not.toHaveAttribute('aria-disabled');
  await page.getByTestId('cam-shutter').click();
  await leave();
  await expect(sheet(page)).toBeVisible({ timeout: 30_000 });
}
async function posted(page: Page, lang: Lang) {
  await send(page).click();
  await expect(title(page)).toHaveText(SPEC[lang].posted, { timeout: 45_000 });
}

/** In the Join sheet that is open. */
async function signInByCode(page: Page, who: E2eAccount) {
  await page.getByTestId('join-way-email').click({ timeout: 30_000 });
  await page.getByTestId('join-address-input').fill(who.detail);
  const since = Date.now();
  await page.getByTestId('join-send').click();
  await expect(page.getByTestId('join-code-input')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('join-code-input').fill((await readOutbox(who.detail, { since })).code!);
  await expect(page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 45_000 });
}
/** Another member signs in in this browser, as in another tab: this page does not hear of it. */
const signsIn = (page: Page, who: E2eAccount) => page.context().addCookies([{ ...who.cookie, url: origin() }]);
/** Under whose name a post would stand cannot be asked, until the name `comes`. */
async function noName(page: Page) {
  let there = false;
  await page.route('**/api/auth/account', (route) => (there ? route.continue() : route.abort('connectionreset')));
  return { comes: () => void (there = true) };
}
/** The reader turns to another tab and comes back; the page hears of it as of the browser. */
const away = (page: Page) =>
  page.evaluate(() => {
    for (const hidden of [true, false]) {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });

/** What this page sends to the address of posts, in order. */
function tries(page: Page): Request[] {
  const all: Request[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/posts') all.push(r);
  });
  return all;
}
interface TriedPost {
  key: string;
  page: { kind: string; id?: string };
  photos: { photoId: string; pinHere?: true; position: { lat: number; lng: number; accuracy: number; at: number }; takenAt: number }[];
}
const bodyOf = (request: Request | undefined) => request!.postDataJSON() as TriedPost;

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(400); // a sheet's rise
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/* ───────────── in both languages ───────────── */

for (const lang of LANGS) {
  const w = SPEC[lang];

  test(`the camera view, a photo, the work it stands at: a post on that work’s page (${lang})`, async ({ page }) => {
    const site = alone.pop()!;
    const at = beside(site, 40);
    const who = await memberOn(page, lang);
    const phone = await madeUpPhone(page);
    const sent = tries(page);
    /** The other requests that name the spot. */
    const leaks: string[] = [];
    const spot = new RegExp(`${at.lat.toFixed(3)}|${at.lng.toFixed(3)}`);
    page.on('request', (r) => {
      if (new URL(r.url()).pathname !== '/api/posts' && spot.test(`${r.url()} ${r.postData() ?? ''}`)) leaks.push(r.url());
    });

    // Before the camera: what a photo needs and what becomes of the position (C10); nothing is asked for yet.
    await toStart(page);
    for (const one of [w.rule, w.sent, w.live]) await expect(page.getByTestId('camera-start-rules')).toContainText(one);
    await expect(pane(page)).not.toContainText(STAYS);
    expect(await phone.now()).toEqual({ asked: 0, cameras: 0, watching: 0, light: false });
    await shot(page, `${lang}-01-start`);

    // The view is there without a position; the shutter waits for one, and says so.
    await page.getByTestId('camera-start-button').click();
    await expect(pane(page)).toHaveAttribute('data-phase', 'on');
    await expect(line(page)).toHaveText(say(lang, 'camera.looking'), { timeout: 30_000 });
    await expect(shutter(page)).toHaveAttribute('aria-disabled', 'true');
    await shot(page, `${lang}-02-waits`);
    await phone.give(at);
    await expect(line(page)).toBeEmpty();

    // The question, with the work the phone stands at on top. Nothing is chosen for the member.
    await shoot(page, lang);
    await resting(phone);
    await expect(sheet(page)).not.toContainText(STAYS);
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await expect(near(page)).toHaveCount(1);
    await expect(near(page)).toHaveAttribute('data-page', `work:${site.id}`);
    await expect(near(page)).toContainText(say(lang, 'which.distance.m', { n: 40 }));
    await expect(page.getByTestId('which-none')).toHaveText(w.none);
    await expect(sheet(page).locator('[aria-pressed="true"], [aria-current], [aria-selected="true"], :checked')).toHaveCount(0);
    await shot(page, `${lang}-03-which`);
    await near(page).click();

    await expect(postFor(page)).toHaveAttribute('data-page', `work:${site.id}`);
    await expect(rows(page)).toHaveCount(1);
    await words(page).fill('e2e কাজটি এখানেই');
    await shot(page, `${lang}-04-sheet`);
    await posted(page, lang);
    await shot(page, `${lang}-05-posted`);

    expect(await postsOf(who)).toEqual([{ page: `work:${site.id}`, state: 'public', photos: 1, body: 'e2e কাজটি এখানেই' }]);
    expect(await waiting(who), 'nothing waits: nobody answered or pinned').toEqual([]);
    const [photo] = bodyOf(sent[0]).photos;
    expect(photo).toMatchObject({ position: { lat: at.lat, lng: at.lng, accuracy: 12 } });
    expect(Math.abs(photo!.takenAt - photo!.position.at), 'the position is of that moment').toBeLessThan(60_000);
    expect(leaks, 'the spot is in no other request').toEqual([]);

    // Closed: the camera view is as before, with nothing left of the post.
    await page.getByTestId('post-done').click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(shutter(page)).toBeFocused();
    await expect(page.getByTestId('shot-finish')).toHaveCount(0);
    await resting(phone, false);
  });

  test(`“None of these”: the post is on the page of the union the photo was taken in (${lang})`, async ({ page }) => {
    const spot = empty.pop()!;
    const who = await memberOn(page, lang);
    const phone = await madeUpPhone(page);
    const sent = tries(page);
    await toPane(page, phone, beside(spot, 0));
    await shoot(page, lang);
    await expect(whichLine(page)).toHaveText(say(lang, 'which.nothing'));
    await expect(near(page)).toHaveCount(0);
    await expect(page.getByTestId('which-none')).toHaveText(w.none);
    await shot(page, `${lang}-06-nothing-near`);
    await page.getByTestId('which-none').click();

    // Only the server knows which union that is; the sheet says so in words, and asks nothing of a site.
    await expect(postFor(page)).toHaveAttribute('data-page', 'here:');
    await expect(postFor(page)).toContainText(say(lang, 'here.name'));
    const [needs, has] = await postFor(page).locator('span').evaluate((name) => [name.scrollHeight, name.clientHeight]);
    expect(needs, 'and in full: it is cut after two lines').toBeLessThanOrEqual(has! + 1);
    await expect(page.getByTestId('pin-here')).toHaveCount(0);
    await expect(page.getByTestId('site-ask')).toHaveCount(0);
    await shot(page, `${lang}-07-here`);
    if (lang === 'en') {
      // Without the photo nobody knows the place: “Post” waits, words or not.
      await words(page).fill('e2e');
      await page.getByTestId('photo-remove').click();
      await expect(page.getByTestId('post-over')).toHaveText(say(lang, 'here.needsPhoto'));
      await expect(send(page)).toBeDisabled();
      await page.getByTestId('photo-add').click();
      await photoOnPage(page, phone, beside(spot, 0));
      await expect(page.getByTestId('post-over')).toBeEmpty();
    }
    await posted(page, lang);
    expect(bodyOf(sent[0]).page).toEqual({ kind: 'here' });
    expect(await postsOf(who)).toMatchObject([{ page: `place:${spot.union}`, state: 'public', photos: 1 }]);

    // "See it" leads to the post, which names the union.
    const [union] = await e2eDb()<{ bn: string; en: string }[]>`select name_bn as bn, name_en as en from pub.place where place_id = ${spot.union}`;
    await page.getByTestId('post-see').click();
    await page.waitForURL(/\/p\//, { timeout: 45_000 });
    await expect(page.locator('main')).toContainText(union![lang], { timeout: 30_000 });
  });

  test(`“Pin it here”: not at 60 m; at 20 m it says first what a moderator does, and one pin waits (${lang})`, async ({ page }) => {
    const work = unplaced.pop()!;
    const spot = empty.at(-1)!;
    const who = await memberOn(page, lang);
    const phone = await madeUpPhone(page);
    const sent = tries(page);
    await page.goto(`/capture?work=${work}`);
    await photoOnPage(page, phone, beside(spot, 0, { accuracy: 60 }));
    await expect(pinSwitch(page)).toBeDisabled({ timeout: 30_000 });
    await expect(page.getByTestId('pin-here')).toContainText(w.pin);
    await expect(page.getByTestId('pin-here-spot')).toHaveText(say(lang, 'pin.rough', { m: 60 }));
    await expect(page.getByTestId('pin-here')).not.toContainText(w.pinThen);
    await shot(page, `${lang}-08-pin-rough`);

    // A second photo, a better position: the pin can be ticked, says what happens then, and nobody ticked it.
    await page.getByTestId('photo-add').click();
    await photoOnPage(page, phone, beside(spot, 0, { accuracy: 19.6 }));
    await expect(pinSwitch(page)).toBeEnabled();
    await expect(pinSwitch(page)).not.toBeChecked();
    await expect(page.getByTestId('pin-here-then')).toHaveText(w.pinThen);
    await expect(page.getByTestId('pin-here-spot')).toHaveText(say(lang, 'pin.spot.nth', { n: 2, m: 20 }));
    await pinSwitch(page).check();
    await shot(page, `${lang}-09-pin`);
    await posted(page, lang);
    await expect(page.getByTestId('post-sent-pin')).toHaveText(say(lang, 'sent.pin.waits'));
    await shot(page, `${lang}-10-pin-waits`);

    // It belongs to the photo it was ticked for, and waits. The post stands, and draws nothing on the map.
    expect(bodyOf(sent[0]).photos.map((photo) => photo.pinHere)).toEqual([undefined, true]);
    expect(await postsOf(who)).toMatchObject([{ page: `work:${work}`, state: 'public', photos: 2 }]);
    const pins = await waiting(who);
    expect(pins).toMatchObject([{ kind: 'pin', record_id: work, status: 'pending', answer: null }]);
    expect([pins[0]!.lat, pins[0]!.lng, pins[0]!.accuracy_m]).toEqual([expect.closeTo(spot.lat, 4), expect.closeTo(spot.lng, 4), expect.closeTo(19.6, 1)]);
    expect(await e2eDb()`select 1 from app.citizen_place where record_id = ${work}`, 'the work is not drawn').toHaveLength(0);
  });

  test(`near a site: “Is this the site?”, and only the member’s own answer goes, to wait for a moderator (${lang})`, async ({ page }) => {
    const site = alone.pop()!;
    const who = await memberOn(page, lang);
    const phone = await madeUpPhone(page);
    await toPane(page, phone, beside(site, 60));
    await shoot(page, lang);
    await near(page).click();
    const ask = page.getByTestId('site-ask');
    await expect(ask).toContainText(say(lang, 'site.question'));
    await expect(ask.locator('[aria-pressed="true"]')).toHaveCount(0);
    await expect(page.getByTestId('pin-here')).toHaveCount(0);
    // The same again takes it back; another one takes its place.
    await page.getByTestId('site-no').click();
    await page.getByTestId('site-no').click();
    await expect(ask.locator('[aria-pressed="true"]')).toHaveCount(0);
    await page.getByTestId('site-not_sure').click();
    await page.getByTestId('site-yes').click();
    await expect(ask.locator('[aria-pressed="true"]')).toHaveText(say(lang, 'site.yes'));
    await shot(page, `${lang}-11-site`);
    await posted(page, lang);
    await expect(page.getByTestId('post-sent-site')).toHaveText(say(lang, 'sent.site.waits'));

    expect(await postsOf(who)).toMatchObject([{ page: `work:${site.id}`, state: 'public', photos: 1 }]);
    const [answer, ...others] = await waiting(who);
    expect(others).toEqual([]);
    expect(answer).toMatchObject({ kind: 'confirm', record_id: site.id, status: 'pending', answer: 'yes', lng: null, lat: null });
    const { sites } = (await (await page.request.get(`/api/capture/work?id=${site.id}`, { headers: { 'sec-fetch-site': 'same-origin' } })).json()) as { sites: { key: string }[] };
    expect(sites.map((one) => one.key)).toContain(answer!.place_key);
    expect(await e2eDb()`select 1 from app.site_photo_vote where record_id = ${site.id}`, 'the photo is no answer').toHaveLength(0);
  });
}

/* ───────────── which work ───────────── */

test('many works near: all that lie within 300 m, the nearest first, five until more are asked for', async ({ page }) => {
  const site = crowded.pop()!;
  await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  await toPane(page, phone, beside(site, 0));
  await shoot(page, 'en');
  const around = await e2eDb()<{ id: string; m: number }[]>`
    select w.anchor_record_id as id, min(st_distance(p.geom::geography, st_setsrid(st_makepoint(${site.lng}, ${site.lat}), 4326)::geography))::float as m
      from pub.work_place p join pub.work w using (work_id)
     where p.precision = 1 and w.stage is distinct from 'cancelled' and st_dwithin(p.geom, st_setsrid(st_makepoint(${site.lng}, ${site.lat}), 4326), 0.005)
     group by 1 order by 2`;
  const within = (metres: number) => around.filter((one) => one.m <= metres).map((one) => `work:${one.id}`);
  await expect(near(page)).toHaveCount(5);
  await expect(near(page).first()).toContainText(say('en', 'which.distance.near'));
  // Several share a name: the source's own title is under it.
  const top = (await near(page).first().getAttribute('data-page'))!.slice('work:'.length);
  const [record] = await e2eDb()<{ title: string }[]>`select coalesce(title_en, title_bn) as title from pub.work where anchor_record_id = ${top}`;
  await expect(near(page).first()).toContainText(record!.title.replace(/\s+/g, ' ').trim().slice(0, 40));
  await shot(page, 'en-12-many');
  await page.getByTestId('which-more').click();
  const shown = await near(page).evaluateAll((all) => all.map((one) => one.getAttribute('data-page')!));
  expect(shown.length).toBeGreaterThan(5);
  expect(shown).toEqual(expect.arrayContaining(within(297)));
  for (const one of shown) expect(within(303)).toContain(one);
  const metres = shown.map((one) => around.find((other) => `work:${other.id}` === one)!.m);
  for (const [i, m] of metres.entries()) if (i > 0) expect(m, 'nearest first, to 10 m').toBeGreaterThan(metres[i - 1]! - 10.5);
  await expect(page.getByTestId('which-more')).toHaveCount(0);
});

test('the focus stays in the sheet: on its title after a work was chosen, or none, and after “Another page”', async ({ page }) => {
  const site = alone.pop()!;
  await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  await toPane(page, phone, beside(site, 40));
  await shoot(page, 'en');
  await expect(title(page)).toBeFocused();
  const found = page.getByTestId('post-found').first();
  for (const choose of [near(page), page.getByTestId('which-none'), found]) {
    if (choose === found) await page.getByTestId('post-search').fill(unplaced.at(-1)!);
    await choose.focus({ timeout: 30_000 });
    await page.keyboard.press('Enter');
    await expect(postFor(page)).toBeVisible();
    await expect(title(page)).toHaveText(say('en', 'post.button'));
    await expect(title(page)).toBeFocused();
    await page.getByTestId('post-another').focus();
    await page.keyboard.press('Enter');
    await expect(title(page)).toHaveText(SPEC.en.which);
    await expect(title(page)).toBeFocused();
  }
});

test('a rough position still makes a post: no work is offered by it, and one is found by the search', async ({ page }) => {
  const site = alone.pop()!;
  const who = await memberOn(page, 'bn');
  const phone = await madeUpPhone(page);
  await toPane(page, phone, beside(site, 0, { accuracy: 300 }));
  await shoot(page, 'bn');
  await expect(whichLine(page)).toHaveText(say('bn', 'which.rough', { distance: fill(composeBn['camera.m'], 'bn', { n: 300 }) }));
  await expect(near(page)).toHaveCount(0);
  await shot(page, 'bn-13-rough');

  // Nothing found: the photo stays, and another search goes on.
  await page.getByTestId('post-search').fill('zzqqxxyy');
  await expect(page.getByTestId('post-none')).toHaveText(say('bn', 'which.notFound', { q: 'zzqqxxyy' }), { timeout: 30_000 });
  await expect(sheet(page).getByRole('img', { name: say('bn', 'which.photo') })).toBeVisible();
  await page.getByTestId('post-search').fill('কাপাসিয়া সড়ক');
  const found = page.getByTestId('post-found').first();
  await expect(found).toBeVisible({ timeout: 30_000 });
  const chosen = (await found.getAttribute('data-page'))!;
  expect(chosen, 'works alone are found').toMatch(/^work:/);
  await found.click();
  await expect(postFor(page)).toHaveAttribute('data-page', chosen);
  await expect(rows(page)).toHaveCount(1);
  await posted(page, 'bn');
  expect(await postsOf(who)).toMatchObject([{ page: chosen, state: 'public', photos: 1 }]);
});

test('from a page’s own “Post” nobody is asked which work', async ({ page }) => {
  const site = alone.pop()!;
  const who = await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  await page.goto(`/w/${site.id}`);
  await page.getByTestId('post-button').first().click();
  await page.getByTestId('photo-add').click({ timeout: 30_000 });
  await photoOnPage(page, phone, beside(site, 10));
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByTestId('which-line')).toHaveCount(0);
  await expect(postFor(page)).toHaveAttribute('data-page', `work:${site.id}`);
  await posted(page, 'en');
  expect(await postsOf(who)).toMatchObject([{ page: `work:${site.id}`, photos: 1 }]);
});

test('“Help find”, “Add a photo”: the live camera, for that work, and nobody is asked which', async ({ page }) => {
  // The union of capture.spec.ts, whose list holds this one.
  const [spot] = await e2eDb()<Spot[]>`select st_x(p) as lng, st_y(p) as lat, 'UN-3369' as "union" from (select st_pointonsurface(geom) as p from pub.place where place_id = 'UN-3369') x`;
  const who = await memberOn(page, 'bn');
  const phone = await madeUpPhone(page);
  await page.goto('/');
  await mapReady(page);
  await page.getByTestId('near-me').click();
  await resting({ now: async () => ({ ...(await phone.now()), light: true }) } as MadeUpPhone, false);
  await phone.give(beside(spot!, 0));
  await page.getByTestId('live-find').click({ timeout: 30_000 });
  const item = page.getByTestId('findit-item').first();
  await expect(item).toBeVisible({ timeout: 30_000 });
  const rid = (await item.getAttribute('data-rid'))!;
  await item.getByTestId('findit-photo').click();
  await expect(page).toHaveURL(new RegExp(`/capture\\?work=${rid}$`), { timeout: 45_000 });
  await expect(page.getByTestId('photo-post-for')).toBeVisible();
  const card = page.getByTestId('cam-card');
  for (const one of [SPEC.bn.rule, SPEC.bn.sent, SPEC.bn.live]) await expect(card).toContainText(one, { timeout: 30_000 });
  await expect(page.locator('main')).not.toContainText(STAYS);
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await shot(page, 'bn-14-capture');
  await photoOnPage(page, phone, beside(spot!, 0));
  await expect(postFor(page)).toHaveAttribute('data-page', `work:${rid}`);
  await expect(page.getByTestId('which-line')).toHaveCount(0);
  await posted(page, 'bn');
  expect(await postsOf(who)).toMatchObject([{ page: `work:${rid}`, photos: 1 }]);
});

for (const [way, leave] of [
  ['“Done”', (page: Page) => page.getByTestId('cam-done').click()],
  ['X', (page: Page) => page.getByTestId('cam-close').click()],
  ['Escape', (page: Page) => page.keyboard.press('Escape')],
  ['Android’s Back', (page: Page) => page.getByTestId('cam-sheet').dispatchEvent('cancel')],
] as const) {
  test(`${way} before the phone has made the photo: the camera closes with it in the post`, async ({ page }) => {
    // On a slow phone a picture takes a second or two.
    await page.addInitScript(() => {
      const { toBlob } = HTMLCanvasElement.prototype;
      HTMLCanvasElement.prototype.toBlob = function (made, ...how) {
        toBlob.call(this, (picture) => setTimeout(() => made(picture), 1500), ...how);
      };
    });
    await memberOn(page, 'bn');
    const phone = await madeUpPhone(page);
    const site = alone.pop()!;
    await page.goto(`/capture?work=${site.id}`);
    await photoOnPage(page, phone, beside(site, 10), () => leave(page));
    await expect(rows(page)).toHaveCount(1);

    // In the sheet: "Post" is under the finger as soon as the camera has gone.
    await page.goto(`/w/${site.id}`);
    await page.getByTestId('post-button').first().click();
    await page.getByTestId('photo-add').click({ timeout: 30_000 });
    await photoOnPage(page, phone, beside(site, 10), () => leave(page));
    await expect(page.getByTestId('cam-sheet')).toHaveCount(0);
    expect(await rows(page).count()).toBe(1);
  });
}

/* ───────────── the pin and the answer ───────────── */

test('another work after the pin was ticked: the pin is off, and none is sent', async ({ page }) => {
  const [first, site] = [unplaced.pop()!, alone.pop()!];
  const who = await memberOn(page, 'bn');
  const phone = await madeUpPhone(page);
  const sent = tries(page);
  await page.goto(`/capture?work=${first}`);
  await photoOnPage(page, phone, beside(site, 30));
  await pinSwitch(page).check({ timeout: 30_000 });
  await page.getByTestId('post-another').click();
  await expect(title(page)).toHaveText(SPEC.bn.which);
  await near(page).click({ timeout: 30_000 });
  await expect(postFor(page)).toHaveAttribute('data-page', `work:${site.id}`);
  await expect(page.getByTestId('site-ask')).toBeVisible();
  await expect(rows(page), 'the photo is still there').toHaveCount(1);
  await posted(page, 'bn');
  await expect(page.getByTestId('post-sent-pin')).toHaveCount(0);
  expect(bodyOf(sent[0])).toMatchObject({ page: { id: site.id }, photos: [{ position: { accuracy: 12 } }] });
  expect(bodyOf(sent[0]).photos[0]).not.toHaveProperty('pinHere');
  expect(await waiting(who)).toEqual([]);
});

test('two photos at two spots: “Pin it here” means where the last one was taken, and says which one that is', async ({ page }) => {
  const [work, spot] = [unplaced.pop()!, empty.at(-1)!];
  const who = await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  await page.goto(`/capture?work=${work}`);
  await photoOnPage(page, phone, beside(spot, 0, { accuracy: 8 }));
  await expect(page.getByTestId('pin-here-spot')).toHaveText(say('en', 'pin.spot', { m: 8 }), { timeout: 30_000 });
  // 900 m on, and not as good: there can be another work at the first spot.
  await page.getByTestId('photo-add').click();
  await photoOnPage(page, phone, beside(spot, 900, { accuracy: 24 }));
  await expect(page.getByTestId('pin-here-spot')).toHaveText(say('en', 'pin.spot.nth', { n: 2, m: 24 }));
  await pinSwitch(page).check();
  // Ticked, it stays there, whatever comes later.
  await page.getByTestId('photo-add').click();
  await photoOnPage(page, phone, beside(spot, 1_500, { accuracy: 5 }));
  await expect(pinSwitch(page)).toBeChecked();
  await expect(page.getByTestId('pin-here-spot')).toHaveText(say('en', 'pin.spot.nth', { n: 2, m: 24 }));
  await posted(page, 'en');
  const pins = await waiting(who);
  expect(pins).toMatchObject([{ kind: 'pin', record_id: work }]);
  expect(pins[0]!.lat).toBeCloseTo(beside(spot, 900).lat, 4);
});

test('the pin is not taken: the post stands, and a line says so', async ({ page }) => {
  const work = unplaced.pop()!;
  const who = await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  // As many waiting ones as a device may have: the next pin is one too many (src/lib/contrib/rules.ts).
  await page.route('**/api/posts', async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, json: { ...((await answer.json()) as object), pinOffered: false } });
  });
  await page.goto(`/capture?work=${work}`);
  await photoOnPage(page, phone, beside(empty.at(-1)!, 0));
  await pinSwitch(page).check({ timeout: 30_000 });
  await posted(page, 'en');
  await expect(page.getByTestId('post-sent-pin')).toHaveText(say('en', 'sent.pin.notTaken'));
  expect(await postsOf(who)).toMatchObject([{ page: `work:${work}`, state: 'public' }]);
});

test('the answer to a post is lost: “Try again” sends the same one, and nothing is said of a pin nobody knows of', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the lost answer
  const work = unplaced.pop()!;
  const who = await memberOn(page, 'bn');
  const phone = await madeUpPhone(page);
  const sent = tries(page);
  let lost = 0;
  await page.route('**/api/posts', async (route) => {
    if (lost++ > 0) return route.continue();
    await route.fetch(); // It arrived, and its answer does not.
    return route.abort('connectionreset');
  });
  await page.goto(`/capture?work=${work}`);
  await photoOnPage(page, phone, beside(empty.at(-1)!, 0));
  await pinSwitch(page).check({ timeout: 30_000 });
  await words(page).fill('e2e দুইবার');
  await send(page).click();
  await expect(page.getByTestId('post-problem')).toHaveText(say('bn', 'sheet.network'), { timeout: 30_000 });
  await expect(pinSwitch(page), 'everything is still there').toBeChecked();
  await posted(page, 'bn');
  await expect(page.getByTestId('post-sent-pin')).toHaveCount(0);
  expect(sent).toHaveLength(2);
  expect(sent[1]!.postData()).toBe(sent[0]!.postData());
  expect(await postsOf(who)).toMatchObject([{ page: `work:${work}`, body: 'e2e দুইবার' }]);
  expect(await waiting(who)).toMatchObject([{ kind: 'pin', record_id: work }]);
});

test('the answer about the site does not get through: the post stands, and a line says so', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the refusal
  const site = alone.pop()!;
  const who = await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  await page.route('**/api/contrib', (route) => route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'too_many' }) }));
  await toPane(page, phone, beside(site, 60));
  await shoot(page, 'en');
  await near(page).click();
  await page.getByTestId('site-yes').click();
  await posted(page, 'en');
  await expect(page.getByTestId('post-sent-site')).toHaveText(say('en', 'sent.site.failed'));
  await shot(page, 'en-15-answer-failed');
  expect(await postsOf(who)).toMatchObject([{ page: `work:${site.id}`, state: 'public', photos: 1 }]);
  expect(await waiting(who)).toEqual([]);
});

test('the answer about the site arrives, and nobody hears of it: a line says that this is not known, and not that it was not sent', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the lost answer
  const site = alone.pop()!;
  const who = await memberOn(page, 'bn');
  const phone = await madeUpPhone(page);
  await page.route('**/api/contrib', async (route) => {
    await route.fetch();
    await route.abort('connectionreset');
  });
  await toPane(page, phone, beside(site, 60));
  await shoot(page, 'bn');
  await near(page).click();
  await page.getByTestId('site-yes').click();
  await posted(page, 'bn');
  await expect(page.getByTestId('post-sent-site')).toHaveText(say('bn', 'sent.site.unheard'));
  await shot(page, 'bn-24-answer-unheard');
  expect(await waiting(who)).toMatchObject([{ kind: 'confirm', record_id: site.id, answer: 'yes' }]);
});

test('another member signs in between the post and the answer about the site: the answer is stored under nobody', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the refusal
  const site = alone.pop()!;
  const who = await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  let go = () => {};
  const held = new Promise<void>((resolve) => (go = resolve));
  await page.route('**/api/posts', async (route) => {
    const answer = await route.fetch();
    await held;
    await route.fulfill({ response: answer });
  });
  await toPane(page, phone, beside(site, 60));
  await shoot(page, 'en');
  await near(page).click();
  await page.getByTestId('site-yes').click();
  await send(page).click();
  await expect.poll(async () => (await postsOf(who)).length, { timeout: 30_000 }).toBe(1);
  await signsIn(page, await account());
  go();
  await expect(page.getByTestId('post-sent-site')).toHaveText(say('en', 'sent.site.failed'), { timeout: 45_000 });
  expect(await e2eDb()`select 1 from app.contribution where record_id = ${site.id}`).toHaveLength(0);
});

/* ───────────── whose photo it is ───────────── */

for (const where of ['the camera view', '/capture', 'a work’s page'] as const) {
  test(`taken at ${where} while the member’s name was not to be had: whoever signs in next does not find it`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the name does not come
    const site = alone.pop()!;
    await memberOn(page, 'en');
    const phone = await madeUpPhone(page);
    const name = await noName(page);
    if (where === 'the camera view') {
      await toPane(page, phone, beside(site, 40));
      await shoot(page, 'en');
    } else if (where === '/capture') {
      await page.goto('/capture');
      await photoOnPage(page, phone, beside(site, 40));
    } else {
      await page.goto(`/w/${site.id}`);
      await page.getByTestId('post-button').first().click({ timeout: 30_000 });
      await page.getByTestId('photo-add').click({ timeout: 30_000 });
      await photoOnPage(page, phone, beside(site, 40));
      await expect(rows(page)).toHaveCount(1);
    }
    await page.getByTestId('post-close').click();
    await expect(sheet(page)).toHaveCount(0);
    if (where !== 'a work’s page') await expect(page.getByTestId('shot-finish')).toBeVisible();

    const other = await account();
    await signsIn(page, other);
    name.comes();
    await away(page);
    if (where === 'a work’s page') {
      await page.getByTestId('post-button').first().click();
      await expect(page.getByTestId('post-name-line')).toContainText(other.displayName!, { timeout: 30_000 });
      await expect(page.getByTestId('post-photos')).toContainText(say('en', 'photo.gone.another'));
      await expect(rows(page)).toHaveCount(0);
    } else {
      await expect(page.getByTestId('shot-finish')).toHaveCount(0, { timeout: 30_000 });
    }
  });
}

test('taken while the member’s name was not to be had: it is theirs, and is posted once the name is there', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the name does not come
  const site = alone.pop()!;
  const who = await memberOn(page, 'bn');
  const phone = await madeUpPhone(page);
  const name = await noName(page);
  await toPane(page, phone, beside(site, 40));
  await shoot(page, 'bn');
  await near(page).click();
  await expect(page.getByTestId('post-problem')).toHaveText(say('bn', 'sheet.nameless'), { timeout: 30_000 });
  await expect(rows(page)).toHaveCount(1);
  name.comes();
  await send(page).click(); // "Try again": the name is asked for once more
  await expect(page.getByTestId('post-name-line')).toContainText(who.displayName!, { timeout: 30_000 });
  await expect(rows(page)).toHaveCount(1);
  await posted(page, 'bn');
  expect(await postsOf(who)).toMatchObject([{ page: `work:${site.id}`, photos: 1 }]);
});

for (const where of ['the camera view', '/capture'] as const) {
  test(`somebody else is signed in, and it cannot be heard who: no photo is taken at ${where} before that`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the refusal, and the name
    const site = alone.pop()!;
    const first = await memberOn(page, 'en');
    const phone = await madeUpPhone(page);
    if (where === '/capture') {
      await page.goto('/capture');
      await photoOnPage(page, phone, beside(site, 40));
    } else {
      await toPane(page, phone, beside(site, 40));
      await shoot(page, 'en');
    }
    await near(page).click();
    await expect(page.getByTestId('post-name-line')).toContainText(first.displayName!, { timeout: 30_000 });
    const name = await noName(page);
    const other = await account();
    await signsIn(page, other);
    await send(page).click(); // The server says that this photo is another member's.
    await expect(page.getByTestId('post-problem')).toHaveText(say('en', 'sheet.nameless'), { timeout: 30_000 });
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByTestId('photo-add')).toBeDisabled();
    await page.getByTestId('post-close').click();
    await expect(sheet(page)).toHaveCount(0);

    if (where === '/capture') {
      const card = page.getByTestId('photo-post-nameless');
      await expect(card).toContainText(say('en', 'sheet.nameless'), { timeout: 30_000 });
      await expect(page.getByTestId('cam-open')).toHaveCount(0);
      name.comes();
      await card.getByRole('button').click();
      await photoOnPage(page, phone, beside(site, 40));
    } else {
      await phone.give(beside(site, 40));
      await expect(line(page)).toHaveText(say('en', 'sheet.nameless'), { timeout: 30_000 });
      await expect(shutter(page)).toHaveAttribute('aria-disabled', 'true');
      name.comes();
      await page.getByTestId('shot-again').click();
      await ready(page, phone, beside(site, 40));
      await expect(line(page)).toBeEmpty();
      await shoot(page, 'en');
    }
    await near(page).click();
    await expect(page.getByTestId('post-name-line')).toContainText(other.displayName!, { timeout: 30_000 });
    await posted(page, 'en');
    expect(await postsOf(first)).toEqual([]);
    expect(await postsOf(other)).toMatchObject([{ page: `work:${site.id}`, photos: 1 }]);
  });
}

/* ───────────── the shutter ───────────── */

for (const [width, height, letters] of [[360, 740, 125], [360, 560, 100], [320, 568, 100]] as const) {
  test(`the first card can be read from its heading to its last button at ${width}×${height}, with letters of ${letters} %`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const lang of LANGS) {
      await memberOn(page, lang);
      await toStart(page);
      await page.evaluate((size) => void (document.documentElement.style.fontSize = `${size}%`), letters);
      const ends = () =>
        page.getByTestId('camera-start').evaluate((card) => {
          const pane = card.closest('.dm-pane-scroll')!;
          const bar = document.querySelector('[data-pane-rail]')!.getBoundingClientRect();
          pane.scrollTop = 0;
          const above = card.querySelector('h2')!.getBoundingClientRect().top - pane.getBoundingClientRect().top;
          pane.scrollTop = pane.scrollHeight;
          const below = bar.top - [...card.querySelectorAll('button')].at(-1)!.getBoundingClientRect().bottom;
          return Math.round(Math.min(above, below));
        });
      await expect.poll(ends, `${lang}: the heading under the top edge, the button over the bar`).toBeGreaterThanOrEqual(0);
    }
  });
}

test('the shutter waits for a position that will do, and says for what', async ({ page }) => {
  const spot = empty.at(-1)!;
  await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  await page.clock.install();
  await toPane(page, phone);
  const waits = async (key: Parameters<typeof say>[1], values?: Record<string, string | number>) => {
    await expect(line(page)).toHaveText(say('en', key, values));
    await expect(shutter(page)).toHaveAttribute('aria-disabled', 'true');
    await shutter(page).click({ force: true });
    await expect(page.locator('dialog'), 'a tap does nothing').toHaveCount(0);
  };
  await waits('camera.looking');
  // The help tells what becomes of a photo and its position, and no longer that the position stays here.
  await page.getByTestId('camera-help').click();
  await expect(page.getByTestId('camera-help-dialog')).toContainText(fill(cameraEn['help.posts'], 'en'));
  await expect(page.getByTestId('camera-help-dialog')).not.toContainText(STAYS);
  await page.getByTestId('camera-help-close').click();

  // Said no to: a line, and "Try again" asks the phone anew.
  await phone.refuse(1);
  await waits('camera.no.refused');
  await shot(page, 'en-17-refused');
  const { asked } = await phone.now();
  await page.getByTestId('shot-again').click();
  await expect.poll(async () => (await phone.now()).asked).toBe(asked + 1);
  await phone.give(beside(spot, 0, { accuracy: 5_400 }));
  await expect(page.getByTestId('shot-again')).toHaveCount(0);
  await waits('camera.wait.rough', { distance: '5.4 km', limit: '5 km' });
  await shot(page, 'en-16-waits-rough');
  await ready(page, phone, beside(spot, 0));
  await expect(line(page)).toBeEmpty();

  // A minute later that position says nothing of this moment.
  await page.clock.fastForward(61_000);
  await waits('camera.wait.old', { n: 60 });
  await ready(page, phone, beside(spot, 0));
  await shoot(page, 'en');
});

test('closed before it was posted: the photo waits at the shutter, and the next one joins it', async ({ page }) => {
  const site = alone.pop()!;
  const who = await memberOn(page, 'bn');
  const phone = await madeUpPhone(page);
  await toPane(page, phone, beside(site, 40));
  await shoot(page, 'bn');
  await near(page).click();
  await page.getByTestId('site-yes').click();
  await words(page).fill('e2e পরে');
  await page.getByTestId('post-close').click();
  await expect(sheet(page)).toHaveCount(0);
  const finish = page.getByTestId('shot-finish');
  await expect(finish).toContainText(say('bn', 'shot.finish'));
  await shot(page, 'bn-18-finish');
  await resting(phone, false);

  await ready(page, phone, beside(site, 900));
  await shutter(page).click();
  // The work is known by now: the second photo is in the same post. The answer given at the site stays in sight, also from afar.
  await expect(postFor(page)).toHaveAttribute('data-page', `work:${site.id}`);
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByTestId('site-yes')).toHaveAttribute('aria-pressed', 'true');
  // Back, and Escape too, close the sheet and leave the camera view as it is.
  await page.goBack();
  await expect(sheet(page)).toHaveCount(0);
  await expect(pane(page)).toBeVisible();
  await finish.click();
  await expect(sheet(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect(pane(page)).toBeVisible();
  await finish.click();
  await expect(rows(page)).toHaveCount(2);
  await expect(words(page)).toHaveValue('e2e পরে');
  await posted(page, 'bn');
  expect(await postsOf(who)).toEqual([{ page: `work:${site.id}`, state: 'public', photos: 2, body: 'e2e পরে' }]);
  expect(await waiting(who)).toMatchObject([{ kind: 'confirm', record_id: site.id, answer: 'yes' }]);
});

for (const lang of LANGS) {
  test.describe(`inside another app, where no camera opens (${lang})`, () => {
    test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A135F; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/500.0.0.0;]' });
    test('one line says to open DeshMap in the phone’s own browser', async ({ page }) => {
      await memberOn(page, lang);
      const phone = await madeUpPhone(page);
      await toStart(page);
      await phone.camera('NotAllowedError');
      await page.getByTestId('camera-start-button').click();
      await expect(page.getByTestId('camera-refused')).toContainText(SPEC[lang].otherBrowser);
      await expect(pane(page)).not.toContainText(STAYS);
      await shot(page, `${lang}-19-other-app`);
    });
  });
}

/* ───────────── a visitor ───────────── */

test('a visitor at the shutter joins with a code: back at the camera, signed in, and no photo was taken', async ({ page }) => {
  const site = alone.pop()!;
  const who = await account({ way: 'email' });
  await read(page, 'bn');
  const phone = await madeUpPhone(page);
  const uploads: string[] = [];
  page.on('request', (r) => r.method() === 'POST' && new URL(r.url()).pathname.startsWith('/api/posts') && uploads.push(r.url()));
  await toPane(page, phone);
  await expect(line(page), 'the view needs no position').toBeEmpty();
  await shutter(page).click();
  await expect(page.getByTestId('join-lead')).toHaveText(SPEC.bn.lead, { timeout: 30_000 });
  await resting(phone);
  await shot(page, 'bn-20-join');
  await signInByCode(page, who);
  await expect(sheet(page)).toHaveCount(0);
  await resting(phone, false);
  await phone.give(beside(site, 40));
  await expect(line(page)).toHaveText(say('bn', 'shot.joined'), { timeout: 30_000 });
  expect(new URL(page.url()).searchParams.has('do')).toBe(false);
  expect(uploads).toEqual([]);
  await shoot(page, 'bn');
  await near(page).click();
  await posted(page, 'bn');
  expect(await postsOf(who)).toMatchObject([{ page: `work:${site.id}`, photos: 1 }]);
});

test('signed out meanwhile, a member at the shutter is told so, and signs in before the photo, not after it', async ({ page, context, allowProblems }) => {
  allowProblems.value = true; // 401
  const who = await memberOn(page, 'en', { way: 'email' });
  const phone = await madeUpPhone(page);
  await toStart(page);
  await context.clearCookies({ name: 'dm_session' });
  await page.getByTestId('camera-start-button').click();
  await expect(line(page)).toHaveText(say('en', 'sheet.signedOut'), { timeout: 30_000 });
  await expect(page.getByTestId('shot-sign-in')).toHaveText(say('en', 'sheet.signIn'));
  await phone.give(beside(empty.at(-1)!, 0));
  await shot(page, 'en-22-signed-out');
  await shutter(page).click();
  await expect(page.getByTestId('join-lead')).toHaveText(SPEC.en.lead, { timeout: 45_000 });
  await expect(page.getByTestId('shot-finish'), 'no photo was taken').toHaveCount(0);
  await signInByCode(page, who);
  await expect(line(page)).toHaveText(say('en', 'shot.joined'), { timeout: 45_000 });
  await shoot(page, 'en');
  await page.getByTestId('which-none').click();
  await posted(page, 'en');
  expect(await postsOf(who)).toMatchObject([{ photos: 1 }]);
});

test('signed out meanwhile on /capture: the camera’s card says so, and the photo that was taken is still there after signing in', async ({ page, context, allowProblems }) => {
  allowProblems.value = true; // 401
  const who = await memberOn(page, 'bn', { way: 'email' });
  const phone = await madeUpPhone(page);
  await page.goto('/capture');
  await photoOnPage(page, phone, beside(empty.at(-1)!, 0));
  await page.getByTestId('which-none').click();
  await expect(page.getByTestId('post-name-line')).toBeVisible();
  await page.getByTestId('post-close').click();
  await expect(page.getByTestId('shot-finish')).toBeVisible();
  await context.clearCookies({ name: 'dm_session' });
  await away(page);
  const card = page.getByTestId('photo-post-signed-out');
  await expect(card).toContainText(say('bn', 'sheet.signedOut'), { timeout: 30_000 });
  await expect(page.getByTestId('cam-open')).toHaveCount(0);
  await shot(page, 'bn-23-capture-signed-out');
  await card.getByRole('button').click();
  await signInByCode(page, who);
  await expect(sheet(page)).toBeVisible({ timeout: 45_000 });
  await expect(postFor(page)).toContainText(say('bn', 'here.name'));
  await expect(rows(page)).toHaveCount(1);
  await posted(page, 'bn');
  expect(await postsOf(who)).toMatchObject([{ photos: 1 }]);
});

test('a visitor at the shutter joins with Facebook: back at the camera view’s first card, with the button to go on', async ({ page, thirdParty }) => {
  const who = await account({ way: 'facebook' });
  await read(page, 'en');
  const phone = await madeUpPhone(page);
  await page.route(`${FAKE}/v27.0/dialog/oauth**`, (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set('fake_user', who.detail);
    return route.continue({ url: url.href });
  });
  await toPane(page, phone);
  await shutter(page).click();
  await page.getByTestId('join-facebook').click({ timeout: 30_000 });
  await page.waitForURL(`${FAKE}/**`, { timeout: 45_000 });
  await page.getByTestId('fake-facebook-yes').click();
  await page.waitForURL((url) => url.origin === origin() && url.pathname === '/', { timeout: 45_000 });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 60_000 });

  await expect(page.getByTestId('camera-start')).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId('shot-joined')).toHaveText(say('en', 'shot.joined'), { timeout: 45_000 });
  await expect(page.getByTestId('camera-start-button')).toBeFocused();
  expect(new URL(page.url()).search).toBe('?pane=camera');
  await shot(page, 'en-21-back-from-facebook');
  await page.getByTestId('camera-start-button').click();
  await resting(phone, false);
  await ready(page, phone, beside(empty.at(-1)!, 0));
  await shoot(page, 'en');
  expect(thirdParty.filter((u) => !u.startsWith(`${FAKE}/`))).toEqual([]);
  thirdParty.length = 0;
});

test('of works near by nothing is said before all squares around have answered: on a slow connection that takes seconds', async ({ page }) => {
  await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  let asked = 0;
  await page.route('**/api/tiles/cards/**', async (route) => {
    asked += 1;
    if (asked === 9) await held;
    await route.fulfill({ json: { works: [], areas: [] } });
  });
  await toPane(page, phone, beside(empty.at(-1)!, 0));
  await expect.poll(() => asked).toBe(9);
  await page.waitForTimeout(500);
  const none = page.getByTestId('camera-no-works');
  await expect(none).toHaveCount(0);
  await expect(page.getByTestId('camera-shutter-hint')).toHaveCount(0);
  arrive();
  await expect(none).toHaveText(fill(cameraEn.none, 'en'));
  await expect(page.getByTestId('camera-shutter-hint')).toHaveText(fill(cameraEn['shutter.none'], 'en'));
});

test('the works near by cannot be fetched: the camera view says that, and not that there are none', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the browser writes down an answer that failed
  await memberOn(page, 'en');
  const phone = await madeUpPhone(page);
  let asked = 0;
  await page.route('**/api/tiles/cards/**', (route) => route.fulfill(++asked === 9 ? { status: 503 } : { json: { works: [], areas: [] } }));
  await toPane(page, phone, beside(empty.at(-1)!, 0));
  await expect(page.getByTestId('camera-no-works')).toHaveText(fill(cameraEn.loadFailed, 'en'));
  await expect(page.getByTestId('camera-shutter-hint')).toHaveCount(0);
});

test('a visitor on /capture joins first, and then the camera is there', async ({ page }) => {
  const work = unplaced.pop()!;
  const who = await account({ way: 'email' });
  await read(page, 'en');
  const phone = await madeUpPhone(page);
  await page.goto(`/capture?work=${work}`);
  await expect(page.getByTestId('cam-card')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(STAYS);
  await shot(page, 'en-22-capture-visitor');
  await page.getByTestId('photo-post-take').click();
  await expect(page.getByTestId('join-lead')).toHaveText(SPEC.en.lead, { timeout: 30_000 });
  await page.getByTestId('join-way-email').click({ timeout: 30_000 });
  await page.getByTestId('join-address-input').fill(who.detail);
  const since = Date.now();
  await page.getByTestId('join-send').click();
  await expect(page.getByTestId('join-code-input')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('join-code-input').fill((await readOutbox(who.detail, { since })).code!);
  await photoOnPage(page, phone, beside(empty.at(-1)!, 0));
  await expect(postFor(page)).toHaveAttribute('data-page', `work:${work}`);
  await posted(page, 'en');
  expect(await postsOf(who)).toMatchObject([{ page: `work:${work}`, photos: 1 }]);
});
