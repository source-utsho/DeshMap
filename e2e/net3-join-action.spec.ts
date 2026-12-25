import { randomBytes, randomInt } from 'node:crypto';
import type { BrowserContext, Page } from '@playwright/test';
import { cleanSignup, e2eAccount, randomDetail, readOutbox, type E2eAccount } from '../src/lib/auth/testing/e2e';
import type { Way } from '../src/lib/auth/contact';
import { closeE2eDb, e2eDb } from '../src/lib/contrib/testing/e2e';
import { LANGS, type Lang } from '../src/lib/i18n/lang';
import { cleanPosts, seedPost } from '../src/lib/posts/testing';
import { expect, test } from './fixtures';

// Network step 3, check C1 (docs/specs/network-3-posts, card 6): a visitor who taps "Post" joins over
// the same screen and goes on, signed in; and an address never acts for a member. Run with
// E2E_NET3=1. Cards 14 and 18 add the like, the comment and the report.
//
// Codes come by the file sender, Facebook is the fake one (e2e/fake-facebook.mjs). Every account is
// this spec's own ("e2e…", made-up details) and removed by it; the network addresses are its own
// too (198.51.100.200–239). Nothing is posted.
//
// JOIN_SHOTS=<dir> also writes pictures of the entry and of the sheet with its line into <dir>.

const SHOTS = process.env.JOIN_SHOTS;
const FAKE = `http://127.0.0.1:${process.env.E2E_FB_PORT}`;
const KEPT = 'deshmap.do';
const ID = 'AbCdEfGhIjKlMnOpQrSt-_'; // of no post

/** SPEC §5, "A visitor taps “Post”", and C2's button. */
const WORDS = {
  bn: { post: 'পোস্ট করুন', lead: 'পোস্ট করতে DeshMap-এ যোগ দিন। আপনার বেছে নেওয়া নাম পোস্টের পাশে থাকবে।', facebookNo: 'Facebook-এ আপনি অনুমতি দেননি' },
  en: { post: 'Post', lead: 'Join DeshMap to post. The name you choose will stand beside your post.', facebookNo: 'You did not say yes on Facebook' },
} as const;

const made: E2eAccount[] = [];
const details: { way: Way; detail: string }[] = [];
/** A work with a pin, one without, by their record ids. Tests that run beside each other have a work of their own: a
    post one of them writes would push down the post another one is looking at. */
let work: string;
let unplaced: string;

test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');

test.beforeAll(async () => {
  const db = e2eDb();
  const mine = test.info().parallelIndex;
  [{ work }] = await db<{ work: string }[]>`
    select w.anchor_record_id as work from pub.work w join pub.work_place p using (work_id)
     where p.precision = 1 and p.feature_id is not null and w.anchor_record_id like 'C-%' and w.stage = 'under_way' order by w.work_id offset ${mine} limit 1`;
  [{ unplaced }] = await db<{ unplaced: string }[]>`
    select w.anchor_record_id as unplaced from pub.work w
     where w.anchor_record_id like 'C-%' and w.stage = 'under_way'
       and not exists (select 1 from pub.work_place p where p.work_id = w.work_id and p.precision <= 2) order by w.work_id offset ${mine} limit 1`;
});
test.afterAll(async () => {
  await cleanSignup({ accounts: made.map((a) => a.accountId), details: [...made.map(({ way, detail }) => ({ way, detail })), ...details] });
  await closeE2eDb();
});

/* ───────────── who ───────────── */

async function visitor(context: BrowserContext, baseURL: string, lang: Lang = 'bn') {
  const ip = `198.51.100.${randomInt(200, 240)}`; // a code may be sent ten times an hour to one address
  await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
  await context.addCookies([{ name: 'lang', value: lang, url: baseURL }]);
}

/** Somebody with an account; `signIn` puts this browser in it. */
async function account(way: Way = 'email'): Promise<E2eAccount> {
  const one = await e2eAccount({ way });
  made.push(one);
  return one;
}
const signIn = (context: BrowserContext, baseURL: string, who: E2eAccount) => context.addCookies([{ ...who.cookie, url: baseURL }]);

function newDetail(way: Way): string {
  const detail = randomDetail(way);
  details.push({ way, detail });
  return detail;
}
const newName = () => `e2e c6 ${randomBytes(3).toString('hex')}`;

/* ───────────── the page ───────────── */

const postButton = (page: Page) => page.getByTestId('contribute-entry').getByTestId('post-button');
const joinSheet = (page: Page) => page.getByTestId('join-sheet');
const postSheet = (page: Page) => page.getByTestId('post-sheet');

/** The address, and what this tab holds of a tap. */
const now = (page: Page) => page.evaluate((key) => ({ at: location.pathname + location.search + location.hash, kept: sessionStorage.getItem(key) }), KEPT);

/** The page as it was: at `at`, with nothing left of the tap. */
async function asItWas(page: Page, at: string) {
  await expect.poll(() => now(page)).toEqual({ at, kept: null });
}

/** Which of the tab's history entries is shown: a sheet takes one more and gives it back, so that Back never has to be pressed twice. */
const entryIndex = (page: Page) => page.evaluate(() => (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation.currentEntry.index);

/** Next draws the page anew from the server, as after a follow or a sign-in. The address must not come back. */
async function refresh(page: Page) {
  const answer = page.waitForResponse((r) => r.request().headers().rsc === '1' && new URL(r.url()).pathname === new URL(page.url()).pathname);
  await page.evaluate(() => (window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh());
  await (await answer).finished();
  await page.waitForTimeout(300);
}

/** Every request the page makes for the ways to join: the Join sheet asks each time it opens (twice in development, where React runs its effects twice). */
function asksForWays(page: Page): string[] {
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/api/auth/ways')) asked.push(r.url());
  });
  return asked;
}

/** Where the page stands, and who minds that on the way back from another page: the browser again, once a sheet is closed. */
const place = (page: Page) => page.evaluate(() => ({ y: Math.round(window.scrollY), by: history.scrollRestoration }));

async function tapPost(page: Page, lang: Lang = 'bn') {
  await postButton(page).click();
  await waysWithLead(page, lang);
}

async function waysWithLead(page: Page, lang: Lang = 'bn') {
  await expect(page.getByTestId('join-way-email')).toBeVisible({ timeout: 30_000 });
  await expect(joinSheet(page)).toHaveAttribute('data-step', 'ways');
  await expect(page.getByTestId('join-lead')).toHaveText(WORDS[lang].lead);
}

/** From the sheet's first step to the code, by the file sender's mail. */
async function byEmail(page: Page, email: string) {
  await page.getByTestId('join-way-email').click();
  await expect(joinSheet(page)).toHaveAttribute('data-step', 'address');
  await expect(page.getByTestId('join-lead')).toHaveCount(0); // the first step only
  await page.getByTestId('join-address-input').fill(email);
  const since = Date.now();
  await page.getByTestId('join-send').click();
  await expect(page.getByTestId('join-code-input')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('join-lead')).toHaveCount(0);
  const { code } = await readOutbox(email, { since });
  await page.getByTestId('join-code-input').fill(code!);
}

/** A new account's name; the account is made when the area step shows. */
async function chooseName(page: Page, name: string) {
  await expect(page.getByTestId('join-name')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('join-lead')).toHaveCount(0);
  await page.getByTestId('join-name-input').fill(name);
  await page.getByTestId('join-finish').click();
  await expect(page.getByTestId('join-area-skip')).toBeVisible({ timeout: 30_000 });
}

/** The rest of a new account's steps, both passed by with "Not now". */
async function notNow(page: Page) {
  await page.getByTestId('join-area-skip').click();
  await page.getByTestId('join-passkey-skip').click();
}

/** The action goes on: the page is drawn for this member and the post sheet is open, once. */
async function goesOn(page: Page, name: string, id = work) {
  await expect(postSheet(page)).toBeVisible({ timeout: 45_000 });
  await expect(postSheet(page)).toHaveCount(1);
  await expect(postSheet(page)).toHaveAttribute('data-page', `work:${id}`);
  // Signed in as this member, and the page does not tell the name: it is kept for reading offline, and a phone is often shared.
  const read = async (address: string) => (await page.request.get(address, { maxRetries: 2 })).text();
  expect(await read('/me')).toContain(name);
  expect(await read(page.url())).not.toContain(name);
  await expect(joinSheet(page)).toHaveCount(0);
}

/** The reader is where they tapped: Facebook brings the page back standing at its top. */
async function atTheButton(page: Page) {
  await expect(postButton(page)).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(500); // it stands far down a work's page
}

/** Nothing opened, and nothing is on its way. */
async function nothingOpens(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(400);
  await expect(page.locator('dialog')).toHaveCount(0);
}

/** The fake's dialog is told which made-up person answers, as Facebook would know. */
async function steer(page: Page, user: string) {
  await page.route(`${FAKE}/v27.0/dialog/oauth**`, (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set('fake_user', user);
    return route.continue({ url: url.href });
  });
}

async function answerOnFacebook(page: Page, answer: 'yes' | 'no', backTo = /^\/w\//) {
  await page.getByTestId('join-facebook').click();
  await page.waitForURL(`${FAKE}/**`, { timeout: 45_000 });
  await page.getByTestId(`fake-facebook-${answer}`).click();
  await page.waitForURL((url) => backTo.test(url.pathname), { timeout: 45_000 });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 60_000 });
}

/** The fixture forbids other hosts; the fake is the one meant here. */
function onlyTheFake(thirdParty: string[]) {
  expect(thirdParty.filter((u) => !u.startsWith(`${FAKE}/`))).toEqual([]);
  expect(thirdParty.length).toBeGreaterThan(0);
  thirdParty.length = 0;
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(400); // a sheet's rise
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/** The page's next drawing is held back until the answer is called. */
async function holdBack(page: Page, address: string): Promise<() => void> {
  let go = () => {};
  const held = new Promise<void>((resolve) => (go = resolve));
  await page.route(address, async (route) => {
    await held;
    await route.continue();
  });
  return go;
}

/* ───────────── the journeys ───────────── */

for (const lang of LANGS) {
  test.describe(`a visitor taps “Post” on a work’s page (${lang})`, () => {
    test.beforeEach(() => test.slow());

    test('joins with a code by email, and is back on the same page, signed in, with the post sheet open', async ({ page, context, baseURL }) => {
      await visitor(context, baseURL!, lang);
      const at = `/w/${work}?record=${work}`;
      await page.goto(at);
      await expect(postButton(page)).toHaveText(WORDS[lang].post);
      await postButton(page).scrollIntoViewIfNeeded();
      await shot(page, `${lang}-1-entry`);

      // Nothing of either sheet is in what the page has loaded: the Join sheet comes with the tap.
      await page.waitForLoadState('networkidle');
      const code = async () => {
        const urls = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\.js(\?|$)/.test(n)));
        return (await Promise.all([...new Set(urls)].map(async (u) => (await page.request.get(u)).text()))).filter((js) => js.includes('join-panel')).length;
      };
      expect(await code()).toBe(0);
      await page.evaluate(() => Object.assign(window, { __same: true }));
      const first = await entryIndex(page);
      await tapPost(page, lang);
      expect(await entryIndex(page)).toBe(first + 1);
      expect(await code()).toBeGreaterThan(0);

      // Why, said with the sheet's title to a screen reader too. The tap is in the address, for Facebook, and in this tab.
      await expect(joinSheet(page)).toHaveAccessibleDescription(WORDS[lang].lead);
      expect((await now(page)).at).toBe(`${at}&do=post`);
      expect(JSON.parse((await now(page)).kept!)).toMatchObject({ do: 'post', page: `/w/${work}` });
      await shot(page, `${lang}-2-join`);

      const name = newName();
      await byEmail(page, newDetail('email'));
      await chooseName(page, name);
      await expect(joinSheet(page)).not.toHaveAttribute('aria-describedby', /.+/);
      await notNow(page);

      await goesOn(page, name);
      await asItWas(page, at);
      expect(await entryIndex(page)).toBe(first + 1); // the post sheet's own
      expect(await page.evaluate(() => (window as unknown as { __same?: boolean }).__same)).toBe(true); // never left
      await shot(page, `${lang}-3-post-sheet`);

      // Closed, the page is the member's, and the tap is spent: not after a refresh, not after a reload.
      await page.getByTestId('post-close').click();
      await expect(postSheet(page)).toHaveCount(0);
      await expect(postButton(page)).toBeFocused();
      await expect.poll(() => entryIndex(page)).toBe(first);
      await refresh(page);
      await asItWas(page, at);
      await page.reload();
      await nothingOpens(page);
      await asItWas(page, at);
    });

    test('joins with Facebook: a new account chooses its name on the same page and goes on', async ({ page, context, baseURL, thirdParty }) => {
      await visitor(context, baseURL!, lang);
      await steer(page, newDetail('facebook'));
      const at = `/w/${work}?record=${work}`;
      await page.goto(at);
      await tapPost(page, lang);
      await answerOnFacebook(page, 'yes');

      const name = newName();
      await chooseName(page, name);
      expect((await now(page)).at).toBe(`${at}&do=post`); // the sheet's own entry
      await notNow(page);
      await goesOn(page, name);
      await asItWas(page, at);
      await page.getByTestId('post-close').click();
      await expect(postSheet(page)).toHaveCount(0);
      await atTheButton(page);
      onlyTheFake(thirdParty);
    });

    test('says no on Facebook, reads why nothing happened, tries again, and goes on', async ({ page, context, baseURL, thirdParty }) => {
      await visitor(context, baseURL!, lang);
      const member = await account('facebook');
      await steer(page, member.detail);
      const at = `/w/${work}`;
      await page.goto(at);
      await tapPost(page, lang);
      await answerOnFacebook(page, 'no');

      await waysWithLead(page, lang);
      await expect(page.getByTestId('join-error')).toContainText(WORDS[lang].facebookNo);
      expect((await now(page)).at).toBe(`${at}?do=post`); // still there for the second try
      await atTheButton(page);
      await shot(page, `${lang}-4-back-no`);

      // An account that is there already: "done", and no step in between.
      await answerOnFacebook(page, 'yes');
      await goesOn(page, member.displayName);
      await asItWas(page, at);
      await page.keyboard.press('Escape');
      await expect(postSheet(page)).toHaveCount(0);
      await expect(postButton(page)).toBeFocused();
      await atTheButton(page);
      // The router knows the address without `do` too: a refresh does not write the old one back.
      await refresh(page);
      await asItWas(page, at);
      onlyTheFake(thirdParty);
    });
  });
}

test('a link with a web address in it, which Facebook is not asked to bring back: the new account still gets its name step, and goes on', async ({ page, context, baseURL, thirdParty, problems, allowProblems }) => {
  test.slow();
  allowProblems.value = true; // the one refusal this is about: counted at the end
  await visitor(context, baseURL!);
  await steer(page, newDetail('facebook'));
  const asked: [string, number][] = [];
  page.on('response', (r) => {
    if (new URL(r.url()).pathname === '/api/auth/facebook/start') asked.push([(r.request().postDataJSON() as { returnTo: string }).returnTo, r.status()]);
  });
  const query = 'from=https%3A%2F%2Fexample.com%2Fnews';
  await page.goto(`/w/${work}?${query}`);
  await tapPost(page);
  await answerOnFacebook(page, 'yes');
  const name = newName();
  await chooseName(page, name);
  await notNow(page);
  await goesOn(page, name);
  await asItWas(page, `/w/${work}`);
  expect(asked).toEqual([
    [`/w/${work}?${query}&do=post`, 400],
    [`/w/${work}?do=post`, 200],
  ]);
  expect(problems).toEqual(['console: Failed to load resource: the server responded with a status of 400 (Bad Request)']);
  onlyTheFake(thirdParty);
});

/* ───────────── an address never acts ───────────── */

test.describe('an address that this tab did not make', () => {
  const ADDRESSES = ['?do=post', `?do=like.${ID}`, `?record=1&do=report.${ID}`, '?do=post&do=post', '?do=%3Cscript%3E', '?do=post#join=done', `?do=like.${ID}#join=done`, '?do=post#join=no', '?do=post#join=name'];
  const clean = (address: string) => `/w/${work}${address.includes('record') ? '?record=1' : ''}`;

  for (const who of ['a member', 'a visitor'] as const) {
    test(`opens nothing and does nothing for ${who}, and is gone from the address`, async ({ page, context, baseURL }) => {
      test.setTimeout(240_000);
      await visitor(context, baseURL!);
      if (who === 'a member') await signIn(context, baseURL!, await account());
      const writes: string[] = [];
      page.on('request', (r) => {
        // A work's page asks for its AI text by itself, with a server action (src/components/ai/actions.ts).
        const own = r.url().includes('/_next/') || r.url().includes('__nextjs') || 'next-action' in r.headers();
        if (!['GET', 'HEAD'].includes(r.method()) && !own) writes.push(`${r.method()} ${r.url()}`);
      });
      const asked = asksForWays(page);
      for (const address of ADDRESSES) {
        await test.step(address, async () => {
          await page.goto(`/w/${work}${address}`);
          await asItWas(page, clean(address));
          await nothingOpens(page);
        });
      }
      // Only the visitor with "name" makes the page ask the server, which knows of nobody joining here.
      expect(asked).toHaveLength(who === 'a visitor' ? 1 : 0);
      expect(writes).toEqual([]);

      // The router took the clean address for its own; and the button works as ever.
      await refresh(page);
      await asItWas(page, clean('?do=post'));
      await postButton(page).click();
      await expect(who === 'a member' ? postSheet(page) : joinSheet(page)).toBeVisible({ timeout: 30_000 });
    });
  }

  test('a tap on one work is not a tap on another, in the same tab', async ({ page, context, baseURL }) => {
    test.slow();
    await visitor(context, baseURL!);
    await page.goto(`/w/${work}`);
    await tapPost(page);
    // Left with the sheet open; somebody signs in here; then a link to another work.
    await signIn(context, baseURL!, await account());
    await page.goto(`/w/${unplaced}?do=post#join=done`);
    await asItWas(page, `/w/${unplaced}`);
    await nothingOpens(page);
    // And the tap is spent: the first work's own address does nothing any more either.
    await page.goto(`/w/${work}?do=post#join=done`);
    await asItWas(page, `/w/${work}`);
    await nothingOpens(page);
  });

  test('the same address in a second tab does nothing there', async ({ page, context, baseURL }) => {
    test.slow();
    await visitor(context, baseURL!);
    await page.goto(`/w/${work}`);
    await tapPost(page);
    const second = await context.newPage();
    await second.goto(page.url());
    await expect.poll(() => now(second)).toEqual({ at: `/w/${work}`, kept: null });
    await nothingOpens(second);
    await second.close();
    // The first tab still holds its own.
    expect((await now(page)).kept).not.toBeNull();
    await expect(joinSheet(page)).toBeVisible();
  });
});

/* ───────────── the sheet closes, and the page is as it was ───────────── */

test.describe('without joining', () => {
  test('every way to close the Join sheet leaves the page as it was, with the focus on the button', async ({ page, context, baseURL }) => {
    test.slow();
    await visitor(context, baseURL!);
    // As after a tap on a link within the page, which leaves a history entry that Next's router knows nothing of.
    await page.goto(`/w/${work}?record=${work}`);
    const jump = page.locator('a[href^="#record-"]').first();
    const at = `/w/${work}?record=${work}${await jump.getAttribute('href')}`;
    await jump.click();
    await asItWas(page, at);
    const ways: [string, () => Promise<unknown>][] = [
      ['the cross', () => page.getByTestId('join-close').click()],
      ['Escape', () => page.keyboard.press('Escape')],
      ['the backdrop', () => page.touchscreen.tap(180, 12)],
      ['the phone’s Back', () => page.goBack()],
    ];
    for (const [name, close] of ways) {
      await test.step(name, async () => {
        const first = await entryIndex(page);
        await postButton(page).scrollIntoViewIfNeeded();
        const stood = await place(page);
        await tapPost(page);
        expect((await now(page)).at).toBe(`/w/${work}?record=${work}&do=post`);
        await close();
        await expect(joinSheet(page)).toHaveCount(0);
        await asItWas(page, at);
        await expect(postButton(page)).toBeFocused();
        await page.waitForTimeout(300); // Chrome looks at the fragment a frame or two later
        await expect(postButton(page)).toBeFocused();
        expect(await place(page)).toEqual(stood);
        await expect.poll(() => entryIndex(page)).toBe(first);
      });
    }
    // The router never took the sheet's address for the page's: drawn again, the page stands at the address
    // the router knows (the jump was none of its business), and nothing of the tap comes back.
    await refresh(page);
    await asItWas(page, `/w/${work}?record=${work}`);
    await atTheButton(page);

    // And joining after such a jump leaves the reader where they were.
    await jump.click();
    await asItWas(page, at);
    const member = await account();
    await tapPost(page);
    await byEmail(page, member.detail);
    await goesOn(page, member.displayName);
    await page.keyboard.press('Escape');
    await expect(postSheet(page)).toHaveCount(0);
    await atTheButton(page);
    await asItWas(page, `/w/${work}?record=${work}`);
    await context.clearCookies({ name: 'dm_session' });

    // With no fragment in the way the page has not moved by a pixel.
    await page.goto(`/w/${work}?record=${work}`);
    await postButton(page).scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    const y = await page.evaluate(() => window.scrollY);
    await tapPost(page);
    await page.goBack();
    await expect(postButton(page)).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(y);

    // Forward goes to where the sheet stood: nothing opens there, and a load of it finds a spent tap.
    await page.goForward();
    await nothingOpens(page);
    await page.reload();
    await nothingOpens(page);
    await asItWas(page, `/w/${work}?record=${work}`);
    // The sheet still works from there, and closes back to the page.
    await tapPost(page);
    expect((await now(page)).at).toBe(`/w/${work}?record=${work}&do=post`);
    await page.keyboard.press('Escape');
    await expect(joinSheet(page)).toHaveCount(0);
    await expect.poll(async () => (await now(page)).at).not.toContain('do=');
  });

  test('the second tap of a double tap does nothing in the sheet that has just opened', async ({ page, context, baseURL }) => {
    test.slow();
    await visitor(context, baseURL!);
    await page.goto(`/w/${work}`);
    await tapPost(page); // the sheet's code is here from now on
    await page.keyboard.press('Escape');
    await expect(joinSheet(page)).toHaveCount(0);
    // The cross is there at once: if a second tap counted, it would close the sheet. A first tap does.
    const second = (detail: number) =>
      page.evaluate(async (n) => {
        const part = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
        part('post-button')!.click();
        while (!part('join-close')) await new Promise(requestAnimationFrame);
        part('join-close')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: n }));
      }, detail);
    await second(2);
    await waysWithLead(page);
    await page.waitForTimeout(600); // later, a second click means what it does anywhere
    await page.getByTestId('join-close').dblclick();
    await expect(joinSheet(page)).toHaveCount(0);
    await second(1);
    await expect(joinSheet(page)).toHaveCount(0);
  });

  test('a page drawn again under the open sheet: Facebook still knows the way back, and a new account gets its name step', async ({ page, context, baseURL, thirdParty }) => {
    test.slow();
    await visitor(context, baseURL!);
    await steer(page, newDetail('facebook'));
    await page.goto(`/w/${work}`);
    await tapPost(page);
    await refresh(page); // the router writes its own address, without `do`
    await expect.poll(async () => (await now(page)).at).toBe(`/w/${work}`);
    await answerOnFacebook(page, 'yes');
    const name = newName();
    await chooseName(page, name);
    await notNow(page);
    await goesOn(page, name);
    onlyTheFake(thirdParty);
  });

  test('a member needs no Join sheet, and closes the post sheet the same four ways', async ({ page, context, baseURL }) => {
    test.slow();
    await visitor(context, baseURL!);
    const member = await account();
    await signIn(context, baseURL!, member);
    const asked = asksForWays(page);
    await page.goto(`/w/${work}#records`);
    const first = await entryIndex(page);
    const ways = [() => page.getByTestId('post-close').click(), () => page.keyboard.press('Escape'), () => page.touchscreen.tap(180, 12), () => page.goBack()];
    await postButton(page).scrollIntoViewIfNeeded();
    const stood = await place(page);
    for (const close of ways) {
      await postButton(page).dblclick(); // a double tap opens one, and its second tap does not close it
      await goesOn(page, member.displayName);
      await close();
      await expect(postSheet(page)).toHaveCount(0);
      await asItWas(page, `/w/${work}#records`);
      await page.waitForTimeout(300);
      await expect(postButton(page)).toBeFocused();
      expect(await place(page)).toEqual(stood);
      await expect.poll(() => entryIndex(page)).toBe(first);
    }
    expect(asked).toEqual([]);
  });
});

/* ───────────── in the middle ───────────── */

test.describe('in the middle of joining', () => {
  test.beforeEach(() => test.slow());

  test('loaded again before the sign-in: the Join sheet is there again; after it: the post sheet', async ({ page, context, baseURL }) => {
    await visitor(context, baseURL!);
    const at = `/w/${work}`;
    await page.goto(at);
    await tapPost(page);
    await page.getByTestId('join-way-email').click();
    await expect(joinSheet(page)).toHaveAttribute('data-step', 'address');
    await page.reload();
    await waysWithLead(page);
    await page.keyboard.press('Escape');
    await asItWas(page, at);
    await expect(postButton(page)).toBeFocused();

    await tapPost(page);
    const name = newName();
    await byEmail(page, newDetail('email'));
    await chooseName(page, name); // the account is made; the area step shows
    await page.reload();
    await goesOn(page, name);
    await asItWas(page, at);
  });

  test('closed with the cross once the account is made: signed in, so it goes on', async ({ page, context, baseURL }) => {
    await visitor(context, baseURL!);
    await page.goto(`/w/${work}`);
    await tapPost(page);
    const name = newName();
    await byEmail(page, newDetail('email'));
    await chooseName(page, name);
    await page.getByTestId('join-close').click();
    await goesOn(page, name);
    await asItWas(page, `/w/${work}`);
  });

  test('signed in meanwhile in another tab: the tap notices, and goes on as whoever that is', async ({ page, context, baseURL }) => {
    await visitor(context, baseURL!);
    await page.goto(`/w/${work}`);
    const member = await account();
    await signIn(context, baseURL!, member);
    await postButton(page).click();
    await goesOn(page, member.displayName);
    await asItWas(page, `/w/${work}`);
  });

  test('the button says that it is on its way while the page comes back, and a second tap opens nothing more', async ({ page, context, baseURL }) => {
    await visitor(context, baseURL!);
    await page.goto(`/w/${work}`);
    const member = await account();
    const asked = asksForWays(page);
    await tapPost(page);
    const go = await holdBack(page, `**/w/${work}?*`);
    await byEmail(page, member.detail);
    await expect(joinSheet(page)).toHaveCount(0, { timeout: 30_000 });
    await expect(postButton(page)).toHaveAttribute('aria-busy', 'true');
    await expect(postButton(page)).toBeFocused();
    const once = asked.length;
    await postButton(page).click();
    await page.waitForTimeout(400);
    await expect(page.locator('dialog')).toHaveCount(0);
    expect(asked).toHaveLength(once); // nor one that opened and closed again
    go();
    await goesOn(page, member.displayName);
    await expect(postButton(page)).not.toHaveAttribute('aria-busy', /.*/);
  });
});

/* ───────────── a tab that keeps nothing ───────────── */

test.describe('a browser that refuses sessionStorage', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    test.slow();
    await visitor(context, baseURL!);
    await context.addInitScript(() =>
      Object.defineProperty(window, 'sessionStorage', {
        get() {
          throw new DOMException('refused', 'SecurityError');
        },
      }),
    );
  });
  const at = (page: Page) => page.evaluate(() => location.pathname + location.search + location.hash);

  test('a code by email still goes on', async ({ page }) => {
    await page.goto(`/w/${work}`);
    await tapPost(page);
    const member = await account();
    await byEmail(page, member.detail);
    await goesOn(page, member.displayName);
    await expect.poll(() => at(page)).toBe(`/w/${work}`);
  });

  test('Facebook’s new account still gets its name, and then “Post” is one more tap', async ({ page, thirdParty }) => {
    await steer(page, newDetail('facebook'));
    await page.goto(`/w/${work}`);
    await tapPost(page);
    await answerOnFacebook(page, 'yes');
    const name = newName();
    await chooseName(page, name);
    expect(await at(page)).toBe(`/w/${work}`);
    await notNow(page);
    await expect(joinSheet(page)).toHaveCount(0);
    await nothingOpens(page); // nobody can say that the tap was made here
    await postButton(page).click();
    await goesOn(page, name);
    onlyTheFake(thirdParty);
  });

  test('Facebook’s “done” signs in and opens nothing', async ({ page, thirdParty }) => {
    const member = await account('facebook');
    await steer(page, member.detail);
    await page.goto(`/w/${work}`);
    await tapPost(page);
    await answerOnFacebook(page, 'yes');
    await expect.poll(() => at(page)).toBe(`/w/${work}`);
    await nothingOpens(page);
    await postButton(page).click();
    await goesOn(page, member.displayName);
    onlyTheFake(thirdParty);
  });
});

/* ───────────── two buttons ───────────── */

test.describe('two “Post” buttons on one page', () => {
  test.beforeEach(() => test.slow());
  const buttons = (page: Page) => page.locator('#post').getByTestId('post-button');

  test('both tapped at once open one sheet, joining goes on once, at the one that was tapped', async ({ page, context, baseURL }) => {
    await visitor(context, baseURL!);
    await page.goto('/styleguide');
    await expect(buttons(page)).toHaveCount(2);
    const member = await account();
    // The second first: the sheet's code is still on its way when the first is tapped.
    await buttons(page).evaluateAll((all) => all.reverse().forEach((b) => (b as HTMLButtonElement).click()));
    await waysWithLead(page);
    await expect(joinSheet(page)).toHaveCount(1);
    await byEmail(page, member.detail);
    await expect(postSheet(page)).toBeVisible({ timeout: 45_000 });
    await expect(postSheet(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(postSheet(page)).toHaveCount(0);
    await expect(buttons(page).nth(1)).toBeFocused();
    await asItWas(page, '/styleguide');

    await buttons(page).evaluateAll((all) => all.forEach((b) => (b as HTMLButtonElement).click()));
    await expect(postSheet(page)).toBeVisible();
    await expect(postSheet(page)).toHaveCount(1);
    await page.goBack();
    await expect(postSheet(page)).toHaveCount(0);
    await expect(buttons(page).nth(0)).toBeFocused();
    await asItWas(page, '/styleguide');
  });

  test('while the page comes back for the one, a tap on the other opens nothing', async ({ page, context, baseURL }) => {
    await visitor(context, baseURL!);
    await page.goto('/styleguide');
    const member = await account();
    const asked = asksForWays(page);
    await buttons(page).nth(0).click();
    await waysWithLead(page);
    const go = await holdBack(page, '**/styleguide?*');
    await byEmail(page, member.detail);
    await expect(joinSheet(page)).toHaveCount(0, { timeout: 30_000 });
    await expect(buttons(page).nth(0)).toHaveAttribute('aria-busy', 'true');
    const once = asked.length;
    await buttons(page).nth(1).click();
    await page.waitForTimeout(400);
    await expect(page.locator('dialog')).toHaveCount(0);
    expect(asked).toHaveLength(once);
    go();
    await expect(postSheet(page)).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('dialog')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await nothingOpens(page);
    await asItWas(page, '/styleguide');
  });

  test('one way back from Facebook opens one sheet', async ({ page, context, baseURL, thirdParty }) => {
    await visitor(context, baseURL!);
    const member = await account('facebook');
    await steer(page, member.detail);
    await page.goto('/styleguide');
    await buttons(page).nth(1).click();
    await waysWithLead(page);
    await page.getByTestId('join-facebook').click();
    await page.waitForURL(`${FAKE}/**`, { timeout: 45_000 });
    await page.getByTestId('fake-facebook-yes').click();
    await expect(postSheet(page)).toBeVisible({ timeout: 60_000 });
    await expect(postSheet(page)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await nothingOpens(page);
    await asItWas(page, '/styleguide');
    onlyTheFake(thirdParty);
  });
});

/* ───────────── the entry ───────────── */

test('“Have you seen this work yourself?” offers a post, the place and the site check, and no form for photos or reports', async ({ page, context, baseURL }) => {
  test.slow();
  await visitor(context, baseURL!, 'en');
  await page.goto(`/w/${work}`);
  const entry = page.getByTestId('contribute-entry');
  await expect(entry.getByRole('heading')).toHaveText('Have you seen this work yourself?');
  const offered = () => entry.locator('button, a').evaluateAll((all) => all.map((el) => el.getAttribute('data-testid')));
  expect(await offered()).toEqual(['post-button', 'contribute-pin', 'contribute-confirm']);
  await expect(entry.getByTestId('contribute-pin')).toHaveAttribute('href', new RegExp(`${work}.*pin`));
  await expect(entry.getByTestId('contribute-confirm')).toHaveAttribute('href', new RegExp(`${work}.*confirm`));

  // The phone keeps the pages it has seen for reading offline (public/sw.js isPrivatePage), a member's too.
  const kept = async () => !/\bdata-dm-private\b/.test(await (await page.request.get(`/w/${work}`)).text());
  expect(await kept()).toBe(true);

  // A work with nothing on the map to check, for a member: the same, without the check.
  await signIn(context, baseURL!, await account());
  await page.goto(`/w/${unplaced}`);
  expect(await offered()).toEqual(['post-button', 'contribute-pin']);
  expect(await kept()).toBe(true);
});

/* ───────────── a heart, a comment (card 14) ───────────── */

test.describe('a visitor taps a heart, or the box for a comment', () => {
  const LEAD = {
    bn: { like: 'লাইক দিতে DeshMap-এ যোগ দিন। কে লাইক দিয়েছেন, তা কাউকে দেখানো হয় না।', comment: 'মন্তব্য করতে DeshMap-এ যোগ দিন। আপনার বেছে নেওয়া নাম মন্তব্যের পাশে থাকবে।' },
    en: { like: 'Join DeshMap to like a post. Who liked it is shown to nobody.', comment: 'Join DeshMap to comment. The name you choose will stand beside your comment.' },
  } as const;
  const OUT = {
    bn: { heart: 'আপনি বেরিয়ে গেছেন। আগে আবার ঢুকুন।', box: 'আপনি বেরিয়ে গেছেন। মন্তব্য করতে আবার ঢুকুন।' },
    en: { heart: 'You are signed out. Sign in again first.', box: 'You are signed out. Sign in again to comment.' },
  } as const;
  let author: E2eAccount;
  let postId: string;
  test.beforeEach(async () => {
    test.slow();
    author = await e2eAccount();
    ({ postId } = await seedPost({ accountId: author.accountId, page: { kind: 'work', id: work }, body: `e2e heart ${author.accountId}` }));
  });
  test.afterEach(async () => {
    if (!author) return; // not run on this screen
    await cleanPosts({ accounts: [author.accountId] });
    await cleanSignup({ accounts: [author.accountId], details: [author] });
  });

  const heart = (page: Page) => page.locator(`[data-post="${postId}"]`).getByTestId('post-like');
  const likes = async () => {
    const [row] = await e2eDb()<{ kept: number; rows: number }[]>`
      select like_count as kept, (select count(*)::int from app.post_like l where l.post_id = p.post_id) as rows from app.post p where post_id = ${postId}`;
    return row;
  };
  async function withLead(page: Page, lead: string) {
    await expect(page.getByTestId('join-way-email')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('join-lead')).toHaveText(lead);
    await expect(joinSheet(page)).toHaveCount(1);
  }
  async function given(page: Page, words: string) {
    await expect(heart(page)).toHaveAttribute('aria-pressed', 'true', { timeout: 45_000 });
    await expect(heart(page)).toHaveText(words);
    await expect(heart(page)).toBeInViewport();
    await expect.poll(likes, { timeout: 30_000 }).toEqual({ kept: 1, rows: 1 }); // the heart is ahead of the server
    await nothingOpens(page);
    await expect(heart(page)).toHaveAttribute('aria-pressed', 'true');
    expect(await likes(), 'and it stays one').toEqual({ kept: 1, rows: 1 });
  }

  for (const lang of LANGS) {
    test(`joining from the heart gives exactly one like, by a code (${lang})`, async ({ page, context, baseURL }) => {
      await visitor(context, baseURL!, lang);
      await page.goto(`/w/${work}`);
      const member = await account();
      await heart(page).click();
      await withLead(page, LEAD[lang].like);
      expect((await now(page)).at).toBe(`/w/${work}?do=like.${postId}`);
      expect(await likes()).toEqual({ kept: 0, rows: 0 });
      await byEmail(page, member.detail);
      await given(page, lang === 'bn' ? '১টি লাইক' : '1 like');
      await expect(heart(page)).toBeFocused();
      await asItWas(page, `/w/${work}`);
      await refresh(page);
      await given(page, lang === 'bn' ? '১টি লাইক' : '1 like');
    });
  }

  test('joining from the heart by Facebook gives one, and never takes back one that was given before', async ({ page, context, baseURL, thirdParty }) => {
    await visitor(context, baseURL!, 'en');
    const member = await account('facebook');
    await steer(page, member.detail);
    for (const before of ['none yet', 'one given before']) {
      await test.step(before, async () => {
        await page.goto(`/w/${work}`);
        await expect(heart(page)).toHaveAttribute('aria-pressed', 'false');
        await heart(page).click();
        await withLead(page, LEAD.en.like);
        await answerOnFacebook(page, 'yes');
        await given(page, '1 like');
        await asItWas(page, `/w/${work}`);
        await context.clearCookies({ name: member.cookie.name });
      });
    }
    onlyTheFake(thirdParty);
  });

  // "Post" stands beside the hearts there, and step 2's Join line: one of them reads the address (card 13b).
  for (const way of ['a code', 'Facebook'] as const) {
    test(`joining from a heart in the feed gives exactly one like there, by ${way}`, async ({ page, context, baseURL, thirdParty }) => {
      const [{ upazila }] = await e2eDb()<{ upazila: string }[]>`select upazila_id as upazila from pub.work where anchor_record_id = ${work}`;
      const feed = `/?place=${upazila}&pane=stories`;
      await visitor(context, baseURL!, 'en');
      const member = await account(way === 'Facebook' ? 'facebook' : 'email');
      await page.goto(feed);
      await expect(page.getByTestId('feed-join')).toBeVisible({ timeout: 30_000 });
      await heart(page).click();
      await withLead(page, LEAD.en.like);
      expect((await now(page)).at).toBe(`${feed}&do=like.${postId}`);
      if (way === 'a code') await byEmail(page, member.detail);
      else {
        await steer(page, member.detail);
        await answerOnFacebook(page, 'yes', /^\/$/);
        onlyTheFake(thirdParty);
      }
      await given(page, '1 like');
      await asItWas(page, feed);
      await expect(page.getByTestId('feed-join')).toHaveCount(0);
    });
  }

  /** A work's page of its own, where 22 newer posts have pushed this one out of the first 20; open, with the older ones loaded. */
  async function amongTheOlder(page: Page, nth: number): Promise<string> {
    const [{ id }] = await e2eDb()<{ id: string }[]>`select anchor_record_id as id from pub.work where anchor_record_id like 'C-%' and upazila_id is not null order by work_id desc limit 1 offset ${400 + nth}`;
    const yesterday = Date.now() - 86_400_000;
    const seed = async (minute: number) => (await seedPost({ accountId: author.accountId, page: { kind: 'work', id }, body: `e2e minute ${minute}`, createdAt: new Date(yesterday + minute * 60_000) })).postId;
    postId = await seed(0);
    for (let minute = 1; minute <= 22; minute++) await seed(minute);
    await page.goto(`/w/${id}`);
    await page.getByTestId('posts-older-button').click();
    await expect(page.getByTestId('post-card')).toHaveCount(23);
    return id;
  }

  test('joining from the heart of an older post gives the like there, and the list stays as long as it was', async ({ page, context, baseURL }) => {
    await visitor(context, baseURL!, 'en');
    const id = await amongTheOlder(page, 0);
    const member = await account();
    await heart(page).click();
    await withLead(page, LEAD.en.like);
    await byEmail(page, member.detail);
    await given(page, '1 like');
    await expect(page.getByTestId('post-card')).toHaveCount(23);
    await asItWas(page, `/w/${id}`);
  });

  for (const who of ['a member', 'somebody new'] as const) {
    test(`from there by Facebook the page comes back without that post: the like is given at the post’s own address (${who})`, async ({ page, context, baseURL, thirdParty }) => {
      await visitor(context, baseURL!, 'en');
      const id = await amongTheOlder(page, who === 'a member' ? 1 : 2);
      await steer(page, who === 'a member' ? (await account('facebook')).detail : newDetail('facebook'));
      await heart(page).click();
      await withLead(page, LEAD.en.like);
      if (who === 'a member') {
        // "No" at first: the Join sheet opens again, at another button of the page, without that one's own line.
        await answerOnFacebook(page, 'no');
        await expect(page.getByTestId('join-way-email')).toBeVisible({ timeout: 30_000 });
        await expect(joinSheet(page)).toContainText(WORDS.en.facebookNo);
        await expect(page.getByTestId('join-lead')).toHaveCount(0);
        await expect.poll(() => now(page).then(({ at }) => at)).toBe(`/w/${id}?do=like.${postId}`);
      }
      await answerOnFacebook(page, 'yes');
      if (who === 'somebody new') {
        await chooseName(page, newName());
        await expect(heart(page)).toHaveCount(0);
        await notNow(page);
      }
      await page.waitForURL(`**/p/${postId}`, { timeout: 45_000 });
      await given(page, '1 like');
      await asItWas(page, `/p/${postId}`);
      await page.goBack(); // one step, to the page where it was tapped
      await page.waitForURL(`**/w/${id}`);
      await expect(page.getByTestId('post-card').first()).toBeVisible();
      await asItWas(page, `/w/${id}`);
      await nothingOpens(page);
      onlyTheFake(thirdParty);
    });
  }

  // The map's sheet of the place lies under the feed, and its copy of the post never gets a heart (card 16).
  test('nor does a copy in the map’s sheet keep the like of an older post in the feed waiting', async ({ page, context, baseURL, thirdParty }) => {
    const [{ id: place }] = await e2eDb()<{ id: string }[]>`
      select place_id as id from pub.place p where tier = 'upazila' and status = 'current' and not exists (select 1 from app.post o where o.page_kind = 'place' and o.page_id = p.place_id)
       order by md5(place_id || 'heartless') limit 1`;
    ({ postId } = await seedPost({ accountId: author.accountId, page: { kind: 'place', id: place }, body: 'e2e forty days ago', createdAt: new Date(Date.now() - 40 * 86_400_000) }));
    await visitor(context, baseURL!, 'en');
    await steer(page, (await account('facebook')).detail);
    await page.goto(`/?place=${place}&pane=stories`);
    await expect(page.getByTestId('map-sheet-posts').locator(`[data-post="${postId}"]`)).toBeAttached({ timeout: 30_000 });
    await page.getByTestId('now-older').click({ timeout: 30_000 });
    await heart(page).click();
    await withLead(page, LEAD.en.like);
    await answerOnFacebook(page, 'yes', /^\/$/);
    await page.waitForURL(`**/p/${postId}`, { timeout: 45_000 });
    await given(page, '1 like');
    onlyTheFake(thirdParty);
  });

  test('an address with a like in it gives none, to a member or a visitor', async ({ page, context, baseURL }) => {
    await visitor(context, baseURL!, 'en');
    for (const who of ['a visitor', 'a member']) {
      if (who === 'a member') await signIn(context, baseURL!, await account());
      for (const path of [`/p/${postId}`, `/w/${work}`]) {
        for (const act of [`like.${postId}`, `comment.${postId}`]) {
          for (const end of ['', '#join=done']) {
            await page.goto(`${path}?do=${act}${end}`);
            await asItWas(page, path);
            await expect(heart(page)).toHaveAttribute('aria-pressed', 'false');
          }
        }
      }
      await nothingOpens(page);
      await expect(page.getByTestId('comment-box')).toHaveCount(0);
      expect(await likes(), who).toEqual({ kept: 0, rows: 0 });
    }
  });

  test('two things to tap on one page: the sheet’s own address says what was tapped last', async ({ page, context, baseURL }) => {
    await visitor(context, baseURL!);
    await page.goto(`/w/${work}`);
    await tapPost(page);
    expect((await now(page)).at).toBe(`/w/${work}?do=post`);
    await page.goBack();
    await expect(joinSheet(page)).toHaveCount(0);
    // Forward leads to the entry the first sheet has left behind, with nothing open on it.
    await page.goForward();
    await nothingOpens(page);
    await heart(page).click();
    await withLead(page, LEAD.bn.like);
    await expect.poll(() => now(page).then(({ at }) => at)).toBe(`/w/${work}?do=like.${postId}`);
    const member = await account();
    await byEmail(page, member.detail);
    await given(page, '১টি লাইক'); // and no post sheet
  });

  for (const lang of LANGS) {
    test(`joining from “Write a comment” opens the box, under the member’s name (${lang})`, async ({ page, context, baseURL }) => {
      await visitor(context, baseURL!, lang);
      await page.goto(`/p/${postId}`);
      const member = await account();
      await page.getByTestId('comment-button').click();
      await withLead(page, LEAD[lang].comment);
      expect((await now(page)).at).toBe(`/p/${postId}?do=comment.${postId}`);
      await byEmail(page, member.detail);
      await expect(page.getByTestId('comment-words')).toBeFocused({ timeout: 45_000 });
      await expect(page.getByTestId('comment-who')).toContainText(member.displayName, { timeout: 30_000 });
      await asItWas(page, `/p/${postId}`);
      expect(await likes()).toEqual({ kept: 0, rows: 0 });
    });

    test(`signed out meanwhile, a member taps the heart: the sheet opens, and back in there is one like; but none is taken back that way (${lang})`, async ({ page, context, baseURL, allowProblems }) => {
      allowProblems.value = true; // 401
      await visitor(context, baseURL!, lang);
      const member = await account();
      await signIn(context, baseURL!, member);
      await page.goto(`/w/${work}`);
      const line = page.locator(`[data-post="${postId}"]`).getByTestId('post-like-problem');
      const count = lang === 'bn' ? '১টি লাইক' : '1 like';
      await context.clearCookies({ name: member.cookie.name });
      await heart(page).click();
      await withLead(page, LEAD[lang].like);
      await expect(line).toHaveText(OUT[lang].heart);
      await expect(heart(page)).toHaveAttribute('aria-pressed', 'false');
      expect(await likes()).toEqual({ kept: 0, rows: 0 });
      await byEmail(page, member.detail);
      await given(page, count);
      await expect(line).toBeEmpty();
      await asItWas(page, `/w/${work}`);

      // Signed out again. This tap takes the like back: whoever signs in next has not asked for one.
      await context.clearCookies({ name: member.cookie.name });
      await heart(page).click();
      await expect(line).toHaveText(OUT[lang].heart);
      await expect(heart(page)).toHaveAttribute('aria-pressed', 'false', { timeout: 30_000 }); // drawn for a visitor
      await expect(heart(page)).toHaveText(count);
      await nothingOpens(page);
      expect(await likes()).toEqual({ kept: 1, rows: 1 });
      // Signed in again elsewhere on the page or in another tab, nobody is told any more that they are signed out.
      await signIn(context, baseURL!, member);
      await refresh(page);
      await expect(heart(page)).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
      await expect(line).toBeEmpty();
      await context.clearCookies({ name: member.cookie.name });
      await refresh(page);
      await expect(heart(page)).toHaveAttribute('aria-pressed', 'false', { timeout: 30_000 });
      // The next tap is a visitor's. The sheet closed without joining leaves no entry of its own behind: one Back leaves the page.
      await heart(page).click();
      await withLead(page, LEAD[lang].like);
      await expect(line).toBeEmpty();
      await page.keyboard.press('Escape');
      await asItWas(page, `/w/${work}`);
      await page.goBack();
      expect(page.url()).toBe('about:blank');
    });

    test(`signed out while writing a comment: the way back in is in the box, and the words are still there (${lang})`, async ({ page, context, baseURL, allowProblems }) => {
      allowProblems.value = true; // 401
      await visitor(context, baseURL!, lang);
      const member = await account();
      await signIn(context, baseURL!, member);
      await page.goto(`/p/${postId}`);
      const [words, who, problem] = [page.getByTestId('comment-words'), page.getByTestId('comment-who'), page.getByTestId('comment-problem')];
      await page.getByTestId('comment-button').click();
      await expect(who).toContainText(member.displayName, { timeout: 30_000 });
      await words.fill('আমার কথা');
      await context.clearCookies({ name: member.cookie.name });
      await page.getByTestId('comment-send').click();
      await expect(problem).toHaveText(OUT[lang].box);
      await expect(who).not.toContainText(member.displayName);
      for (const how of ['closed without', 'signed in']) {
        await page.getByTestId('comment-sign-in').click();
        await withLead(page, LEAD[lang].comment);
        if (how === 'signed in') await byEmail(page, member.detail);
        else await page.keyboard.press('Escape');
        await asItWas(page, `/p/${postId}`);
        await expect(words).toHaveValue('আমার কথা');
      }
      await expect(who).toContainText(member.displayName, { timeout: 45_000 });
      await expect(problem).toBeEmpty();
      await expect(words).toBeFocused();
      await page.getByTestId('comment-send').click();
      await expect(page.getByTestId('comment-body')).toHaveText('আমার কথা');
      await page.goBack();
      expect(page.url()).toBe('about:blank');
    });
  }
});
