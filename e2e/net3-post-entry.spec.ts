import { randomBytes, randomInt } from 'node:crypto';
import type { BrowserContext, Locator, Page, Route } from '@playwright/test';
import { cleanSignup, e2eAccount, readOutbox, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb } from '../src/lib/contrib/testing/e2e';
import { placeName } from '../src/lib/i18n';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import type { AnyPlaceTier } from '../src/lib/i18n/glossary';
import { cleanPosts, refuseLive } from '../src/lib/posts/testing';
import { expect, test } from './fixtures';

// Network step 3, card 13b: where "Post" stands and which page it is for (docs/specs/network-3-posts, C2, and
// C15's "a member who starts from a page's “Post” is not asked"). On a page of the record the post is for that
// page. In the feed the member first says which one: what is open on their map is offered first, any other is
// searched. Run with E2E_NET3=1. The sheet itself is net3-post-sheet.spec.ts, joining net3-join-action.spec.ts.
//
// Every member is this spec's own ("e2e…") and goes with its posts, and each test has an upazila of its own.
// ENTRY_SHOTS=<dir> writes a picture of each state into <dir>.

const SHOTS = process.env.ENTRY_SHOTS;
const FAKE = `http://127.0.0.1:${process.env.E2E_FB_PORT}`;

const WORDS = {
  bn: {
    post: 'পোস্ট করুন', which: 'পোস্টটি কোন পাতার জন্য?', place: 'এলাকা', work: 'সরকারি কাজ', map: 'এখন আপনার মানচিত্রে',
    search: 'কাজ, এলাকা, অফিস বা প্রতিষ্ঠান খুঁজুন', firms: 'প্রতিষ্ঠান', places: 'এলাকা', another: 'অন্য পাতা',
    none: 'কিছু পাওয়া যায়নি। অফিস বা প্রতিষ্ঠানের নামের একটি অংশ লিখেও খুঁজতে পারেন।',
    sent: 'পোস্ট হয়ে গেছে। এখন সবাই দেখতে পাচ্ছেন।', where: (page: string) => `আপনার পোস্টটি আছে “${page}” পাতায়।`, see: 'আপনার পোস্টটি দেখুন',
    lead: 'পোস্ট করতে DeshMap-এ যোগ দিন।',
  },
  en: {
    post: 'Post', which: 'Which page is this post for?', place: 'Place', work: 'Government work', map: 'on your map now',
    search: 'earch for a work, place, office or firm', firms: 'Firms', places: 'Places', another: 'Another page',
    none: 'You can also type a part of the name of an office or a firm.',
    sent: 'Posted. It is live for everyone now.', where: (page: string) => `Your post is on the page “${page}”.`, see: 'See your post',
    lead: 'Join DeshMap to post.',
  },
} as const;
const nfc = (s: string) => s.normalize('NFC');

test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');
test.beforeEach(() => test.slow()); // the dev server builds each page as it is first asked for

/* ───────────── what is posted on ───────────── */

interface Area {
  id: string;
  name: Record<Lang, string>;
  /** How its English name is typed. */
  typed: string;
  /** A work signed there these days. */
  work: string;
}

/** An upazila for one test in one language. Those of net3-feed.spec.ts are the first of the same row. */
async function areaOf(nth: number, lang: Lang): Promise<Area> {
  const [row] = await e2eDb()<{ id: string; tier: AnyPlaceTier; bn: string; en: string; work: string }[]>`
    select p.place_id as id, p.tier, p.name_bn as bn, p.name_en as en, w.work
      from (select upazila_id, min(anchor_record_id) as work from pub.work
             where signed_at > now() - interval '25 days' and signed_at < now() - interval '2 days' and anchor_record_id like 'C-%' and firm_id is not null and upazila_id like 'U-%' and upazila_id not in ('U-166', 'U-213')
             group by 1 having count(*) between 4 and 12) w
      join pub.place p on p.place_id = w.upazila_id
     order by md5(p.place_id || 'feed') offset ${60 + nth * LANGS.length + LANGS.indexOf(lang)} limit 1`;
  expect(row, 'an upazila of its own').toBeTruthy();
  const { id, tier, bn, en, work } = row!;
  const names = { tier, nameBn: bn, nameEn: en };
  return { id, name: { bn: placeName(names, 'bn'), en: placeName(names, 'en') }, typed: en, work };
}

/** A firm without a post, and a part of its name that is not where the name begins. */
async function firmOf(nth: number): Promise<{ id: string; name: string; address: string; part: string }> {
  // The words of all names in one order: one that no other name has, nor the beginning of one.
  const [firm] = await e2eDb()<{ id: string; name: string; address: string; part: string }[]>`
    with word as (
      select firm_id, w, lag(w) over s as before, lead(w) over s as after
        from (select distinct firm_id, w from pub.firm, regexp_split_to_table(lower(name), '[^a-z]+') w where w <> '') x
      window s as (order by w collate "C", firm_id)
    )
    select f.firm_id::text as id, f.name, f.address, split_part(f.name, ' ', 2) as part
      from pub.firm f join word on word.firm_id = f.firm_id and word.w = lower(split_part(f.name, ' ', 2))
     where f.name ~ '^[A-Za-z]{4,} [A-Za-z]{7,}$' and length(f.address) > 10
       and before is distinct from w and (after is null or not starts_with(after, w))
       and not exists (select 1 from app.post p where p.page_kind = 'firm' and p.page_id = f.firm_id::text)
     order by md5(f.firm_id::text || 'entry') offset ${nth} limit 1`;
  expect(firm, 'a firm found by one word').toBeTruthy();
  return firm!;
}

/* ───────────── who ───────────── */

const members: E2eAccount[] = [];
test.beforeAll(() => refuseLive(e2eDb()));
test.afterEach(async () => {
  const accounts = members.splice(0);
  if (accounts.length === 0) return;
  await cleanPosts({ accounts: accounts.map((a) => a.accountId) });
  await cleanSignup({ accounts: accounts.map((a) => a.accountId), details: accounts });
});

const origin = () => new URL(test.info().project.use.baseURL!).origin;
const speak = (page: Page, lang: Lang) => page.context().addCookies([{ name: LANG_COOKIE, value: lang, url: origin() }]);
const signIn = (context: BrowserContext, who: E2eAccount) => context.addCookies([{ ...who.cookie, url: origin() }]);
async function someone(): Promise<E2eAccount> {
  const who = await e2eAccount({ displayName: `e2e c13 ${randomBytes(3).toString('hex')}` });
  members.push(who);
  return who;
}
/** A phone in this language, with a member in it. */
async function memberOn(page: Page, lang: Lang): Promise<E2eAccount> {
  const who = await someone();
  await speak(page, lang);
  await signIn(page.context(), who);
  return who;
}
/** A code may be sent ten times an hour to one network address. */
const ownAddress = (context: BrowserContext) => {
  const ip = `198.51.100.${randomInt(130, 200)}`;
  return context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
};

/* ───────────── the feed, the chooser, the sheet ───────────── */

const feedOf = (place: string | null, work?: string) => `/?${new URLSearchParams({ ...(place && { place }), ...(work && { work }), pane: 'stories' })}`;
async function openFeed(page: Page, address: string): Promise<Locator> {
  await page.goto(address);
  const view = page.getByTestId('now-view');
  await expect(view).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  return view;
}
const opener = (page: Page) => page.getByTestId('feed-pane').getByTestId('post-button');
const sheet = (page: Page) => page.getByTestId('post-sheet');
const title = (page: Page) => page.getByTestId('post-title');
const near = (page: Page) => page.getByTestId('post-near');
const search = (page: Page) => page.getByTestId('post-search');
const found = (page: Page, of?: string) => page.locator(of ? `[data-testid="post-found"][data-page="${of}"]` : '[data-testid="post-found"]');
const box = (page: Page) => page.getByTestId('post-words');
const send = (page: Page) => page.getByTestId('post-send');
const forPage = (page: Page) => page.getByTestId('post-for').locator('span');
const where = (page: Page) => page.getByTestId('now-posted-where');
const keys = (view: Locator) => view.locator('li[data-key]').evaluateAll((all) => all.map((li) => (li as HTMLElement).dataset.key!));

/** "Post" in the feed, tapped: the question stands there. */
async function ask(page: Page, lang: Lang) {
  await opener(page).click();
  await expect(title(page)).toHaveText(WORDS[lang].which, { timeout: 30_000 });
  await expect(page.getByTestId('post-chooser')).toBeVisible();
}
/** Writes and sends, in the sheet that is open. */
async function post(page: Page, lang: Lang, words: string) {
  await box(page).fill(words);
  await send(page).click();
  await expect(title(page)).toHaveText(WORDS[lang].sent, { timeout: 30_000 });
}
const postsOf = (who: E2eAccount) =>
  e2eDb()<{ id: string; page: string; body: string }[]>`select post_id as id, page_kind || ':' || page_id as page, body from app.post where account_id = ${who.accountId} order by created_at`;

/** The address, and what this tab holds of a tap. */
const now = (page: Page) => page.evaluate(() => ({ at: location.pathname + location.search + location.hash, kept: sessionStorage.getItem('deshmap.do') }));
const entryIndex = (page: Page) => page.evaluate(() => (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation.currentEntry.index);

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(400); // a sheet's rise
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/* ───────────── in the feed ───────────── */

for (const lang of LANGS) {
  const w = WORDS[lang];

  test(`“Post” in the feed asks which page, the place on the map first; the post then stands first in the feed (${lang})`, async ({ page }) => {
    const area = await areaOf(0, lang);
    const who = await memberOn(page, lang);
    // Nothing of the sheet comes with the feed: not its code, and not the name.
    const early: string[] = [];
    page.on('response', async (r) => {
      if (r.request().resourceType() === 'script') early.push(await r.text().catch(() => ''));
      if (new URL(r.url()).pathname === '/api/auth/account') early.push(WORDS.bn.which);
    });
    const view = await openFeed(page, feedOf(area.id));
    await expect(opener(page)).toHaveText(w.post);
    await page.waitForLoadState('networkidle');
    expect(early.length).toBeGreaterThan(0);
    expect(early.filter((code) => code.includes(WORDS.bn.which))).toEqual([]);
    expect(early.filter((code) => code.includes('post-like-problem')), 'nor the heart, while there is no post').toEqual([]);
    const [at, first] = [await now(page), await entryIndex(page)];
    await view.evaluate((el) => el.scrollTo(0, 1200)); // the reader is well down the list
    expect(await view.evaluate((el) => el.scrollTop)).toBeGreaterThan(600);

    await ask(page, lang);
    await expect(title(page)).toBeFocused();
    await expect(near(page)).toHaveCount(1);
    await expect(near(page)).toHaveAttribute('data-page', `place:${area.id}`);
    for (const said of [area.name[lang], w.place, w.map]) await expect(near(page)).toContainText(said);
    await expect(box(page)).toHaveCount(0); // no words before there is a page
    await expect(near(page)).toBeInViewport({ ratio: 1 });
    await expect(search(page)).toBeInViewport({ ratio: 1 });
    await shot(page, `${lang}-1-asks`);

    await near(page).click();
    await expect(title(page)).toHaveText(w.post);
    await expect(forPage(page)).toHaveText(area.name[lang]);
    await expect(box(page)).toBeFocused();
    await expect(page.getByTestId('post-name-line')).toContainText(who.displayName, { timeout: 30_000 });
    await expect(page.getByTestId('post-another')).toHaveText(w.another);
    await shot(page, `${lang}-2-chosen`);
    await post(page, lang, 'e2e ফিড থেকে');
    const [mine] = await postsOf(who);
    expect(mine).toMatchObject({ page: `place:${area.id}`, body: 'e2e ফিড থেকে' });
    // It is there while the sheet still says that it is posted.
    await expect.poll(async () => (await keys(view))[0], { timeout: 30_000 }).toBe(`post:${mine!.id}`);
    await shot(page, `${lang}-3-sent`);
    await page.getByTestId('post-done').click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(opener(page)).toBeFocused();
    await expect(view.locator(`li[data-key="post:${mine!.id}"]`)).toBeInViewport({ ratio: 0.9 });
    await expect(view.getByTestId('post-like')).toHaveCount(1);
    await expect(where(page)).toHaveCount(0);
    await expect.poll(async () => [await now(page), await entryIndex(page)]).toEqual([at, first]); // the sheet closes by a step back, which takes the browser a moment
    await shot(page, `${lang}-4-first`);

    // The next post is a new one: the question again, whichever way the sheet closes.
    for (const close of [() => page.getByTestId('post-close').click(), () => page.keyboard.press('Escape'), () => page.touchscreen.tap(180, 12), () => page.goBack()]) {
      await ask(page, lang);
      await close();
      await expect(sheet(page)).toHaveCount(0);
      await expect(opener(page)).toBeFocused();
      await expect.poll(() => entryIndex(page)).toBe(first);
    }
  });

  test(`a firm by a part of its name; a page outside the reach: the feed says where the post is, with the way there (${lang})`, async ({ page }) => {
    const [area, firm] = [await areaOf(1, lang), await firmOf(LANGS.indexOf(lang))];
    const who = await memberOn(page, lang);
    const view = await openFeed(page, feedOf(area.id));
    await page.getByTestId('now-posts-chip').click(); // it stays pressed
    await expect(view).toHaveAttribute('data-status', 'ready');
    await ask(page, lang);
    await search(page).fill(firm.part);
    await expect(near(page)).toHaveCount(0); // room for the answers
    await expect(found(page, `firm:${firm.id}`)).toBeVisible({ timeout: 30_000 });
    // What kind of page it is, and its address, by which two of one name are told apart.
    const group = page.getByRole('region', { name: w.firms, exact: true });
    await expect(group.locator(`[data-page="firm:${firm.id}"]`)).toContainText(firm.name);
    await expect(group.locator(`[data-page="firm:${firm.id}"]`)).toContainText(firm.address.slice(0, 10));
    await shot(page, `${lang}-5-found`);
    await found(page, `firm:${firm.id}`).click();
    await expect(forPage(page)).toHaveText(firm.name);
    await expect(box(page)).toBeFocused();
    await post(page, lang, 'e2e প্রতিষ্ঠানের পাতায়');
    const [mine] = await postsOf(who);
    expect(mine!.page).toBe(`firm:${firm.id}`);
    await page.getByTestId('post-done').click();
    await expect(where(page)).toContainText(w.where(firm.name), { timeout: 30_000 });
    await expect(where(page)).toBeInViewport({ ratio: 1 });
    await expect(view.locator('[role="status"]')).toContainText(w.where(firm.name));
    expect(await keys(view)).not.toContain(`post:${mine!.id}`);
    await expect(page.getByTestId('now-posts-chip')).toHaveAttribute('aria-pressed', 'true');
    await shot(page, `${lang}-6-elsewhere`);
    await expect(where(page).getByRole('link')).toHaveText(w.see);
    await expect(where(page).getByRole('link')).toHaveAttribute('href', `/p/${mine!.id}`);
    // The line goes with its list: at another reach, and at another chip.
    if (lang === 'en') await page.getByTestId('reach-row').getByRole('radio', { name: 'District', exact: true }).click();
    else await page.getByTestId('now-posts-chip').click();
    await expect(where(page)).toHaveCount(0);
    // On the firm's own page it stands with its name.
    await page.goto(`/firm/${firm.id}`);
    await expect(page.getByTestId('posts-section').getByTestId('post-card')).toHaveCount(1);
  });

  test(`nothing found: one line, and what else can be typed (${lang})`, async ({ page }) => {
    await memberOn(page, lang);
    await openFeed(page, feedOf(null)); // the whole country: nothing is offered
    await ask(page, lang);
    await expect(near(page)).toHaveCount(0);
    await expect(page.getByTestId('post-chooser').locator('label')).toContainText(w.search);
    await shot(page, `${lang}-7-country`);
    await search(page).fill('zzqqxxyy');
    await expect(page.getByTestId('post-none')).toContainText(w.none, { timeout: 30_000 });
    await expect(page.getByTestId('post-none')).toContainText('“zzqqxxyy”');
    await expect(found(page)).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(title(page)).toHaveText(w.which);
    await shot(page, `${lang}-8-none`);
    // One long word, as a pasted tender number or address is.
    const long = 'zzqqxxyy'.repeat(8);
    await search(page).fill(long);
    await expect(page.getByTestId('post-none')).toContainText(long, { timeout: 30_000 });
    expect(await page.getByTestId('post-chooser').evaluate((el) => el.scrollWidth - el.clientWidth), 'nothing to scroll sideways').toBe(0);
  });

  test(`a visitor joins and is back at the question; the map’s own address stays (${lang})`, async ({ page, context }) => {
    const area = await areaOf(2, lang);
    const who = await someone();
    await ownAddress(context);
    await speak(page, lang);
    const view = await openFeed(page, feedOf(area.id, area.work));
    const [at, first] = [await now(page), await entryIndex(page)];
    await opener(page).click();
    await expect(page.getByTestId('join-lead')).toContainText(w.lead, { timeout: 30_000 });
    await expect(page.getByTestId('join-sheet')).toHaveCount(1);
    await page.getByTestId('join-way-email').click();
    await page.getByTestId('join-address-input').fill(who.detail);
    const since = Date.now();
    await page.getByTestId('join-send').click();
    await expect(page.getByTestId('join-code-input')).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('join-code-input').fill((await readOutbox(who.detail, { since })).code!);
    await expect(title(page)).toHaveText(w.which, { timeout: 45_000 });
    await expect(page.getByTestId('join-sheet')).toHaveCount(0);
    await expect(page.getByTestId('feed-join')).toHaveCount(0);
    await expect(near(page)).toHaveCount(2);
    expect(await now(page)).toEqual(at);
    await near(page).first().click();
    await post(page, lang, 'e2e সদ্য যোগ দিয়ে');
    await page.getByTestId('post-done').click();
    const [mine] = await postsOf(who);
    expect(mine!.page).toBe(`work:${area.work}`);
    await expect.poll(async () => (await keys(view))[0], { timeout: 30_000 }).toBe(`post:${mine!.id}`);
    await expect.poll(async () => [await now(page), await entryIndex(page)]).toEqual([at, first]); // the sheet closes by a step back, which takes the browser a moment
  });
}

test('with a work open on the map the work comes first, then the place; each named as on its own page. Under “Following” with nothing followed a line says where the post is', async ({ page }) => {
  const area = await areaOf(3, 'en');
  const who = await memberOn(page, 'en');
  const view = await openFeed(page, feedOf(area.id, area.work));
  await page.getByTestId('now-following-chip').click();
  await expect(page.getByTestId('now-following-empty-text')).toBeVisible();
  await ask(page, 'en');
  await expect(near(page)).toHaveCount(2);
  expect(await near(page).evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.page))).toEqual([`work:${area.work}`, `place:${area.id}`]);
  await expect(near(page).first()).toContainText(WORDS.en.work);
  await shot(page, 'en-9-work');
  await near(page).first().click();
  const name = await forPage(page).innerText();
  await post(page, 'en', 'e2e about this work');
  await page.getByTestId('post-done').click();
  await expect(sheet(page)).toHaveCount(0);
  const [mine] = await postsOf(who);
  expect(mine!.page).toBe(`work:${area.work}`);
  await expect(where(page)).toContainText(WORDS.en.where(name));
  await expect(where(page)).toBeInViewport({ ratio: 1 });
  await shot(page, 'en-10-following');
  await page.getByTestId('now-following-chip').click();
  await expect(where(page)).toHaveCount(0);
  await expect.poll(async () => (await keys(view))[0], { timeout: 30_000 }).toBe(`post:${mine!.id}`);
  await page.goto(`/w/${area.work}`);
  expect(name).toBe(await page.getByRole('heading', { level: 1 }).innerText());
  await expect(page.getByTestId('posts-section').getByTestId('post-body').first()).toHaveText('e2e about this work');
});

test('over a long list of answers the box to search in stays in reach', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 400 }); // the keyboard is open
  await memberOn(page, 'en');
  await openFeed(page, feedOf(null));
  await ask(page, 'en');
  await search(page).fill('rahman');
  await expect(found(page).nth(4)).toBeAttached({ timeout: 30_000 });
  const chooser = page.getByTestId('post-chooser');
  await chooser.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await expect(found(page).last()).toBeInViewport();
  await expect(search(page)).toBeInViewport({ ratio: 1 });
  expect(await chooser.evaluate((el) => el.scrollTop), 'the list is longer than the sheet').toBeGreaterThan(200);
  await search(page).click();
  await page.keyboard.type('s');
  await expect(search(page)).toHaveValue('rahmans');
});

test('the map moves while the question stands there: the places it was asked with stay under the finger', async ({ page }) => {
  const [area, other] = [await areaOf(11, 'en'), await areaOf(12, 'en')];
  await memberOn(page, 'en');
  await openFeed(page, feedOf(area.id));
  await ask(page, 'en');
  await expect(near(page)).toHaveAttribute('data-page', `place:${area.id}`);
  // As "Keep my area where I am" does it.
  await page.evaluate((to) => (window as unknown as { next: { router: { replace: (to: string) => void } } }).next.router.replace(to), feedOf(other.id));
  await expect(page.getByTestId('now-heading')).toContainText(other.name.en, { timeout: 45_000 });
  await expect(page.getByTestId('post-chooser')).toBeVisible();
  await expect(near(page)).toHaveAttribute('data-page', `place:${area.id}`);
});

test('another page after the words are written: they stay, and the post is on that page alone; closed by mistake, both are there again', async ({ page }) => {
  const [area, other] = [await areaOf(4, 'bn'), await areaOf(4, 'en')];
  const who = await memberOn(page, 'bn');
  await openFeed(page, feedOf(area.id));
  await ask(page, 'bn');
  await near(page).click();
  await box(page).fill('e2e ভুল পাতা');
  await page.getByTestId('post-another').click();
  await expect(title(page)).toHaveText(WORDS.bn.which);
  await expect(title(page)).toBeFocused();
  await expect(page.getByTestId('post-chooser')).toContainText('আপনার লেখা হারাবে না।');
  await search(page).fill(other.typed);
  await expect(found(page, `place:${other.id}`)).toBeVisible({ timeout: 30_000 });
  // A place says which kind it is, and where: two can share a name.
  await expect(page.getByRole('region', { name: WORDS.bn.places, exact: true }).locator(`[data-page="place:${other.id}"]`)).toContainText('উপজেলা');
  await expect(found(page, `place:${other.id}`)).toContainText('জেলা');
  await found(page, `place:${other.id}`).click();
  await expect(forPage(page)).toHaveText(other.name.bn);
  await expect(box(page)).toHaveValue('e2e ভুল পাতা');
  await expect(box(page)).toBeFocused();

  await page.goBack();
  await expect(sheet(page)).toHaveCount(0);
  await opener(page).click();
  await expect(forPage(page)).toHaveText(other.name.bn);
  await expect(box(page)).toHaveValue('e2e ভুল পাতা');
  await expect(title(page)).toHaveText(WORDS.bn.post);
  await send(page).click();
  await expect(title(page)).toHaveText(WORDS.bn.sent, { timeout: 30_000 });
  expect((await postsOf(who)).map(({ page: on, body }) => [on, body])).toEqual([[`place:${other.id}`, 'e2e ভুল পাতা']]);
  await page.keyboard.press('Escape');
  await expect(where(page)).toContainText(other.name.bn, { timeout: 30_000 });
});

test.describe('answers that come late, not at all, or are made up', () => {
  test.use({ serviceWorkers: 'block' }); // a request that goes through it is not seen by page.route

  test('Enter chooses only from the answer to what stands in the box, and a slow answer to older words is dropped', async ({ page }) => {
    // The answers of the first words come late; so do those of the last.
    const area = await areaOf(5, 'en');
    await memberOn(page, 'en');
    await openFeed(page, feedOf(null));
    let late: () => void = () => {};
    const answered = new Promise<void>((resolve) => (late = resolve));
    const [old, more] = [area.typed.slice(0, 3), `${area.typed} road`];
    await page.route((url) => url.pathname === '/api/search', async (route: Route) => {
      if (![old, more].includes(new URL(route.request().url()).searchParams.get('q')?.trim() ?? '')) return route.continue();
      await answered;
      await route.continue().catch(() => {}); // given up by the page
    });
    await ask(page, 'en');
    await search(page).fill(old);
    await page.keyboard.press('Enter'); // nothing is there to choose yet
    await expect(page.getByTestId('post-chooser')).toBeVisible();
    await search(page).fill(area.typed);
    await expect(found(page, `place:${area.id}`)).toBeVisible({ timeout: 30_000 });
    const list = await found(page).evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.page));
    // The answer on screen is to the words before: Enter waits for that to the new ones.
    await search(page).fill(more);
    await page.waitForTimeout(400);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    await expect(page.getByTestId('post-chooser')).toBeVisible();
    await search(page).fill(area.typed);
    await expect(found(page, `place:${area.id}`)).toBeVisible({ timeout: 30_000 });
    late();
    await page.waitForTimeout(800);
    expect(await found(page).evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.page))).toEqual(list);
    await page.keyboard.press('Enter');
    await expect(sheet(page).getByTestId('post-for')).toHaveAttribute('data-page', list[0]!);
  });

  test('the feed cannot be read again after a post: it stays as it was, and the line leads to the post', async ({ page, allowProblems }) => {
    allowProblems.value = true; // the cut
    const area = await areaOf(9, 'en');
    const who = await memberOn(page, 'en');
    const view = await openFeed(page, feedOf(area.id));
    const before = await keys(view);
    await page.route((url) => url.pathname === '/api/now', (route) => route.abort('connectionreset'));
    await ask(page, 'en');
    await near(page).click();
    await post(page, 'en', 'e2e cut off');
    await page.getByTestId('post-done').click();
    await expect(where(page)).toContainText(WORDS.en.where(area.name.en), { timeout: 30_000 });
    expect(await keys(view)).toEqual(before);
    const [mine] = await postsOf(who);
    await where(page).getByRole('link').click();
    await expect(page).toHaveURL(new RegExp(`/p/${mine!.id}$`), { timeout: 30_000 });
    await expect(page.getByTestId('post-body')).toHaveText('e2e cut off');
  });

  test('the feed is read again late, or never: a reader who has gone on down the list stays there, and a line says where the post is', async ({ page }) => {
    await page.clock.install();
    const area = await areaOf(13, 'en');
    await memberOn(page, 'en');
    const view = await openFeed(page, feedOf(area.id));
    let answer: () => void = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    let held = 0;
    await page.route((url) => url.pathname === '/api/now', async (route) => {
      held += 1;
      if (held > 1) return; // never
      await answered;
      await route.continue();
    });
    const postOne = async (words: string) => {
      await ask(page, 'en');
      await near(page).click();
      await post(page, 'en', words);
      await page.getByTestId('post-done').click();
      await expect(sheet(page)).toHaveCount(0);
    };
    await postOne('e2e late');
    await expect.poll(() => held).toBe(1);
    await view.evaluate((el) => (el.scrollTop = 500));
    const read = () => view.evaluate((el) => [...el.querySelectorAll<HTMLElement>('li[data-key]')].filter((li) => li.getBoundingClientRect().bottom > el.getBoundingClientRect().top).slice(0, 1).map((li) => [li.dataset.key, Math.round(li.getBoundingClientRect().top)])[0]);
    const before = await read();
    answer();
    await expect(view.locator('li[data-key]').first()).toContainText('e2e late', { timeout: 30_000 });
    expect(await read(), 'the item being read has not moved').toEqual(before);

    // At the top, and no answer ever comes.
    await view.evaluate((el) => (el.scrollTop = 0));
    await postOne('e2e never');
    await expect.poll(() => held).toBe(2);
    await expect(where(page)).toHaveCount(0);
    await page.clock.fastForward(21_000);
    await expect(where(page)).toContainText(WORDS.en.where(area.name.en));
    await expect(view.locator('li[data-key]').first()).toContainText('e2e late');
  });

  test('a post that waits for a moderator is not looked for in the feed: the sheet has said so', async ({ page }) => {
    const area = await areaOf(10, 'en');
    await memberOn(page, 'en');
    const view = await openFeed(page, feedOf(area.id));
    const before = await keys(view);
    let asked = 0;
    page.on('request', (r) => void (asked += Number(new URL(r.url()).pathname === '/api/now')));
    await page.route((url) => url.pathname === '/api/posts', (route) => route.fulfill({ status: 201, json: { id: 'e2eEntryWaits_01234567', state: 'waiting' } }));
    await ask(page, 'en');
    await near(page).click();
    await box(page).fill('e2e waits');
    await send(page).click({ timeout: 30_000 });
    await expect(page.getByTestId('post-done')).toBeVisible({ timeout: 30_000 });
    await expect(title(page)).not.toHaveText(WORDS.en.sent);
    await page.getByTestId('post-done').click();
    await expect(sheet(page)).toHaveCount(0);
    await page.waitForLoadState('networkidle');
    await expect(where(page)).toHaveCount(0);
    expect([await keys(view), asked]).toEqual([before, 0]);
  });
});

test('joining on Facebook leaves the page: back at the question, in the same place, and later at the page and the words; an address that somebody made up does nothing', async ({ page, context, thirdParty, allowProblems }) => {
  const area = await areaOf(6, 'bn');
  await ownAddress(context);
  await speak(page, 'bn');
  const address = feedOf(area.id);
  await openFeed(page, address);
  await opener(page).click();
  await expect(page.getByTestId('join-facebook')).toBeVisible({ timeout: 45_000 });
  const facebook = `9${Date.now()}`;
  await page.route(`${FAKE}/v27.0/dialog/oauth**`, (route) => {
    const url = new URL(route.request().url());
    url.searchParams.set('fake_user', facebook);
    return route.continue({ url: url.href });
  });
  await page.getByTestId('join-facebook').click();
  await page.waitForURL(`${FAKE}/**`, { timeout: 45_000 });
  await page.getByTestId('fake-facebook-yes').click();
  await page.waitForURL((url) => url.pathname === '/', { timeout: 45_000 });
  // A person Facebook had not sent before chooses a name: in one Join sheet, not in two.
  await expect(page.getByTestId('join-name-input')).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId('join-sheet')).toHaveCount(1);
  const name = `e2e c13 ${randomBytes(3).toString('hex')}`;
  await page.getByTestId('join-name-input').fill(name);
  await page.getByTestId('join-finish').click();
  await page.getByTestId('join-area-skip').click({ timeout: 45_000 });
  await page.getByTestId('join-passkey-skip').click();
  await expect(title(page)).toHaveText(WORDS.bn.which, { timeout: 45_000 });
  await expect(near(page)).toHaveAttribute('data-page', `place:${area.id}`);
  const [account] = await e2eDb()<{ id: string }[]>`select account_id as id from app.account where display_name = ${name}`;
  members.push({ ...(await someone()), accountId: account!.id, way: 'facebook', detail: facebook });
  thirdParty.length = 0; // the fake Facebook
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(() => now(page)).toEqual({ at: address, kept: null });

  // Signed in on Facebook again with an account that is there: straight to the question.
  await context.clearCookies({ name: 'dm_session' });
  await openFeed(page, address);
  await opener(page).click();
  await page.getByTestId('join-facebook').click({ timeout: 45_000 });
  await page.waitForURL(`${FAKE}/**`, { timeout: 45_000 });
  await page.getByTestId('fake-facebook-yes').click();
  await page.waitForURL((url) => url.pathname === '/', { timeout: 45_000 });
  await expect(title(page)).toHaveText(WORDS.bn.which, { timeout: 45_000 });
  await expect(page.locator('dialog')).toHaveCount(1);
  await expect(page.getByText('আপনি ঢুকেছেন।'), 'the question says it').toHaveCount(0);

  // Signed out while they write, and in again there: the page they had chosen is there with the words, and nobody is asked again.
  allowProblems.value = true; // 401
  await near(page).click();
  await box(page).fill('e2e ফেসবুক ঘুরে');
  await expect(send(page)).toBeEnabled({ timeout: 30_000 });
  await context.clearCookies({ name: 'dm_session' });
  await send(page).click();
  await expect(page.getByTestId('post-problem')).not.toBeEmpty();
  await send(page).click();
  await page.getByTestId('join-facebook').click({ timeout: 45_000 });
  await page.waitForURL(`${FAKE}/**`, { timeout: 45_000 });
  await page.getByTestId('fake-facebook-yes').click();
  await page.waitForURL((url) => url.pathname === '/', { timeout: 45_000 });
  await expect(box(page)).toHaveValue('e2e ফেসবুক ঘুরে', { timeout: 45_000 });
  await expect(forPage(page)).toHaveText(area.name.bn);
  await expect(title(page)).toHaveText(WORDS.bn.post);
  await expect(page.locator('dialog')).toHaveCount(1);
  expect(await postsOf(members.at(-1)!)).toEqual([]);
  await send(page).click({ timeout: 30_000 });
  await expect(title(page)).toHaveText(WORDS.bn.sent, { timeout: 30_000 });
  expect((await postsOf(members.at(-1)!)).map(({ page: on, body }) => [on, body])).toEqual([[`place:${area.id}`, 'e2e ফেসবুক ঘুরে']]);
  await page.getByTestId('post-done').click();
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(() => now(page)).toEqual({ at: address, kept: null });
  await page.waitForLoadState('networkidle'); // the sheet's step back is over, and the page was drawn again
  thirdParty.length = 0;

  // The same address without a tap in this tab: for a member and for a visitor.
  for (const back of ['#join=done', '#join=no', '']) {
    await openFeed(page, `${address}&do=post${back}`);
    await expect.poll(() => now(page)).toEqual({ at: address, kept: null });
    await page.waitForTimeout(400);
    await expect(page.locator('dialog')).toHaveCount(0);
  }
  await context.clearCookies({ name: 'dm_session' });
  await openFeed(page, `${address}&do=post#join=no`);
  await expect.poll(() => now(page)).toEqual({ at: address, kept: null });
  await page.waitForTimeout(400);
  await expect(page.locator('dialog')).toHaveCount(0);
});

test('a sideways drag in the sheet does not move the feed behind it, and “All works” gives way to “Now” after a post', async ({ page }) => {
  const area = await areaOf(7, 'bn');
  const who = await memberOn(page, 'bn');
  const view = await openFeed(page, feedOf(area.id));
  await page.locator('#feed-tab-all').click();
  await expect(page.getByTestId('feed-pane')).toHaveAttribute('data-tab', 'all');
  await ask(page, 'bn');
  await near(page).click();
  await box(page).fill('e2e টেনে');
  const { x, y, width, height } = (await box(page).boundingBox())!;
  await page.mouse.move(x + width - 20, y + height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(x + width - 20 - i * 25, y + height / 2);
  await page.mouse.up();
  await page.waitForTimeout(500);
  await expect(page.getByTestId('panes')).toHaveAttribute('data-pane', 'stories');
  await expect(send(page)).toBeEnabled();
  await send(page).click();
  await expect(title(page)).toHaveText(WORDS.bn.sent, { timeout: 30_000 });
  await page.getByTestId('post-done').click();
  await expect(page.getByTestId('feed-pane')).toHaveAttribute('data-tab', 'now');
  const [mine] = await postsOf(who);
  await expect(view.locator(`li[data-key="post:${mine!.id}"]`)).toBeInViewport({ ratio: 0.9, timeout: 30_000 });
});

/* ───────────── on a page of the record ───────────── */

test('“Post” on each kind of page, and on a work’s entry, is for that page: nobody is asked, and it lands there', async ({ page }) => {
  const [area, firm] = [await areaOf(8, 'en'), await firmOf(2)];
  const who = await memberOn(page, 'en');
  const [office] = await e2eDb()<{ id: string }[]>`
    select office_id::text as id from pub.office o where n_works between 5 and 40 and not exists (select 1 from app.post p where p.page_kind = 'office' and p.page_id = o.office_id::text) order by md5(office_id::text) limit 1`;
  for (const [path, inside, is] of [
    [`/w/${area.work}`, 'contribute-entry', `work:${area.work}`],
    [`/place/${area.id}`, 'posts-section', `place:${area.id}`],
    [`/office/${office!.id}`, 'posts-section', `office:${office!.id}`],
    [`/firm/${firm.id}`, 'posts-section', `firm:${firm.id}`],
  ] as const) {
    await page.goto(path);
    const button = page.getByTestId('post-button');
    await expect(button, path).toHaveCount(1);
    await page.getByTestId(inside).getByTestId('post-button').click();
    await expect(box(page), path).toBeVisible({ timeout: 30_000 });
    await expect(title(page), path).toHaveText(WORDS.en.post);
    await expect(page.getByTestId('post-chooser'), path).toHaveCount(0);
    await expect(page.getByTestId('post-another'), path).toHaveCount(0);
    expect(nfc(await forPage(page).innerText()), path).toBe(nfc(await page.getByRole('heading', { level: 1 }).innerText()));
    await expect(page.getByTestId('post-name-line')).toBeVisible({ timeout: 30_000 });
    await post(page, 'en', `e2e from ${is}`);
    await page.getByTestId('post-done').click();
    await expect(page.getByTestId('posts-section').getByTestId('post-body').first(), path).toHaveText(`e2e from ${is}`, { timeout: 30_000 });
  }
  expect((await postsOf(who)).map(({ page: on, body }) => [on, body])).toEqual(
    [`work:${area.work}`, `place:${area.id}`, `office:${office!.id}`, `firm:${firm.id}`].map((is) => [is, `e2e from ${is}`]),
  );
});
