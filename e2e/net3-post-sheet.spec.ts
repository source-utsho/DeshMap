import { randomBytes } from 'node:crypto';
import type { Browser, BrowserContext, Page, Route } from '@playwright/test';
import { cleanSignup, e2eAccount, readOutbox, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb, testIp } from '../src/lib/contrib/testing/e2e';
import { formatTime } from '../src/lib/format';
import { rateLimit } from '../src/lib/http/rate-limit';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { cleanPosts, refuseLive } from '../src/lib/posts/testing';
import { expect, PREVIEW_KEY, test } from './fixtures';

// Network step 3, card 7: the post sheet, words only (docs/specs/network-3-posts, C4, C5, C6, and C8
// and C20 as far as a screen shows them). Run with E2E_NET3=1. How a visitor joins first is
// net3-join-action.spec.ts; what the draft does with a key and an answer is post-draft.test.ts.
//
// Every member is this spec's own ("e2e…") and goes with its posts. Each test posts on a page of its own.
// SHEET_SHOTS=<dir> writes a picture of each state of the sheet into <dir>.

const SHOTS = process.env.SHEET_SHOTS;
const FAKE = `http://127.0.0.1:${process.env.E2E_FB_PORT}`;

/** SPEC §5, letter by letter, and the words of this card. */
const WORDS = {
  bn: {
    post: 'পোস্ট করুন',
    everybody: (name: string) => `পোস্ট করলেই সবাই দেখবেন, “${name}” নামে।`,
    private: 'সাধারণ কোনো মানুষের ফোন নম্বর, পরিচয়পত্র নম্বর বা বাড়ির ঠিকানা লিখবেন না।',
    rules: 'পোস্টের নিয়ম',
    sent: 'পোস্ট হয়ে গেছে। এখন সবাই দেখতে পাচ্ছেন।',
    notShown: 'পোস্টটি DeshMap পেয়েছে। এখন সবাই দেখতে পাচ্ছেন না।',
    again: 'আবার চেষ্টা করুন',
    signIn: 'ঢুকুন',
    lead: 'পোস্ট করতে DeshMap-এ যোগ দিন। আপনার বেছে নেওয়া নাম পোস্টের পাশে থাকবে।',
    failed: 'এটি খোলা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চাপুন।',
    over: '১টি অক্ষর বেশি হয়েছে',
    heavy: 'এত চিহ্ন একটি পোস্টে ধরে না। একটু ছোট করুন।',
  },
  en: {
    post: 'Post',
    everybody: (name: string) => `As soon as you post, everybody sees it, under the name “${name}”.`,
    private: 'Do not write a private person’s phone number, ID number or home address.',
    rules: 'Rules for posts',
    sent: 'Posted. It is live for everyone now.',
    notShown: 'DeshMap has your post. Not everybody can see it now.',
    again: 'Try again',
    signIn: 'Sign in',
    lead: 'Join DeshMap to post. The name you choose will stand beside your post.',
    failed: 'This could not be opened. Check the internet connection and tap again.',
    over: '1 letter too many',
    heavy: 'One post cannot hold so many signs. Make it a little shorter.',
  },
} as const;
const digits = (n: number, lang: Lang) => (lang === 'bn' ? String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]!) : String(n));

const members: E2eAccount[] = [];
let pages: { firms: string[]; work: { id: string; bn: string; en: string }; office: string };

test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');
test.beforeEach(() => test.slow()); // the dev server builds each page as it is first asked for

test.beforeAll(async () => {
  const db = e2eDb();
  await refuseLive(db);
  // Firms without a post, drawn by lot: each test takes one of its own, and the workers do not meet.
  const firms = await db<{ id: string }[]>`
    select f.firm_id::text as id from pub.firm f
     where exists (select 1 from pub.work w where w.firm_id = f.firm_id) and not exists (select 1 from app.post p where p.page_kind = 'firm' and p.page_id = f.firm_id::text)
     order by random() limit 40`;
  const [work] = await db<{ id: string; bn: string; en: string }[]>`
    select anchor_record_id as id, coalesce(headline_bn, headline_en, title_en) as bn, coalesce(headline_en, headline_bn, title_en) as en
      from pub.work where anchor_record_id like 'C-%' and stage = 'under_way' order by work_id desc limit 1`;
  const [office] = await db<{ id: string }[]>`select office_id::text as id from pub.work where office_id is not null group by 1 order by count(*) desc, 1 limit 1`;
  pages = { firms: firms.map((f) => f.id), work: work!, office: office!.id };
});
test.afterEach(async () => {
  const accounts = members.splice(0);
  if (accounts.length === 0) return;
  await cleanPosts({ accounts: accounts.map((a) => a.accountId) });
  await cleanSignup({ accounts: accounts.map((a) => a.accountId), details: accounts });
});

/* ───────────── who, and where ───────────── */

const origin = () => new URL(test.info().project.use.baseURL!).origin;
const signIn = (context: BrowserContext, who: E2eAccount) => context.addCookies([{ ...who.cookie, url: origin() }]);
const signOut = (context: BrowserContext) => context.clearCookies({ name: 'dm_session' });
/** By what the server tells the member who is signed in on this page from another. */
const tagHere = (page: Page) => page.evaluate(async () => ((await (await fetch('/api/auth/account')).json()) as { member: string }).member);

/** A phone in this language, with a member in it. */
async function memberOn(page: Page, lang: Lang, displayName = `e2e c7 ${randomBytes(3).toString('hex')}`): Promise<E2eAccount> {
  const who = await e2eAccount({ displayName });
  members.push(who);
  await page.context().addCookies([{ name: LANG_COOKIE, value: lang, url: origin() }]);
  await signIn(page.context(), who);
  return who;
}
/** A page with no post on it, for this test alone. */
const freshFirm = () => `/firm/${pages.firms.pop()!}`;

/** Somebody else's phone, without an account, on the same page. */
async function somebodyElse(browser: Browser, path: string, see: (page: Page) => Promise<void>) {
  const context = await browser.newContext({ ...test.info().project.use, storageState: undefined });
  try {
    await context.request.get(`${origin()}/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
    await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
    const page = await context.newPage();
    await page.goto(origin() + path);
    await see(page);
  } finally {
    await context.close();
  }
}

/* ───────────── the sheet ───────────── */

const opener = (page: Page) => page.getByTestId('post-button');
/** Some firms' first ones stand in a closed part, "How this is worked out". */
const aWork = (page: Page) => page.locator('main a[href^="/w/"]').filter({ visible: true }).first();
const sheet = (page: Page) => page.getByTestId('post-sheet');
const box = (page: Page) => page.getByTestId('post-words');
const send = (page: Page) => page.getByTestId('post-send');
const problem = (page: Page) => page.getByTestId('post-problem');
const cards = (page: Page) => page.getByTestId('posts-section').getByTestId('post-card');

/** Opens the sheet, and waits until it says under which name a post will stand. */
async function openSheet(page: Page, name?: string) {
  await opener(page).click();
  await expect(sheet(page)).toBeVisible({ timeout: 30_000 });
  if (name) await expect(page.getByTestId('post-name-line')).toContainText(`“${name}”`, { timeout: 30_000 });
}
const entryIndex = (page: Page) => page.evaluate(() => (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation.currentEntry.index);

/** What this member's posts say, by the server. */
const postsOf = async (who: E2eAccount) => (await e2eDb()<{ body: string }[]>`select body from app.post where account_id = ${who.accountId} order by created_at`).map((p) => p.body);

/** The keys and words of every try to post. */
function tries(page: Page): { key: string; body: string }[] {
  const all: { key: string; body: string }[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/posts') all.push(r.postDataJSON() as { key: string; body: string });
  });
  return all;
}
/** Each time the page at `path` is asked for anew, without being left. */
function drawnAgain(page: Page, path: string): string[] {
  const all: string[] = [];
  page.on('request', (r) => {
    const headers = r.headers();
    if (headers.rsc && !headers['next-hmr-refresh'] && new URL(r.url()).pathname === path) all.push(path);
  });
  return all;
}
const posting = (url: URL) => url.pathname === '/api/posts';
/** A new drawing of the page at `path` takes this long, as on a slow connection. */
const slowly = (page: Page, path: string, ms: number) =>
  page.route((url) => url.pathname === path, async (route) => {
    if (route.request().headers().rsc) await new Promise((resolve) => setTimeout(resolve, ms));
    await route.continue().catch(() => {}); // the test may be over
  });
/** Holds what is asked of this address until it is let go: what then becomes of it is for `act` to say. */
async function hold(page: Page, address: Parameters<Page['route']>[0], act: (route: Route) => Promise<void> = (route) => route.continue()): Promise<() => void> {
  let letGo: () => void = () => {};
  const held = new Promise<void>((resolve) => (letGo = resolve));
  await page.route(address, async (route) => {
    await held;
    await act(route);
  });
  return letGo;
}
const toast = (page: Page, words: string) => page.locator('.dm-toast').filter({ hasText: words });
/** What this tab keeps of a post. */
const waiting = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('deshmap.words') ?? 'null') as { [name: string]: unknown } | null);
const answer = (status: number, type: string, more: object = {}) => (route: Route) =>
  route.fulfill({ status, contentType: 'application/problem+json', body: JSON.stringify({ type, title: type, status, ...more }) });

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(400); // a sheet's rise
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/* ───────────── posting ───────────── */

for (const lang of LANGS) {
  const w = WORDS[lang];

  test(`a member reads where, under which name and what not to write; posts words; everybody reads them at once (${lang})`, async ({ page, browser }) => {
    const who = await memberOn(page, lang, lang === 'bn' ? 'e2e মোহাম্মদ রিনা' : 'e2e Rina');
    const firm = freshFirm();
    // Nothing of the sheet comes with the page: not its code, and not the name.
    const early: string[] = [];
    page.on('response', async (r) => {
      if (r.request().resourceType() === 'script') early.push(await r.text().catch(() => ''));
      if (new URL(r.url()).pathname === '/api/auth/account') early.push('the name was asked for');
    });
    await page.goto(firm);
    const section = page.getByTestId('posts-section');
    await expect(section.getByTestId('posts-none')).toBeVisible();
    await expect(section.getByTestId('post-button')).toHaveText(w.post); // C20: an empty page offers it
    await page.waitForLoadState('networkidle');
    expect(early.length).toBeGreaterThan(0);
    expect(early.filter((code) => code.includes(WORDS.bn.private) || code.includes('name was asked'))).toEqual([]);

    const name = await page.getByRole('heading', { level: 1 }).innerText();
    const first = await entryIndex(page);
    const again = drawnAgain(page, firm);
    await openSheet(page);
    await expect(page.getByTestId('post-title')).toHaveText(w.post);
    await expect(page.getByTestId('post-title')).toBeFocused(); // no keyboard over the lines that are to be read first
    await expect(page.getByTestId('post-for')).toContainText(name);
    await expect(page.getByTestId('post-name-line')).toHaveText(w.everybody(who.displayName));
    await expect(page.getByTestId('post-private')).toHaveText(w.private);
    await expect(page.getByTestId('post-rules')).toHaveText(w.rules);
    await expect(page.getByTestId('post-rules')).toHaveAttribute('href', '/post-rules');
    await expect(page.getByTestId('post-rules')).toHaveAttribute('target', '_blank'); // what is written here stays
    await expect(page.getByTestId('post-count')).toHaveText(`${digits(0, lang)}/${digits(500, lang)}`);
    await expect(send(page)).toHaveText(w.post);
    await expect(send(page)).toBeDisabled();
    for (const line of ['post-for', 'post-name-line', 'post-private', 'post-rules', 'post-words', 'post-send']) await expect(page.getByTestId(line)).toBeInViewport({ ratio: 1 });
    await shot(page, `${lang}-1-empty`);

    const said = `e2e <b>রাস্তা</b> বন্ধ\nhttps://example.com/x\n\nতিন মাস`;
    await box(page).fill(said);
    await expect(send(page)).toBeEnabled();
    await shot(page, `${lang}-2-written`);
    await send(page).click();
    await expect(page.getByTestId('post-title')).toHaveText(w.sent, { timeout: 30_000 });
    await expect(page.getByTestId('post-title')).toBeFocused();
    await expect(box(page)).toHaveCount(0);
    await shot(page, `${lang}-3-sent`);
    expect(await postsOf(who)).toEqual([said]);
    const [{ id }] = await e2eDb()<{ id: string }[]>`select post_id as id from app.post where account_id = ${who.accountId}`;
    await expect(page.getByTestId('post-see')).toHaveAttribute('href', `/p/${id}`);

    // Another phone, without an account: the words as they were typed, and nothing in them to tap.
    await somebodyElse(browser, firm, async (other) => {
      const body = cards(other).first().getByTestId('post-body');
      expect(await body.innerText()).toBe(said);
      await expect(body.locator('a, b')).toHaveCount(0);
      await expect(cards(other).first().getByRole('heading')).toHaveText(who.displayName);
    });

    // The page behind is asked for again once the sheet has closed, and not before: the step back that
    // closes the sheet would throw the answer away.
    expect(again).toEqual([]);
    await page.getByTestId('post-done').click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(cards(page).first().getByTestId('post-body')).toContainText('রাস্তা', { timeout: 30_000 });
    await expect(page.getByTestId('posts-count')).toHaveText(digits(1, lang));
    await expect(opener(page)).toBeFocused();
    expect(await entryIndex(page)).toBe(first);

    // The next post is a new one, and stands above.
    await openSheet(page, who.displayName);
    await expect(page.getByTestId('post-title')).toHaveText(w.post);
    await expect(box(page)).toHaveValue('');
    await box(page).fill('e2e দ্বিতীয়');
    await send(page).click();
    await expect(page.getByTestId('post-title')).toHaveText(w.sent, { timeout: 30_000 });
    await page.goBack(); // Back closes it as well, and the page is drawn again all the same
    await expect(cards(page).getByTestId('post-body')).toHaveText(['e2e দ্বিতীয়', /রাস্তা/], { timeout: 30_000 });
    expect(await entryIndex(page)).toBe(first);
  });

  test(`past 500 letters the count says by how many, nothing is cut, and “Post” waits (${lang})`, async ({ page }) => {
    const who = await memberOn(page, lang);
    await page.goto(freshFirm());
    await openSheet(page, who.displayName);
    await box(page).fill('ক্ত'.repeat(500)); // three signs, one letter
    await expect(page.getByTestId('post-count')).toHaveText(`${digits(500, lang)}/${digits(500, lang)}`);
    await expect(page.getByTestId('post-over')).toBeEmpty();
    await expect(send(page)).toBeEnabled();
    await box(page).press('End');
    await box(page).pressSequentially('ক');
    await expect(page.getByTestId('post-count')).toHaveText(`${digits(501, lang)}/${digits(500, lang)}`);
    await expect(page.getByTestId('post-over')).toHaveText(w.over);
    await expect(send(page)).toBeDisabled();
    await expect(box(page)).toHaveValue(`${'ক্ত'.repeat(500)}ক`);
    await shot(page, `${lang}-4-too-long`);
    await box(page).press('Backspace');
    await expect(page.getByTestId('post-over')).toBeEmpty();
    await expect(send(page)).toBeEnabled();
    // Fewer letters, but more signs than a post can hold: a button that waits says why.
    await box(page).fill('👨‍👩‍👧‍👦'.repeat(300));
    await expect(page.getByTestId('post-count')).toHaveText(`${digits(300, lang)}/${digits(500, lang)}`);
    await expect(page.getByTestId('post-over')).toHaveText(w.heavy);
    await expect(send(page)).toBeDisabled();
  });

  test(`each answer has its line, and the words stay (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the refusals
    const who = await memberOn(page, lang);
    await page.goto(freshFirm());
    await openSheet(page, who.displayName);
    const said = 'e2e কথা রয়ে যায়';
    await box(page).fill(said);
    const again = { key: w.again };
    const from = (ms: number) => formatTime(Math.round((Date.now() + ms) / 60_000) * 60_000, lang);
    // The day ends at midnight in Dhaka, six hours ahead of UTC. The clock alone would say "12:00 am", as if it were over.
    const midnight = (Math.floor((Date.now() + 6 * 3_600_000) / 86_400_000) + 1) * 86_400_000 - 6 * 3_600_000;
    const tonight = lang === 'bn' ? `আজ ${formatTime(midnight, lang)}` : `${formatTime(midnight, lang)} tonight`;
    const lines: [string, (route: Route) => Promise<void>, { line: RegExp | string; key?: string; waits?: true }][] = [
      ['cut', (route) => route.abort('connectionreset'), { line: lang === 'bn' ? 'সংযোগ ভেঙে গেছে' : 'The connection broke', ...again }],
      ['server', answer(500, 'x'), { line: lang === 'bn' ? 'কিছু একটা কাজ করেনি' : 'Something did not work', ...again }],
      ['hour', answer(429, 'posts_per_hour', { retryAfter: 600 }), { line: lang === 'bn' ? 'এক ঘণ্টায়' : 'one hour', key: w.post }],
      ['day', (route) => answer(429, 'posts_per_day', { retryAfter: Math.round((midnight - Date.now()) / 1000) })(route), { line: tonight, key: w.post }],
      ['address', answer(429, 'rate_limited', { retryAfter: 600 }), { line: lang === 'bn' ? 'ইন্টারনেট সংযোগ থেকে' : 'internet connection', key: w.post }],
      ['blocked', answer(403, 'blocked'), { line: lang === 'bn' ? 'বন্ধ আছে' : 'is blocked', key: w.post, waits: true }],
      ['gone', answer(404, 'no_such_page'), { line: lang === 'bn' ? 'আর নথিতে নেই' : 'no longer in the record', key: w.post, waits: true }],
    ];
    for (const [name, reply, { line, key, waits }] of lines) {
      await page.route(posting, reply);
      await send(page).click();
      await expect(problem(page), name).toContainText(line);
      if (name === 'hour' || name === 'address') await expect(problem(page)).toContainText(from(600_000));
      await expect(send(page), name).toHaveText(key!);
      await expect(box(page), name).toHaveValue(said);
      if (name === 'cut') await shot(page, `${lang}-5-failed`);
      await page.unroute(posting);
      if (!waits) {
        await expect(send(page), name).toBeFocused();
        continue;
      }
      // Nothing can be sent now; opened again, the sheet looks anew, and the words are there.
      await expect(send(page), name).toBeDisabled();
      await page.keyboard.press('Escape');
      await openSheet(page, who.displayName);
      await expect(problem(page), name).toBeEmpty();
      await expect(box(page), name).toHaveValue(said);
    }

    // A line about a try goes when the words change. And no connection at all: nothing is sent.
    await page.route(posting, (route) => route.abort('connectionreset'));
    await send(page).click();
    await expect(problem(page)).not.toBeEmpty();
    await page.unroute(posting);
    await box(page).press('End');
    await box(page).pressSequentially('!');
    await expect(problem(page)).toBeEmpty();
    await expect(send(page)).toHaveText(w.post);
    const sent = tries(page);
    await page.context().setOffline(true);
    await send(page).click();
    await expect(problem(page)).toContainText(lang === 'bn' ? 'ইন্টারনেট সংযোগ নেই' : 'No internet connection');
    await page.context().setOffline(false);
    expect(sent).toEqual([]);
    await send(page).click();
    await expect(page.getByTestId('post-title')).toHaveText(w.sent, { timeout: 30_000 });
    expect(await postsOf(who)).toEqual([`${said}!`]);
  });

  test(`signed out meanwhile: the sheet says so, and the member signs in and comes back to the same words (${lang})`, async ({ page, context, allowProblems }) => {
    allowProblems.value = true; // 401
    const who = await memberOn(page, lang);
    await page.goto(freshFirm());
    await openSheet(page, who.displayName);
    await box(page).fill('e2e আমার কথা');
    await signOut(context);
    await send(page).click();
    await expect(problem(page)).toContainText(lang === 'bn' ? 'আপনি বেরিয়ে গেছেন' : 'You are signed out');
    await expect(send(page)).toHaveText(w.signIn);
    await expect(box(page)).toHaveValue('e2e আমার কথা');
    await shot(page, `${lang}-6-signed-out`);
    await send(page).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.getByTestId('join-lead')).toHaveText(w.lead, { timeout: 45_000 });
    await byEmail(page, who.detail);
    await expect(sheet(page)).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId('post-name-line')).toHaveText(w.everybody(who.displayName), { timeout: 30_000 });
    await expect(box(page)).toHaveValue('e2e আমার কথা');
    await expect(problem(page)).toBeEmpty();
    await send(page).click();
    await expect(page.getByTestId('post-title')).toHaveText(w.sent, { timeout: 30_000 });
    expect(await postsOf(who)).toEqual(['e2e আমার কথা']);
  });

  test.describe('the sheet’s code does not come', () => {
    test.use({ serviceWorkers: 'block' });

    test(`one line and a way to try again (${lang})`, async ({ page, allowProblems }) => {
      allowProblems.value = true; // the aborted file
      const who = await memberOn(page, lang);
      let blocking = true;
      await page.route('**/_next/static/**/*.js', async (route) => {
        if (!blocking) return route.continue();
        const response = await route.fetch();
        const body = await response.text();
        return /["']post-words["']/.test(body) ? route.abort('internetdisconnected') : route.fulfill({ response, body });
      });
      await page.goto(freshFirm());
      const first = await entryIndex(page);
      await openSheet(page);
      await expect(page.getByTestId('post-part-failed')).toHaveText(w.failed, { timeout: 30_000 });
      await expect(box(page)).toHaveCount(0);
      await shot(page, `${lang}-7-no-code`);
      await page.goBack();
      await expect(sheet(page)).toHaveCount(0);
      await expect(opener(page)).toBeFocused();
      expect(await entryIndex(page)).toBe(first);

      await openSheet(page);
      await expect(page.getByTestId('post-part-retry')).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('post-part-retry').click();
      await expect(page.getByTestId('post-part-retry')).toBeFocused();
      blocking = false;
      await expect(page.getByTestId('post-part-retry')).toHaveAttribute('aria-busy', /.*/, { timeout: 5_000 }).catch(() => {});
      await expect(async () => {
        if (await page.getByTestId('post-part-retry').isVisible()) await page.getByTestId('post-part-retry').click({ timeout: 2_000 });
        await expect(box(page)).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 30_000 });
      await expect(page.getByTestId('post-title')).toBeFocused();
      await expect(page.getByTestId('post-name-line')).toHaveText(w.everybody(who.displayName), { timeout: 30_000 });
    });
  });
}

/** From the Join sheet's first step to signed in, by the file sender's mail. */
async function byEmail(page: Page, email: string) {
  await page.getByTestId('join-way-email').click();
  await page.getByTestId('join-address-input').fill(email);
  const since = Date.now();
  await page.getByTestId('join-send').click();
  await expect(page.getByTestId('join-code-input')).toBeVisible({ timeout: 30_000 });
  const { code } = await readOutbox(email, { since });
  await page.getByTestId('join-code-input').fill(code!);
}

test('“Post” stands on each kind of page: in the section, and on a work’s page once, right above it', async ({ page }) => {
  const who = await memberOn(page, 'bn');
  for (const [path, inside] of [
    [`/w/${pages.work.id}`, 'contribute-entry'],
    ['/place/U-166', 'posts-section'],
    [`/office/${pages.office}`, 'posts-section'],
    [freshFirm(), 'posts-section'],
  ] as const) {
    await page.goto(path);
    await expect(opener(page), path).toHaveCount(1);
    await expect(page.getByTestId(inside).getByTestId('post-button'), path).toBeVisible();
    await openSheet(page, who.displayName);
    await expect(page.getByTestId('post-for').locator('span'), path).toHaveText(await page.getByRole('heading', { level: 1 }).innerText());
    await page.getByTestId('post-close').click();
    await expect(sheet(page)).toHaveCount(0);
  }
});

test('the answer is lost on its way: “Try again” posts once', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the cut
  const who = await memberOn(page, 'bn');
  await page.goto(freshFirm());
  await openSheet(page, who.displayName);
  const sent = tries(page);
  await page.route(posting, async (route) => {
    await route.fetch(); // the server has made the post, and nobody hears of it
    await route.abort('connectionreset');
  });
  await box(page).fill('e2e একবার');
  await send(page).click();
  await expect(send(page)).toHaveText(WORDS.bn.again);
  expect(await postsOf(who)).toEqual(['e2e একবার']);
  await page.unroute(posting);
  await send(page).click();
  await expect(page.getByTestId('post-title')).toHaveText(WORDS.bn.sent, { timeout: 30_000 });
  expect(sent).toHaveLength(2);
  expect(sent[1]!.key).toBe(sent[0]!.key);
  expect(await postsOf(who)).toEqual(['e2e একবার']);
});

test('a double tap sends once, and does not close what it has just sent', async ({ page }) => {
  const who = await memberOn(page, 'bn');
  await page.goto(freshFirm());
  await opener(page).dblclick(); // the second tap lands on the sheet's backdrop
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByTestId('post-name-line')).toBeVisible({ timeout: 30_000 });
  const sent = tries(page);
  await box(page).fill('e2e দুই চাপ');
  await send(page).dblclick();
  await expect(page.getByTestId('post-title')).toHaveText(WORDS.bn.sent, { timeout: 30_000 });
  await page.waitForTimeout(500);
  await expect(sheet(page)).toBeVisible();
  expect(sent).toHaveLength(1);
  // A slower double tap finds the answer there: "Close" in the place of "Post", and the post's address. Or the cross.
  for (const id of ['post-done', 'post-see', 'post-close']) await page.getByTestId(id).dispatchEvent('click', { detail: 2 });
  await page.waitForTimeout(300);
  await expect(page.getByTestId('post-sent')).toBeVisible();
  expect(await postsOf(who)).toEqual(['e2e দুই চাপ']);
});

test('closed by mistake, in each of the four ways: the words are there again', async ({ page }) => {
  const who = await memberOn(page, 'en');
  await page.goto(freshFirm());
  const first = await entryIndex(page);
  const ways = [() => page.getByTestId('post-close').click(), () => page.keyboard.press('Escape'), () => page.touchscreen.tap(180, 12), () => page.goBack()];
  let words = '';
  for (const [i, close] of ways.entries()) {
    await openSheet(page, who.displayName);
    await expect(box(page)).toHaveValue(words);
    words = `e2e ${'কথা '.repeat(i + 1)}`;
    await box(page).fill(words);
    await close();
    await expect(sheet(page)).toHaveCount(0);
    await expect(opener(page)).toBeFocused();
    await expect.poll(() => entryIndex(page)).toBe(first);
  }
  // Drawn again under the open sheet (a refresh that was still on its way when it opened): no entry is left behind.
  await openSheet(page, who.displayName);
  const marked = () => page.evaluate(() => '__deshmapPost' in (history.state as object));
  expect(await marked()).toBe(true);
  await page.evaluate(() => (window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh());
  await expect.poll(marked, { timeout: 30_000 }).toBe(false);
  await expect(box(page)).toHaveValue(words);
  await page.getByTestId('post-close').click();
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(() => entryIndex(page)).toBe(first);
  expect(await postsOf(who)).toEqual([]);
});

test('closed while the post is on its way: a line says what became of it', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the cut
  const who = await memberOn(page, 'en');
  await page.goto(freshFirm());
  await openSheet(page, who.displayName);
  let let_go: () => void = () => {};
  const held = () => new Promise<void>((resolve) => (let_go = resolve));
  let gate = held();
  let cut = true;
  await page.route(posting, async (route) => {
    await gate;
    return cut ? route.abort('connectionreset') : route.continue();
  });
  await box(page).fill('e2e on its way');
  await send(page).click();
  await expect(send(page)).toHaveText('Posting…');
  await expect(box(page)).not.toBeEditable();
  await page.goBack();
  await expect(sheet(page)).toHaveCount(0);
  let_go();
  await expect(page.locator('.dm-toast')).toContainText('may not have gone through');

  // Opened again: the words are there. Closed on its way once more, and this time it arrives.
  await openSheet(page, who.displayName);
  await expect(box(page)).toHaveValue('e2e on its way');
  cut = false;
  gate = held();
  await send(page).click();
  await expect(send(page)).toHaveText('Posting…');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  // And opened while it is still on its way, the sheet shows that.
  await openSheet(page);
  await expect(send(page)).toHaveText('Posting…');
  await expect(box(page)).toHaveValue('e2e on its way');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  let_go();
  await expect(page.locator('.dm-toast')).toContainText(WORDS.en.sent);
  await expect(cards(page).getByTestId('post-body')).toHaveText(['e2e on its way'], { timeout: 30_000 });
  await openSheet(page, who.displayName);
  await expect(box(page)).toHaveValue('');
  expect(await postsOf(who)).toEqual(['e2e on its way']);
  await page.unroute(posting);

  // Where another tap on "Post" cannot help, the line does not ask for one.
  await box(page).fill('e2e in vain');
  for (const [refusal, line] of [
    [answer(403, 'blocked'), 'Posting from this phone or account is blocked.'],
    [answer(404, 'no_such_page'), 'This page is no longer in the record'],
    [answer(429, 'posts_per_hour', { retryAfter: 600 }), 'You have reached the limit for one hour.'],
  ] as const) {
    const letGo = await hold(page, posting, refusal);
    await send(page).click();
    await expect(send(page)).toHaveText('Posting…');
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    letGo();
    await expect(toast(page, line)).toBeVisible();
    await page.unroute(posting);
    await openSheet(page, who.displayName);
    await expect(box(page)).toHaveValue('e2e in vain');
  }
});

test('the page is left while the post is on its way: the words wait there with their key, and it is posted once', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the cuts
  const who = await memberOn(page, 'en');
  const sent = tries(page);
  // The sheet is closed and a link followed; the server has made the post, and only then its answer is lost.
  await page.goto(freshFirm());
  await openSheet(page, who.displayName);
  const lose = await hold(page, posting, async (route) => {
    await route.fetch();
    await route.abort('connectionreset');
  });
  await box(page).fill('e2e left behind');
  await send(page).click();
  await expect(send(page)).toHaveText('Posting…');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await aWork(page).click();
  await page.waitForURL(/\/w\//, { timeout: 45_000 });
  lose();
  await expect(toast(page, 'may not have gone through')).toBeVisible();
  expect(await postsOf(who)).toEqual(['e2e left behind']);
  await page.unroute(posting);
  await page.goBack();
  await openSheet(page, who.displayName);
  await expect(box(page)).toHaveValue('e2e left behind');
  await send(page).click();
  await expect(page.getByTestId('post-title')).toHaveText(WORDS.en.sent, { timeout: 30_000 });
  expect(sent.map((one) => one.key)).toEqual([sent[0]!.key, sent[0]!.key]);
  expect(await postsOf(who)).toEqual(['e2e left behind']);
  expect(await waiting(page)).toBeNull();

  // Loaded again in the middle of "Posting…", before the server was reached.
  const firm = freshFirm();
  await page.goto(firm);
  await openSheet(page, who.displayName);
  await hold(page, posting);
  await box(page).fill('e2e loaded again');
  await send(page).click();
  await expect(send(page)).toHaveText('Posting…');
  await page.goto(firm);
  await page.unroute(posting);
  await openSheet(page, who.displayName);
  await expect(box(page)).toHaveValue('e2e loaded again');
  await send(page).click();
  await expect(page.getByTestId('post-title')).toHaveText(WORDS.en.sent, { timeout: 30_000 });
  expect(sent[3]!.key).toBe(sent[2]!.key);
  expect(await postsOf(who)).toEqual(['e2e left behind', 'e2e loaded again']);

  // Left by a link, and this time the answer comes: Back shows the page as it was drawn before, which asks for itself again.
  await page.goto(freshFirm());
  await openSheet(page, who.displayName);
  const arrive = await hold(page, posting);
  await box(page).fill('e2e heard elsewhere');
  await send(page).click();
  await expect(send(page)).toHaveText('Posting…');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await aWork(page).click();
  await page.waitForURL(/\/w\//, { timeout: 45_000 });
  arrive();
  await expect(toast(page, WORDS.en.sent)).toBeVisible();
  await page.goBack();
  await expect(cards(page).getByTestId('post-body')).toHaveText(['e2e heard elsewhere'], { timeout: 30_000 });
  await openSheet(page, who.displayName);
  await expect(box(page)).toHaveValue('');
});

test('words that wait are nobody else’s: not under another name, and gone with “Sign out”', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the cuts
  const first = await memberOn(page, 'en');
  const firm = freshFirm();
  const fails = async (who: E2eAccount) => {
    await page.route(posting, (route) => route.abort('connectionreset'));
    await openSheet(page, who.displayName);
    await expect(box(page)).toHaveValue('');
    await box(page).fill(`e2e of ${who.displayName}`);
    await send(page).click();
    await expect(send(page)).toHaveText('Try again');
    expect(await waiting(page)).toMatchObject({ words: `e2e of ${who.displayName}`, by: await tagHere(page) });
  };
  await page.goto(firm);
  await fails(first);
  const second = await memberOn(page, 'en'); // the same phone, in another tab
  await page.goto(firm);
  await fails(second);
  await page.goto('/me');
  await page.getByTestId('signout').click();
  await expect(page.getByTestId('account-signed-out')).toBeVisible({ timeout: 30_000 });
  expect(await waiting(page)).toBeNull();
});

test('after “Posted” the page does not say that it has no posts; and under another sheet it is drawn anew once that one is closed', async ({ page }) => {
  const who = await memberOn(page, 'en');
  const firm = freshFirm();
  await page.goto(firm);
  const none = page.getByTestId('posts-none');
  await expect(none).toBeVisible();
  await slowly(page, firm, 1_500);
  await openSheet(page, who.displayName);
  await box(page).fill('e2e first');
  await send(page).click();
  await expect(page.getByTestId('post-title')).toHaveText(WORDS.en.sent, { timeout: 30_000 });
  expect(await none.count()).toBe(0);
  await page.getByTestId('post-done').click();
  await expect(sheet(page)).toHaveCount(0);
  expect(await cards(page).count(), 'its new drawing is still on its way').toBe(0);
  expect(await none.count()).toBe(0);
  await expect(cards(page).getByTestId('post-body')).toHaveText(['e2e first'], { timeout: 30_000 });

  const letGo = await hold(page, posting);
  await openSheet(page, who.displayName);
  await box(page).fill('e2e second');
  await send(page).click();
  await expect(send(page)).toHaveText('Posting…');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await page.evaluate(() => Object.assign(document.body.appendChild(document.createElement('dialog')), { id: 'other' }).showModal());
  const again = drawnAgain(page, firm);
  letGo();
  await expect(toast(page, WORDS.en.sent)).toBeVisible();
  await page.waitForTimeout(700);
  expect(again).toEqual([]);
  await page.evaluate(() => (document.getElementById('other') as HTMLDialogElement).close());
  await expect(cards(page).getByTestId('post-body')).toHaveText(['e2e second', 'e2e first'], { timeout: 30_000 });
});

test('a post that not everybody can see is not said to be live', async ({ page }) => {
  const who = await memberOn(page, 'en');
  await page.goto(freshFirm());
  await openSheet(page, who.displayName);
  await page.route(posting, (route) => route.fulfill({ status: 201, json: { id: 'AbCdEfGhIjKlMnOpQrStUv', path: '/p/AbCdEfGhIjKlMnOpQrStUv', state: 'waiting' } }));
  await box(page).fill('e2e waits');
  await send(page).click();
  await expect(page.getByTestId('post-title')).toHaveText(WORDS.en.notShown);
});

test('at the member’s own limit, and blocked: the real answers', async ({ page, allowProblems }) => {
  allowProblems.value = true; // 429, 403
  const who = await memberOn(page, 'en');
  await page.goto(freshFirm());
  await openSheet(page, who.displayName);
  await box(page).fill('e2e one too many');
  const db = e2eDb();
  await db`update app.account set blocked_at = now(), block_reason = 'e2e block' where account_id = ${who.accountId}`;
  await send(page).click();
  await expect(problem(page)).toHaveText('Posting from this phone or account is blocked.');
  await expect(send(page)).toBeDisabled();
  await db`update app.account set blocked_at = null, block_reason = null where account_id = ${who.accountId}`;
  await page.keyboard.press('Escape');
  await openSheet(page, who.displayName);
  await rateLimit({ bucket: 'posts:acct', key: who.accountId, limit: 1_000, windowSec: 3600, cost: 6 }, db);
  await send(page).click();
  const nextHour = Math.ceil(Date.now() / 3_600_000) * 3_600_000;
  await expect(problem(page)).toContainText(`You have reached the limit for one hour. You can post again from ${formatTime(nextHour, 'en')}`);
  await expect(box(page)).toHaveValue('e2e one too many');
  expect(await postsOf(who)).toEqual([]);
});

test('signed out before a word is typed: the sheet says so at once; and signed in again in another tab, it goes on by itself', async ({ page, context, allowProblems }) => {
  allowProblems.value = true; // 401
  const who = await memberOn(page, 'en');
  await page.goto(freshFirm());
  await signOut(context);
  await openSheet(page);
  await expect(problem(page)).toHaveText('You are signed out. Sign in again to post.', { timeout: 30_000 });
  await expect(page.getByTestId('post-name-line')).toHaveCount(0);
  await expect(send(page)).toHaveText('Sign in');
  await box(page).fill('e2e typed all the same');
  await expect(problem(page)).toContainText('Your words will not be lost.');
  await signIn(context, who);
  await send(page).click();
  await expect(page.getByTestId('post-name-line')).toHaveText(WORDS.en.everybody(who.displayName));
  await expect(problem(page)).toBeEmpty();
  await expect(box(page)).toHaveValue('e2e typed all the same');
  await expect(send(page)).toBeFocused();
  await send(page).click();
  await expect(page.getByTestId('post-title')).toHaveText(WORDS.en.sent, { timeout: 30_000 });
});

test('signing in again on Facebook leaves the page: the words come back too, once', async ({ page, context, allowProblems, thirdParty }) => {
  allowProblems.value = true; // 401
  const who = await memberOn(page, 'bn');
  await page.goto(freshFirm());
  await openSheet(page, who.displayName);
  await box(page).fill('e2e ফেসবুক ঘুরে');
  const tag = await tagHere(page);
  await signOut(context);
  await send(page).click();
  await expect(send(page)).toHaveText(WORDS.bn.signIn);
  await send(page).click();
  await expect(page.getByTestId('join-facebook')).toBeVisible({ timeout: 45_000 });
  // Since the try they wait in this tab as theirs, and nothing more of the post. Once the page is left they are for whoever comes back signed in.
  const kept = await waiting(page);
  expect(kept).toMatchObject({ words: 'e2e ফেসবুক ঘুরে', by: tag });
  expect(Object.keys(kept!).sort()).toEqual(['at', 'by', 'page', 'tried', 'words']);
  const facebook = `9${Date.now()}`;
  await page.route(`${FAKE}/v27.0/dialog/oauth**`, (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set('fake_user', facebook);
    return route.continue({ url: url.href });
  });
  await page.getByTestId('join-facebook').click();
  await page.waitForURL(`${FAKE}/**`, { timeout: 45_000 });
  await page.getByTestId('fake-facebook-yes').click();
  await page.waitForURL((url) => url.pathname.startsWith('/firm/'), { timeout: 45_000 });
  // A person Facebook had not sent before: they choose a name, and the words are still there after it.
  await page.getByTestId('join-name-input').fill('e2e নতুন নাম', { timeout: 45_000 });
  await page.getByTestId('join-finish').click();
  await page.getByTestId('join-area-skip').click({ timeout: 45_000 });
  await page.getByTestId('join-passkey-skip').click();
  await expect(sheet(page)).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId('post-name-line')).toHaveText(WORDS.bn.everybody('e2e নতুন নাম'), { timeout: 30_000 });
  await expect(box(page)).toHaveValue('e2e ফেসবুক ঘুরে');
  expect(await waiting(page)).toBeNull();
  const [account] = await e2eDb()<{ id: string }[]>`select account_id as id from app.account where display_name = 'e2e নতুন নাম' order by created_at desc limit 1`;
  members.push({ ...who, accountId: account!.id, way: 'facebook', detail: facebook });
  thirdParty.length = 0; // the fake Facebook
});

test('back from another tab: no name stands there, and nothing can be posted, until the server has said who is signed in now', async ({ page, context, allowProblems }) => {
  allowProblems.value = true; // 401, the cut
  const first = await memberOn(page, 'en');
  await page.goto(freshFirm());
  await openSheet(page, first.displayName);
  await box(page).fill('e2e whose words');
  const second = await memberOn(page, 'en'); // the same phone
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const nameLine = page.getByTestId('post-name-line');
  const letGo = await hold(page, '**/api/auth/account');
  await comeBack();
  await expect(nameLine).toHaveCount(0);
  await expect(send(page)).toBeDisabled();
  letGo();
  await expect(nameLine).toHaveText(WORDS.en.everybody(second.displayName));
  await expect(send(page)).toBeEnabled();
  await page.unroute('**/api/auth/account');
  // Without an answer nobody knows under whose name it would go.
  await page.route('**/api/auth/account', (route) => route.abort('connectionreset'));
  await comeBack();
  await expect(problem(page)).toHaveText('Your name could not be loaded. Check the internet connection and try again.');
  await expect(nameLine).toHaveCount(0);
  await expect(send(page)).toHaveText('Try again');
  await page.unroute('**/api/auth/account');
  await signOut(context);
  await comeBack();
  await expect(send(page)).toHaveText('Sign in');
  // Signed in again over there: here nobody is asked to any more, though it was sending that found them signed out.
  await signIn(context, second);
  await comeBack();
  await expect(problem(page)).toBeEmpty();
  await signOut(context);
  await send(page).click();
  await expect(problem(page)).toContainText('You are signed out.');
  await signIn(context, second);
  await comeBack();
  await expect(problem(page)).toBeEmpty();
  await expect(nameLine).toHaveText(WORDS.en.everybody(second.displayName));
  await expect(send(page)).toHaveText('Post');
  await expect(box(page)).toHaveValue('e2e whose words');
});

test('the name does not come: “Post” waits, and “Try again” asks for it', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the cut
  const who = await memberOn(page, 'en');
  await page.goto(freshFirm());
  let cut: () => void = () => {};
  const onItsWay = new Promise<void>((resolve) => (cut = resolve));
  await page.route('**/api/auth/account', async (route) => {
    await onItsWay;
    return route.abort('connectionreset');
  });
  await openSheet(page);
  await box(page).fill('e2e under no name');
  await expect(send(page)).toHaveText('Post');
  await expect(send(page)).toBeDisabled(); // nobody posts under a name they have not seen
  cut();
  await expect(problem(page)).toHaveText('Your name could not be loaded. Check the internet connection and try again.', { timeout: 30_000 });
  await expect(send(page)).toHaveText('Try again');
  const sent = tries(page);
  await page.unroute('**/api/auth/account');
  await send(page).click();
  await expect(page.getByTestId('post-name-line')).toHaveText(WORDS.en.everybody(who.displayName));
  expect(sent).toEqual([]); // the name first: the member has to have seen it
  await expect(send(page)).toHaveText('Post');
  await expect(send(page)).toBeEnabled();
});

test('with the phone’s keyboard open, what is written and “Post” are both in reach', async ({ page }) => {
  const who = await memberOn(page, 'bn');
  await page.goto(freshFirm());
  await openSheet(page, who.displayName);
  await box(page).fill('e2e লাইন\n'.repeat(12));
  // The keyboard takes the lower part of the screen and leaves the page as large as it was.
  const visible = 400;
  await box(page).focus();
  await page.evaluate((height) => {
    Object.defineProperty(window.visualViewport, 'height', { get: () => height, configurable: true });
    window.visualViewport!.dispatchEvent(new Event('resize'));
  }, visible);
  await page.waitForTimeout(300);
  await shot(page, 'bn-8-keyboard');
  const [words, button, panel, count] = await Promise.all([box(page), send(page), page.getByTestId('post-panel'), page.getByTestId('post-count')].map((part) => part.boundingBox()));
  expect(panel!.y).toBeGreaterThanOrEqual(0);
  expect(count!.y, 'the count too').toBeGreaterThanOrEqual(panel!.y + 40);
  expect(button!.y + button!.height).toBeLessThanOrEqual(visible);
  expect(words!.y).toBeGreaterThanOrEqual(panel!.y);
  expect(words!.y + words!.height, 'all of the box above the button').toBeLessThanOrEqual(button!.y);
  expect(words!.height, 'room for a few lines').toBeGreaterThanOrEqual(100);
});

for (const place of ['', '#works']) {
  test(`“See your post” leads to it, and one step back is the page, at once and where it stood; then the post is on it${place && ` (opened at ${place})`}`, async ({ page }) => {
    const who = await memberOn(page, 'en');
    const firm = freshFirm();
    await page.goto(firm + place);
    const first = await entryIndex(page);
    await page.evaluate(() => Object.assign(window, { e2eSame: true }));
    await openSheet(page, who.displayName);
    await box(page).fill('e2e a way to it');
    await send(page).click();
    await expect(page.getByTestId('post-see')).toBeVisible({ timeout: 30_000 });
    const stood = await page.evaluate(() => window.scrollY);
    expect(stood).toBeGreaterThan(0); // or this would say nothing
    await slowly(page, firm, 2_500);
    await page.getByTestId('post-see').click();
    await page.waitForURL(/\/p\/[\w-]{22}$/, { timeout: 30_000 });
    await expect(page.getByTestId('open-post').getByTestId('post-body')).toHaveText('e2e a way to it', { timeout: 30_000 });
    await expect(sheet(page)).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${firm}$`));
    await expect(page.getByTestId('posts-section')).toBeInViewport({ timeout: 1_500 }); // sooner than its new drawing
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - stood)).toBeLessThan(60);
    expect(await cards(page).count()).toBe(0);
    expect(await page.getByTestId('posts-none').count()).toBe(0);
    await expect(cards(page).getByTestId('post-body')).toHaveText(['e2e a way to it'], { timeout: 30_000 });
    await expect(sheet(page)).toHaveCount(0);
    expect(await entryIndex(page)).toBe(first); // the post took the place of the sheet's own entry
    expect(await page.evaluate(() => 'e2eSame' in window)).toBe(true); // not loaded anew, or all this would prove nothing
  });
}
