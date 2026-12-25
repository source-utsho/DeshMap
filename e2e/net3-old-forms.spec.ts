import type { Browser, BrowserContext, Page } from '@playwright/test';
import sharp from 'sharp';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { adminSignIn, cleanUp, closeE2eDb, e2eDb, identityOf, sameOrigin, seedBefore, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { fill } from '../src/lib/i18n/core';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { compose as composeBn } from '../src/lib/i18n/messages/bn/compose';
import { contrib as contribBn } from '../src/lib/i18n/messages/bn/contrib';
import { posts as postsBn } from '../src/lib/i18n/messages/bn/posts';
import { compose as composeEn } from '../src/lib/i18n/messages/en/compose';
import { contrib as contribEn } from '../src/lib/i18n/messages/en/contrib';
import { posts as postsEn } from '../src/lib/i18n/messages/en/posts';
import { refuseLive } from '../src/lib/posts/testing';
import { expect, mapIdle, mapReady, PREVIEW_KEY, test } from './fixtures';
import { madeUpPhone } from './made-up-phone';

// Network step 3, card 11: with posts on, the old forms for photos, reports, open reports and answers take
// nothing new, and what needs no account stays as it is (docs/specs/network-3-posts, C65 to C68). Run with
// E2E_NET3=1. That no screen offers a file is net3-no-gallery.spec.ts.

test.use({ serviceWorkers: 'block' }); // one page is answered here as it was before
test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');
test.beforeEach(() => test.slow()); // the dev server builds each page as it is first asked for

const compose = (lang: Lang, key: keyof typeof composeBn) => fill({ bn: composeBn, en: composeEn }[lang][key], lang);
const contrib = (lang: Lang, key: keyof typeof contribBn) => fill({ bn: contribBn, en: contribEn }[lang][key], lang);
const posts = (lang: Lang, key: keyof typeof postsBn) => fill({ bn: postsBn, en: postsEn }[lang][key], lang);
/** SPEC §5, letter by letter. */
const LEAD = { bn: 'পোস্ট করতে DeshMap-এ যোগ দিন। আপনার বেছে নেওয়া নাম পোস্টের পাশে থাকবে।', en: 'Join DeshMap to post. The name you choose will stand beside your post.' };
/** The union of capture.spec.ts, whose works Help find offers. */
const UNION = 'UN-3369';

/** Works with a site to ask about, and works without one. Each test takes its own. */
let sited: string[];
let unplaced: string[];
let picture: Buffer;
const identities: (string | null)[] = [];
const moderators: string[] = [];
const members: E2eAccount[] = [];
const opened: BrowserContext[] = [];

test.beforeAll(async () => {
  const db = e2eDb();
  await refuseLive(db);
  const works = (which: 'exists' | 'not exists') =>
    db.unsafe<{ id: string }[]>(`
      select w.anchor_record_id as id from pub.work w
       where w.anchor_record_id like 'C-%' and w.site_kind = 'site' and w.stage = 'under_way' and w.upazila_id is not null
         and ${which} (select 1 from pub.work_place p where p.work_id = w.work_id and p.precision <= 2${which === 'exists' ? " and p.precision = 1 and st_geometrytype(p.geom) = 'ST_Point'" : ''})
       order by random() limit 40`);
  sited = (await works('exists')).map((w) => w.id);
  unplaced = (await works('not exists')).map((w) => w.id);
  picture = await sharp(await makeJpeg(480, 360)).webp().toBuffer();
});
test.beforeEach(({ context }) => context.setExtraHTTPHeaders({ 'x-real-ip': testIp() }));
test.afterEach(async ({ context }) => {
  for (const one of [context, ...opened]) identities.push(await identityOf(one).catch(() => null));
  await Promise.all(opened.splice(0).map((one) => one.close()));
  const gone = members.splice(0);
  await cleanUp({ identities: identities.splice(0), accounts: gone.map((m) => m.accountId), moderators: moderators.splice(0) });
  if (gone.length > 0) await cleanSignup({ accounts: gone.map((m) => m.accountId), details: gone });
});
test.afterAll(() => closeE2eDb());

const read = (page: Page, lang: Lang) => page.context().addCookies([{ name: LANG_COOKIE, value: lang, url: test.info().project.use.baseURL! }]);
async function signedIn(context: BrowserContext): Promise<E2eAccount> {
  const who = await e2eAccount();
  members.push(who);
  await context.addCookies([{ ...who.cookie, url: test.info().project.use.baseURL! }]);
  return who;
}
async function stranger(browser: Browser, lang: Lang = 'bn'): Promise<Page> {
  const { baseURL, locale } = test.info().project.use;
  const context = await browser.newContext({ baseURL, locale, extraHTTPHeaders: { 'x-real-ip': testIp() } });
  opened.push(context);
  await context.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
  await context.addCookies([{ name: LANG_COOKIE, value: lang, url: baseURL! }]);
  return context.newPage();
}
async function before(what: Parameters<typeof seedBefore>[0]): Promise<string> {
  const { id, identityId } = await seedBefore(what);
  identities.push(identityId);
  return id;
}

interface Sent {
  kind: string;
  record_id: string;
  status: string;
  account_id: string | null;
  place_key: string | null;
  answer: string | null;
  photos: number;
}
const sentBy = async (page: Page) =>
  e2eDb()<Sent[]>`
    select kind, record_id, status, account_id, place_key, answer, (select count(*)::int from app.media m where m.identity_id = c.identity_id) as photos
      from app.contribution c where identity_id = ${await identityOf(page.context())} order by contribution_id`;

/** A pin on the map of "Place", put down by a finger and looked at from close up. */
async function putPin(page: Page): Promise<void> {
  const map = page.getByTestId('pin-map');
  await expect(map).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
  await mapIdle(page);
  await map.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = (await map.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.45);
  await expect(page.getByTestId('pin-marker')).toBeVisible();
  const status = page.getByTestId('pin-status');
  if ((await status.getAttribute('data-exact')) !== 'true') await status.getByRole('button').click();
  await expect(status).toHaveAttribute('data-exact', 'true', { timeout: 20_000 });
}
async function send(page: Page): Promise<void> {
  await page.getByTestId('contrib-send').click();
  await expect(page.getByTestId('contrib-sent')).toBeVisible({ timeout: 30_000 });
}
/** Its sender finds it on My page, waiting; on the work's page nobody else sees anything of it. */
async function waitsForAModerator(page: Page, browser: Browser, lang: Lang, work: string, kind: 'pin' | 'confirm'): Promise<void> {
  await page.goto('/me');
  await expect(page.getByTestId('my-contributions').getByRole('heading', { level: 2 })).toHaveText(posts(lang, 'mine.map'));
  await expect(page.getByTestId('contribution')).toHaveAttribute('data-kind', kind);
  await expect(page.getByTestId('contribution')).toHaveAttribute('data-status', 'pending');
  const other = await stranger(browser, lang);
  await other.goto(`/w/${work}`);
  await expect(other.getByTestId('contribute-entry')).toBeVisible();
  for (const shown of ['citizen-pin', 'site-confirmed', 'citizen-report', 'own-pending']) await expect(other.getByTestId(shown), shown).toHaveCount(0);
}

/* ───────────── what is closed ───────────── */

test('photos, reports, open reports and answers are refused as closed, with and without an account, and so is every upload', async ({ browser, baseURL }) => {
  const [work, report] = [sited.pop()!, await before({ kind: 'open', status: 'approved', placeId: UNION, picture })];
  const photos = [{ mediaId: 'e2eNoSuchPhoto_0123456', tag: 'during' }];
  const closed = [
    { kind: 'photos', recordId: work, photos },
    { kind: 'report', recordId: work, category: 'stopped', text: 'e2e বন্ধ' },
    { kind: 'open', photos, shows: 'road', placeId: UNION },
    { kind: 'answer', openReportId: report, recordId: work },
  ];
  for (const member of [false, true]) {
    const context = (await stranger(browser)).context();
    if (member) await signedIn(context);
    const { request } = context;
    const headers = sameOrigin(baseURL!, testIp());
    for (const data of closed) {
      const answer = await request.post('/api/contrib', { data, headers });
      expect([answer.status(), ((await answer.json()) as { type: string }).type], `${data.kind}, ${member ? 'a member' : 'a visitor'}`).toEqual([403, 'closed']);
    }
    const upload = await request.post('/api/media', { data: await makeJpeg(640, 480), headers: { ...headers, 'content-type': 'image/jpeg' } });
    expect([upload.status(), ((await upload.json()) as { type: string }).type]).toEqual([403, 'closed']);
    expect(await identityOf(context), 'not even the device is written down').toBeNull();
    // A pin and a site check are taken as ever; a member's go with their account.
    expect((await request.post('/api/contrib', { data: { kind: 'pin', recordId: work, lng: 90.41, lat: 23.78, zoom: 16 }, headers })).status()).toBe(201);
  }
});

for (const lang of LANGS) {
  test(`an address of the old photo or report form: a line says what those are now, with the way to post (${lang})`, async ({ page }) => {
    await read(page, lang);
    const work = sited.pop()!;
    for (const add of ['photos', 'report']) {
      await page.goto(`/contribute/${work}?add=${add}`);
      const note = page.getByTestId('closed-form');
      await expect(note).toContainText(compose(lang, 'closed.form'));
      await expect(page.getByRole('tab')).toHaveText([contrib(lang, 'kind.pin'), contrib(lang, 'kind.confirm')]);
      await expect(page.getByTestId('panel-pin')).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`add=${add}$`)); // loaded again it says so again
    }
    // A visitor's way: the Join sheet, with the line of a post.
    await page.getByTestId('closed-form').getByTestId('post-button').click();
    await expect(page.getByTestId('join-lead')).toHaveText(LEAD[lang], { timeout: 30_000 });

    // A member's: the post sheet, for this work.
    await signedIn(page.context());
    await page.goto(`/contribute/${work}?add=photos`);
    await page.getByTestId('closed-form').getByTestId('post-button').click();
    await expect(page.getByTestId('post-for')).toHaveAttribute('data-page', `work:${work}`, { timeout: 30_000 });

    // What is still sent here has no such line.
    await page.goto(`/contribute/${work}?add=photos`);
    await page.getByTestId('tab-confirm').click();
    await expect(page).toHaveURL(/add=confirm$/);
    await page.reload();
    await expect(page.getByTestId('panel-confirm')).toBeVisible();
    await expect(page.getByTestId('closed-form')).toHaveCount(0);
  });

  test(`a form that was left open from before says in words that it was not sent, and keeps what was written (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the browser writes down each 403
    await read(page, lang);
    // The page as it was drawn while posts were off, at a server where they are on.
    await page.route(/\/contribute\//, async (route) => {
      const answer = await route.fetch();
      await route.fulfill({ response: answer, body: (await answer.text()).replaceAll('"posts":true', '"posts":false') });
    });
    await page.goto(`/w/${sited.pop()!}`);
    await page.getByTestId('contribute-pin').click();
    await page.getByTestId('tab-report').click({ timeout: 45_000 });
    await page.getByTestId('category-stopped').click();
    await page.getByTestId('report-text').fill('e2e তিন মাস ধরে বন্ধ');
    await page.getByTestId('contrib-send').click();
    await expect(page.getByTestId('contrib-error')).toHaveText(contrib(lang, 'error.closed'));
    await expect(page.getByTestId('report-text')).toHaveValue('e2e তিন মাস ধরে বন্ধ');

    await page.getByTestId('tab-photos').click();
    await page.getByTestId('photo-input').setInputFiles({ name: 'e2e.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(640, 480) });
    await expect(page.getByTestId('picked-photo')).toContainText(contrib(lang, 'error.closed'), { timeout: 30_000 });
    await expect(page.getByTestId('contrib-send')).toBeDisabled();
    expect(await identityOf(page.context())).toBeNull();
  });

  test(`the map of “Place” does not open: no word of sending photos or a report instead (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the map says that it cannot start
    await read(page, lang);
    await page.addInitScript(() => {
      const was = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, kind: string, ...more: unknown[]) => RenderingContext | null;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...more: unknown[]) {
        return kind.startsWith('webgl') ? null : was.call(this, kind, ...more);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await page.goto(`/contribute/${unplaced.pop()!}?add=pin`);
    await expect(page.getByTestId('pin-map')).toHaveAttribute('data-state', 'error', { timeout: 45_000 });
    await expect(page.getByTestId('pin-map').getByRole('alert')).toHaveText(contrib(lang, 'pin.mapError.posts'));
  });

  /* ───────────── what stays open to everybody ───────────── */

  test(`“Place”: a pin with no account and no photo waits for a moderator, and nobody else sees it (${lang})`, async ({ page, browser }) => {
    await read(page, lang);
    const work = unplaced.pop()!;
    await page.goto(`/w/${work}`);
    await page.getByTestId('contribute-pin').click();
    await expect(page).toHaveURL(new RegExp(`/contribute/${work}\\?add=pin$`), { timeout: 45_000 });
    // No site to ask about: nothing to choose, "Place" is all there is.
    await expect(page.getByTestId('panel-pin')).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(contrib(lang, 'kind.pin'));
    await expect(page.getByTestId('sender')).toContainText(contrib(lang, 'page.anonymous'));
    await putPin(page);
    await send(page);
    await expect(page.getByTestId('contrib-sent').getByRole('button')).toHaveCount(0); // "Add something else": there is nothing
    expect(await sentBy(page)).toEqual([{ kind: 'pin', record_id: work, status: 'pending', account_id: null, place_key: null, answer: null, photos: 0 }]);
    await waitsForAModerator(page, browser, lang, work, 'pin');
  });

  test(`“Site check”: an answer with no account waits for a moderator, and nobody else sees it (${lang})`, async ({ page, browser }) => {
    await read(page, lang);
    const work = sited.pop()!;
    await page.goto(`/w/${work}`);
    await page.getByTestId('contribute-confirm').click();
    await expect(page.getByTestId('panel-confirm')).toBeVisible({ timeout: 45_000 });
    await expect(page.getByRole('tab')).toHaveText([contrib(lang, 'kind.pin'), contrib(lang, 'kind.confirm')]);
    await page.getByTestId('confirm-yes').click();
    await send(page);
    expect(await sentBy(page)).toMatchObject([{ kind: 'confirm', record_id: work, status: 'pending', account_id: null, answer: 'yes', photos: 0 }]);
    // The one thing left to add is the place.
    await page.getByRole('button', { name: contrib(lang, 'sent.more') }).click();
    await expect(page.getByTestId('panel-pin')).toBeVisible();
    await waitsForAModerator(page, browser, lang, work, 'confirm');
  });

  test(`“Help find”, “I know where this is”: straight to the pin, with no photo and no account (${lang})`, async ({ page, browser }) => {
    await read(page, lang);
    const [spot] = await e2eDb()<{ lng: number; lat: number }[]>`select st_x(p) as lng, st_y(p) as lat from (select st_pointonsurface(geom) as p from pub.place where place_id = ${UNION}) x`;
    const phone = await madeUpPhone(page);
    const sent: unknown[] = [];
    page.on('request', (r) => void (r.method() === 'POST' && new URL(r.url()).pathname === '/api/contrib' && sent.push(r.postDataJSON())));
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect.poll(async () => (await phone.now()).watching).toBeGreaterThan(0);
    await phone.give(spot!);
    await page.getByTestId('live-find').click({ timeout: 30_000 });
    const item = page.getByTestId('findit-item').first();
    await expect(item).toBeVisible({ timeout: 30_000 });
    const work = (await item.getAttribute('data-rid'))!;
    await item.getByTestId('findit-know').click();
    await expect(page).toHaveURL(new RegExp(`/contribute/${work}\\?add=pin$`), { timeout: 45_000 });
    await expect(page.getByTestId('panel-pin')).toBeVisible();
    // One step back is the map again, not a page that sends the reader on.
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === '/');
    await page.goForward();

    await page.getByTestId('pin-locate').click({ timeout: 60_000 });
    await phone.give(spot!);
    await expect(page.getByTestId('pin-status')).toHaveAttribute('data-exact', 'true', { timeout: 20_000 });
    await send(page);
    expect(sent).toMatchObject([{ kind: 'pin', recordId: work }]);
    expect(await sentBy(page)).toMatchObject([{ kind: 'pin', record_id: work, status: 'pending', account_id: null, photos: 0 }]);
    await waitsForAModerator(page, browser, lang, work, 'pin');
  });

  /* ───────────── what was there before ───────────── */

  test(`an open report from before is there to be read, with its answers, and nobody is asked for one (${lang})`, async ({ page }) => {
    await read(page, lang);
    const work = sited.pop()!;
    const [alone, answered] = [await before({ kind: 'open', status: 'approved', placeId: UNION, picture }), await before({ kind: 'open', status: 'approved', placeId: UNION, picture })];
    await before({ kind: 'answer', status: 'approved', openReportId: answered, recordId: work });
    for (const report of [alone, answered]) {
      await page.goto(`/open-report/${report}`);
      await expect(page.getByTestId('open-report-page')).toContainText(contrib(lang, 'open.note'));
      await expect(page.getByTestId('open-report-page').locator('img').first()).toHaveJSProperty('complete', true);
      await expect(page.getByTestId('answer-open')).toHaveCount(0);
      await expect(page.getByTestId('report-answers'), 'no question that nobody can answer').toHaveCount(report === answered ? 1 : 0);
    }
    await expect(page.getByTestId('report-answer').getByRole('link')).toHaveAttribute('href', `/w/${work}`);
    // It stays on its union's page too.
    await page.goto(`/place/${UNION}`);
    await expect(page.locator(`a[href="/open-report/${alone}"]`)).toHaveCount(1);
  });
}

test('what waited before is still in the moderator’s queue; approved, everybody sees it as from a citizen', async ({ page, browser, baseURL }) => {
  const work = unplaced.pop()!;
  const text = `e2e আগে পাঠানো ${testIp()}`;
  const waiting = [await before({ kind: 'photos', recordId: work, picture }), await before({ kind: 'report', recordId: work, text })];
  moderators.push(await adminSignIn(page.request, baseURL!));
  await page.goto('/admin');
  for (const id of waiting) {
    await expect(page.locator(`[data-testid="queue-item"][data-id="${id}"]`)).toHaveCount(1);
    expect((await page.request.post('/api/admin/moderate', { data: { contributionId: id, action: 'approve' }, headers: sameOrigin(baseURL!, testIp()) })).status()).toBe(200);
  }
  const other = await stranger(browser);
  await other.goto(`/w/${work}`);
  await expect(other.getByTestId('citizen-report')).toContainText(text);
  await expect(other.getByTestId('citizen-media').locator('img')).toHaveCount(1);
});

test('a device that is blocked still cannot send a pin, and no form is shown to it', async ({ page, baseURL }) => {
  const work = sited.pop()!;
  const data = { kind: 'pin', recordId: work, lng: 90.41, lat: 23.78, zoom: 16 };
  const headers = sameOrigin(baseURL!, testIp());
  expect((await page.request.post('/api/contrib', { data, headers })).status()).toBe(201);
  await e2eDb()`update app.identity set blocked_at = now(), block_reason = 'e2e' where identity_id = ${await identityOf(page.context())}`;
  const again = await page.request.post('/api/contrib', { data, headers });
  expect([again.status(), ((await again.json()) as { type: string }).type]).toEqual([403, 'blocked']);
  for (const add of ['pin', 'photos']) {
    await page.goto(`/contribute/${work}?add=${add}`);
    await expect(page.locator('main')).toContainText(contrib('bn', 'page.blocked'));
    for (const form of ['panel-pin', 'closed-form', 'contrib-send']) await expect(page.getByTestId(form)).toHaveCount(0);
  }
});

test('following, and “Report a mistake or reply”, go on with no account', async ({ page }) => {
  const work = sited.pop()!;
  const mark = `[e2e test — delete] ${testIp()}`;
  await page.goto(`/w/${work}`);
  const follow = page.getByTestId('follow-button');
  await expect(follow).toHaveAttribute('data-ready', '');
  await follow.click();
  await expect(follow).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('correction-entry').getByRole('link').click();
  await page.getByRole('radio', { name: 'কাজের জায়গা' }).check({ timeout: 45_000 });
  await page.getByLabel('কী ভুল, আর ঠিকটা কী').fill(mark);
  try {
    await page.getByTestId('correction-submit').click();
    await expect(page.getByTestId('correction-sent')).toBeVisible({ timeout: 30_000 });
    expect(await e2eDb()`select record_id, status from app.correction_request where message = ${mark}`).toEqual([{ record_id: work, status: 'new' }]);
  } finally {
    await e2eDb()`delete from app.correction_request where message = ${mark}`;
  }
  await page.goto('/following');
  await expect(page.getByTestId('followed-work')).toHaveCount(1);
});

/* ───────────── the words on every screen ───────────── */

/** The last line of the About page's "Your privacy" while posts are off (src/app/about/content.ts, server-only). */
const ABOUT = {
  bn: 'আপনি নিজে কোনো ছবি বা তথ্য জমা দিলে, মডারেটরের অনুমোদনের আগ পর্যন্ত তা শুধু আপনি আর মডারেটররা দেখতে পান।',
  en: 'If you send a photo or a report yourself, only you and the moderators can see it until a moderator approves it.',
};
/** One sentence with photos or reports and "without an account" in it. */
const FREE = {
  bn: new RegExp('অ্যাকাউন্ট (ছাড়া|লাগে না)[^।\\n]*(ছবি|খবর)|(ছবি|খবর)[^।\\n]*অ্যাকাউন্ট (ছাড়া|লাগে না)'.normalize('NFC')),
  en: /(without an|no) account[^.\n]*\b(photo|report)s?\b|\b(photo|report)s?\b[^.\n]*(without an|no) account/i,
};

for (const lang of LANGS) {
  for (const member of [false, true]) {
    test(`no screen says that photos or reports go without an account, or that they wait for a moderator (${lang}, ${member ? 'a member' : 'a visitor'})`, async ({ page }) => {
      await read(page, lang);
      if (member) await signedIn(page.context());
      const old = (['entry.note', 'page.rules', 'pin.mapError', 'kind.photos.hint', 'kind.report.hint', 'photos.howTo', 'photos.pick', 'photos.privacy', 'me.intro', 'me.mineEmpty', 'answer.ask'] as const)
        .map((key) => contrib(lang, key))
        .concat(ABOUT[lang])
        .map((one) => one.normalize('NFC'));
      const [work, bare, report] = [sited.pop()!, unplaced.pop()!, await before({ kind: 'open', status: 'approved', placeId: UNION, picture })];
      const both = [`/w/${work}`, `/w/${bare}`, `/contribute/${work}?add=pin`, `/contribute/${work}?add=report`, `/capture?work=${bare}`, '/me', `/open-report/${report}`];
      const rest = [`/contribute/${work}?add=confirm`, `/place/${UNION}`, `/corrections?record=${work}`, '/capture', '/about', '/following', '/?pane=stories', '/?pane=camera'];
      for (const path of member ? both : [...both, ...rest]) {
        await page.goto(path);
        await expect(page.locator('main, [data-testid="now-view"][data-status="ready"], [data-testid="camera-start"]').first(), path).toBeVisible({ timeout: 45_000 });
        const words = (await page.locator('body').innerText()).normalize('NFC');
        expect(words.length, path).toBeGreaterThan(100);
        expect(old.filter((line) => words.includes(line)), path).toEqual([]);
        expect(words.match(FREE[lang])?.[0], path).toBeUndefined();
      }
    });
  }
}
