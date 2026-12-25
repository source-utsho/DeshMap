import { randomInt } from 'node:crypto';
import type { BrowserContext, Page } from '@playwright/test';
import { markOf } from '../src/lib/auth/contact';
import { cleanSignup, e2eAccount, e2eContactKeys, randomDetail, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { closeE2eDb, e2eDb } from '../src/lib/contrib/testing/e2e';
import { contrib as contribBn } from '../src/lib/i18n/messages/bn/contrib';
import { contrib as contribEn } from '../src/lib/i18n/messages/en/contrib';
import { expect, mapReady, test } from './fixtures';

// Network step 2 (sign-up), card C10 part b: "Continue with Facebook" in the join sheet and every
// way back from Facebook (SPEC B5, B20; PLAN §2 j). Run with E2E_NET2=1: Facebook is the fake
// (e2e/fake-facebook.mjs) on 127.0.0.1, never facebook.com. Part a's request-level checks are
// e2e/net2-facebook-request.spec.ts.
//
// The server writes to the live `app` schema: every Facebook id is made up at random, every account
// is this spec's own (names "e2e…") and removed by it, and each test sends a network address of this
// spec's own (198.51.100.160–179).
//
// JOIN_SHOTS=<dir> also writes a screenshot of the ways step and of every way back into <dir>.

const SHOTS = process.env.JOIN_SHOTS;
const FAKE = `http://127.0.0.1:${process.env.E2E_FB_PORT}`;
const accounts: E2eAccount[] = [];
const ids: string[] = [];

test.afterAll(async () => {
  await cleanSignup({
    accounts: accounts.map((a) => a.accountId),
    details: [...accounts.map((a) => ({ way: a.way, detail: a.detail })), ...ids.map((detail) => ({ way: 'facebook' as const, detail }))],
  });
  await closeE2eDb();
});

function facebookId(): string {
  const id = randomDetail('facebook');
  ids.push(id);
  return id;
}

async function visitor(context: BrowserContext, baseURL: string, lang: 'bn' | 'en', range: [number, number] = [160, 180]) {
  await context.addCookies([{ name: 'lang', value: lang, url: baseURL }]);
  const ip = `198.51.100.${randomInt(...range)}`;
  await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
}

const wideOf = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024;

async function openFeed(page: Page) {
  await page.goto('/');
  await mapReady(page);
  await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
  await page.getByTestId(wideOf(page) ? 'sheet-feed-link' : 'rail-stories').click();
  await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
}

async function openSheet(page: Page) {
  await page.getByTestId('join-button').click();
  await expect(page.getByTestId('join-sheet')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('join-ways').locator('[data-testid^="join-way-"]').first()).toBeVisible({ timeout: 30_000 });
}

/** The fake's dialog is told which made-up person answers (fake_user), as Facebook would know. */
async function steer(page: Page, values: Record<string, string>) {
  await page.route(`${FAKE}/v27.0/dialog/oauth**`, (route) => {
    const url = new URL(route.request().url());
    for (const [k, v] of Object.entries(values)) url.searchParams.set(k, v);
    return route.continue({ url: url.href });
  });
}

/** Pressing the button leaves DeshMap for (the fake) Facebook in the same tab: no popup, no SDK. */
async function toFacebook(page: Page) {
  const popups: string[] = [];
  page.on('popup', (p) => popups.push(p.url()));
  await page.getByTestId('join-facebook').click();
  await page.waitForURL(`${FAKE}/**`, { timeout: 30_000 });
  await expect(page.getByTestId('fake-facebook-yes')).toBeVisible();
  expect(popups).toEqual([]);
}

/** The fixture forbids other hosts; the fake is the one this spec means to visit. Nothing else may be there. */
function onlyTheFake(thirdParty: string[]) {
  const other = thirdParty.filter((u) => !u.startsWith(`${FAKE}/`));
  expect(other).toEqual([]);
  expect(thirdParty.some((u) => u.startsWith(`${FAKE}/v27.0/dialog/oauth`))).toBe(true);
  thirdParty.length = 0;
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(350); // the sheet's rise
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
}

/** Every visible button in the sheet is at least 44 px each way, and nothing scrolls sideways (B25). */
async function fits(page: Page) {
  const small = await page.getByTestId('join-sheet').evaluate((sheet) =>
    [...sheet.querySelectorAll('button')]
      .filter((b) => b.getClientRects().length > 0)
      .map((b) => ({ id: b.dataset.testid ?? b.textContent, ...b.getBoundingClientRect().toJSON() }))
      .filter((r) => r.height < 44 || r.width < 44),
  );
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

/** The retry page's words (C17 item 11), as the screens show them. */
const RETRY = {
  bn: { title: contribBn['facebook.retry.title'] as string, inApp: contribBn['facebook.retry.inApp'] as string, link: contribBn['facebook.retry.link'] as string, body: contribBn['facebook.retry.body'] as string },
  en: { title: contribEn['facebook.retry.title'] as string, inApp: contribEn['facebook.retry.inApp'] as string, link: contribEn['facebook.retry.link'] as string, body: contribEn['facebook.retry.body'] as string },
} as const;

const WORDS = {
  bn: {
    button: 'Facebook দিয়ে চালিয়ে যান',
    no: 'Facebook-এ আপনি অনুমতি দেননি',
    retry: 'Facebook দিয়ে ঢোকা হয়নি',
    refused: 'এই Facebook অ্যাকাউন্ট দিয়ে DeshMap-এ ঢোকা যাবে না',
    taken: 'এই Facebook দিয়ে আগে থেকেই আরেকটি অ্যাকাউন্ট আছে। সেই অ্যাকাউন্টে ঢুকুন।',
    too_many: 'এই অ্যাকাউন্টে আর নতুন ঢোকার উপায় যোগ করা যাবে না। আগে একটি সরিয়ে দিন।',
    limited: 'এখান থেকে অনেকবার চেষ্টা হয়েছে',
    off: 'Facebook দিয়ে ঢোকা এখন খোলা নেই',
    wait: 'অনেকবার চেষ্টা হয়েছে।',
    signedIn: 'আপনি ঢুকেছেন।',
  },
  en: {
    button: 'Continue with Facebook',
    no: 'You did not say yes on Facebook',
    retry: 'Signing in with Facebook did not work',
    refused: 'This Facebook account cannot be used on DeshMap',
    taken: 'This Facebook is already used by another account. Sign in to that one.',
    too_many: 'No more ways to sign in can be added to this account. Remove one first.',
    limited: 'Too many tries from here',
    off: 'Signing in with Facebook is not open right now',
    wait: 'Too many tries',
    signedIn: 'You are signed in.',
  },
} as const;

for (const lang of ['bn', 'en'] as const) {
  const w = WORDS[lang];

  test.describe(`Facebook in the join sheet (${lang})`, () => {
    test('a new person: the button, Facebook’s screen, the name step, signed in', async ({ page, context, baseURL, thirdParty, allowProblems }) => {
      allowProblems.value = true; // nothing expected; the slow phone can log a cancelled tile
      await visitor(context, baseURL!, lang);
      const id = facebookId();
      await steer(page, { fake_user: id });
      await openFeed(page);
      await openSheet(page);

      // B1: third, after the mobile number and email, in the same look; the "f" is drawn here.
      const order = await page.getByTestId('join-ways').locator('button[data-testid^="join-"]').evaluateAll((bs) => bs.map((b) => b.dataset.testid));
      expect(order.slice(0, 3)).toEqual(['join-way-mobile', 'join-way-email', 'join-facebook']);
      await expect(page.getByTestId('join-facebook')).toHaveText(w.button);
      await expect(page.getByTestId('join-facebook').locator('svg')).toHaveCount(1);
      await expect(page.locator('script[src*="facebook"], iframe')).toHaveCount(0);
      await fits(page);
      await shot(page, `${lang}-1-ways-facebook`);

      await toFacebook(page);
      await page.getByTestId('fake-facebook-yes').click();

      // Back on the screen the button was pressed on, the sheet at the name step (C6's), fragment gone.
      await expect(page.getByTestId('join-name')).toBeVisible({ timeout: 30_000 });
      expect(new URL(page.url()).hash).toBe('');
      expect(new URL(page.url()).searchParams.get('pane')).toBe('stories');
      await fits(page);
      await shot(page, `${lang}-2-name-after-facebook`);
      await page.getByTestId('join-name-input').fill(`e2e ${lang === 'bn' ? 'রহিমা' : 'Rahima'}`);
      await page.getByTestId('join-finish').click();
      // A new account goes on to the area step and the passkey offer (card C7): both passed by here.
      await page.getByTestId('join-area-skip').click();
      await page.getByTestId('join-passkey-skip').click();
      await expect(page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 30_000 });
      await expect(page.getByTestId('feed-join')).toHaveCount(0, { timeout: 30_000 });
      const made = await e2eDb()<{ account_id: string; made_by: string }[]>`
        select a.account_id, a.made_by from app.account_way w join app.account a using (account_id)
        where w.way = 'facebook' and w.mark = ${markOf('facebook', id, e2eContactKeys())}`;
      expect(made).toHaveLength(1);
      expect(made[0].made_by).toBe('facebook');
      onlyTheFake(thirdParty);
    });

    test('saying no on Facebook brings back the ways with one plain line', async ({ page, context, baseURL, thirdParty }) => {
      await visitor(context, baseURL!, lang);
      await openFeed(page);
      await openSheet(page);
      await toFacebook(page);
      await page.getByTestId('fake-facebook-no').click();

      await expect(page.getByTestId('join-ways')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('join-error')).toContainText(w.no);
      await expect(page.getByTestId('join-facebook')).toBeVisible();
      expect(new URL(page.url()).hash).toBe('');
      expect(await context.cookies()).not.toContainEqual(expect.objectContaining({ name: 'dm_session' }));
      await fits(page);
      await shot(page, `${lang}-3-back-no`);
      onlyTheFake(thirdParty);
    });

    test('a refused Facebook account is told so on the sheet, after Facebook’s yes (B20)', async ({ page, context, baseURL, thirdParty }) => {
      await visitor(context, baseURL!, lang);
      const id = facebookId();
      await e2eDb()`insert into app.refused_mark (way, mark, key_version, reason) values ('facebook', ${markOf('facebook', id, e2eContactKeys())}, 1, 'e2e block')`;
      await steer(page, { fake_user: id });
      await openFeed(page);
      await openSheet(page);
      await toFacebook(page);
      await page.getByTestId('fake-facebook-yes').click();

      await expect(page.getByTestId('join-error')).toContainText(w.refused, { timeout: 30_000 });
      expect(await context.cookies()).not.toContainEqual(expect.objectContaining({ name: 'dm_session' }));
      await shot(page, `${lang}-4-back-refused`);
      onlyTheFake(thirdParty);
    });

    test('a return without the flow cookie: DeshMap’s retry page, and its button opens the ways', async ({ page, context, baseURL, thirdParty }) => {
      await visitor(context, baseURL!, lang);
      await openFeed(page);
      await openSheet(page);
      await toFacebook(page);
      await context.clearCookies({ name: 'dm_join' });
      await page.getByTestId('fake-facebook-yes').click();

      // A DeshMap page in the site's frame and words (C17 item 11): what happened, the in-app line, one pill button.
      await page.waitForURL(/\/auth\/facebook\/retry$/, { timeout: 30_000 });
      const retry = page.getByTestId('facebook-retry');
      await expect(retry.locator('h1')).toHaveText(RETRY[lang].title);
      await expect(page.getByTestId('facebook-retry-in-app')).toHaveText(RETRY[lang].inApp);
      await expect(page.locator('header')).toBeVisible();
      const link = page.getByTestId('facebook-retry-link');
      // The body does not say the title again; the button says what it does: the ways open (C18 N7).
      await expect(retry.locator('p').first()).toHaveText(RETRY[lang].body);
      expect(RETRY[lang].body).not.toContain(RETRY[lang].title.split(' ').slice(0, 3).join(' '));
      await expect(link).toHaveText(RETRY[lang].link);
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await shot(page, `${lang}-5-retry-page`);

      await link.click();
      await expect(page.getByTestId('join-sheet')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('join-error')).toContainText(w.retry);
      await expect(page.getByTestId('join-facebook')).toBeVisible();
      await shot(page, `${lang}-6-retry-link-ways`);
      onlyTheFake(thirdParty);
    });

    test('every other way back has its own line', async ({ page, context, baseURL }) => {
      await visitor(context, baseURL!, lang);
      // Straight to the fragment the callback sends (its own spec checks which it sends when).
      for (const [back, n] of [['taken', 7], ['too_many', 8], ['limited', 9]] as const) {
        await page.goto(`/?pane=stories&n=${n}#join=${back}`); // a new address each time: a fragment alone does not load the page
        await expect(page.getByTestId('join-sheet')).toBeVisible({ timeout: 30_000 });
        await expect(page.getByTestId('join-error')).toContainText(w[back]);
        await expect(page.getByTestId('join-facebook')).toBeVisible();
        expect(new URL(page.url()).hash).toBe('');
        await shot(page, `${lang}-${n}-back-${back}`);
      }
      // A stale "done" while signed out is not a false "signed in": the ways open, no line.
      await page.goto('/?pane=stories#join=done');
      await expect(page.getByTestId('join-facebook')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('join-error')).toHaveCount(0);
      // Nowhere on the screen does it say "you are signed in" (C15 item 10): the sheet stays open on its ways.
      await expect(page.getByTestId('join-sheet')).toHaveAttribute('data-step', 'ways');
      await expect(page.getByText(w.signedIn)).toHaveCount(0);
    });

    test('the start’s own refusals: too many tries, and Facebook switched off meanwhile', async ({ page, context, baseURL, allowProblems }) => {
      allowProblems.value = true; // the browser logs the 429 and 404 answered here
      await visitor(context, baseURL!, lang);
      await openFeed(page);
      await openSheet(page);
      await page.route('**/api/auth/facebook/start', (route) =>
        route.fulfill({ status: 429, headers: { 'retry-after': '120' }, contentType: 'application/json', body: JSON.stringify({ type: 'rate_limited' }) }),
      );
      await page.getByTestId('join-facebook').click();
      await expect(page.getByTestId('join-error')).toContainText(w.wait);
      await expect(page.getByTestId('join-facebook')).toBeEnabled();
      await shot(page, `${lang}-10-start-429`);

      await page.unroute('**/api/auth/facebook/start');
      await page.route('**/api/auth/facebook/start', (route) => route.fulfill({ status: 404, body: '' }));
      await page.getByTestId('join-facebook').click();
      await expect(page.getByTestId('join-error')).toContainText(w.off);
      await expect(page.getByTestId('join-facebook')).toHaveCount(0);
      await expect(page.getByTestId('join-way-email')).toBeVisible();
      await shot(page, `${lang}-11-start-404`);
    });
  });
}

test('a member signs in by Facebook and the feed comes back signed in', async ({ page, context, baseURL, thirdParty }) => {
  await visitor(context, baseURL!, 'en');
  const id = facebookId();
  const member = await e2eAccount({ way: 'facebook', detail: id });
  accounts.push(member);
  await steer(page, { fake_user: id });
  await openFeed(page);
  await openSheet(page);
  await toFacebook(page);
  await page.getByTestId('fake-facebook-yes').click();

  await page.waitForURL((u) => u.origin === new URL(baseURL!).origin, { timeout: 30_000 });
  await expect(page.getByText(WORDS.en.signedIn).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('feed-join')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId('join-sheet')).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe('');
  onlyTheFake(thirdParty);
});

test('no Facebook app set up: nothing of Facebook anywhere on the sheet', async ({ page, context, baseURL }) => {
  await visitor(context, baseURL!, 'en');
  await page.route('**/api/auth/ways', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { ways: string[] };
    return route.fulfill({ response, json: { ...body, ways: body.ways.filter((w) => w !== 'facebook') } });
  });
  await openFeed(page);
  await openSheet(page);
  await expect(page.getByTestId('join-way-email')).toBeVisible();
  await expect(page.getByTestId('join-facebook')).toHaveCount(0);
  await expect(page.getByTestId('join-sheet')).not.toContainText('Facebook');
});

// C15 items 26–28 (review of C10 part b). Their own network addresses: 198.51.100.120–139.
const C15: [number, number] = [120, 140];

test.describe('Facebook: the sweep of the review of part b', () => {
  test('a signed-in screen drops every #join= value from the address, not only done (item 26)', async ({ page, context, baseURL }) => {
    await visitor(context, baseURL!, 'en', C15);
    const member = await e2eAccount({ way: 'facebook', detail: facebookId() });
    accounts.push(member);
    await context.addCookies([{ ...member.cookie, url: baseURL! }]);
    for (const [path, back] of [['/?pane=stories&n=26', 'taken'], ['/following', 'too_many'], ['/?pane=stories&n=27', 'no'], ['/following?n=2', 'whatever']] as const) {
      await page.goto(`${path}#join=${back}`);
      await expect(page.getByTestId(path.startsWith('/following') ? 'following' : 'now-view')).toBeAttached({ timeout: 30_000 });
      await expect.poll(() => new URL(page.url()).hash, { timeout: 15_000 }).toBe('');
      await expect(page.getByTestId('join-sheet')).toHaveCount(0);
      // Only "done" says "signed in"; the others are simply gone.
      await expect(page.getByText(WORDS.en.signedIn)).toHaveCount(0);
    }
  });

  for (const lang of ['bn', 'en'] as const) {
    test(`a crafted #join=name with no proof behind it opens the ways, not a name form (item 27, ${lang})`, async ({ page, context, baseURL }) => {
      await visitor(context, baseURL!, lang, C15);
      await page.goto('/?pane=stories&n=28#join=name');
      await expect(page.getByTestId('join-sheet')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('join-facebook')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('join-sheet')).toHaveAttribute('data-step', 'ways');
      await expect(page.getByTestId('join-name')).toHaveCount(0);
      await expect(page.getByTestId('join-error')).toContainText(WORDS[lang].retry);
      expect(new URL(page.url()).hash).toBe('');
      await fits(page);
      await shot(page, `${lang}-12-name-without-proof`);
    });
  }

  test('a double press of the button starts once (item 28)', async ({ page, context, baseURL, allowProblems }) => {
    allowProblems.value = true; // the 429 answered here
    await visitor(context, baseURL!, 'en', C15);
    await openFeed(page);
    await openSheet(page);
    let starts = 0;
    await page.route('**/api/auth/facebook/start', async (route) => {
      starts++;
      await new Promise((r) => setTimeout(r, 400));
      return route.fulfill({ status: 429, headers: { 'retry-after': '60' }, contentType: 'application/json', body: JSON.stringify({ type: 'rate_limited' }) });
    });
    // A real double click (first, while no line above the button can move it).
    await page.getByTestId('join-facebook').dblclick();
    await expect(page.getByTestId('join-error')).toContainText(WORDS.en.wait);
    expect(starts).toBe(1);
    // Two presses in one go, before the screen can draw the first as busy.
    await expect(page.getByTestId('join-facebook')).toBeEnabled();
    await page.getByTestId('join-facebook').evaluate((b: HTMLElement) => {
      b.click();
      b.click();
    });
    await expect(page.getByTestId('join-facebook')).toBeEnabled({ timeout: 5_000 });
    await page.waitForTimeout(600);
    expect(starts).toBe(2);
    await expect(page.getByTestId('join-sheet')).toHaveAttribute('data-step', 'ways');
  });
});
