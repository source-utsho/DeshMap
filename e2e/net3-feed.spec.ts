import type { Locator, Page } from '@playwright/test';
import sharp from 'sharp';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import type { NowPage } from '../src/lib/data/now';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { cleanPosts, refuseLive, seedPost, type SeedPost } from '../src/lib/posts/testing';
import type { PageRef } from '../src/lib/posts/types';
import { expect, mapReady, OWN_PAGE, PREVIEW_KEY, test } from './fixtures';

// Network step 3, card 13a: people's posts in the feed (docs/specs/network-3-posts, C24, C25, and C5 "in the
// feed at once"): where a post stands and what its card says, the server's copy and the live list alike, the
// chip "People's posts", "You follow", coming back from a post, and deleting one. Which posts a reach holds is
// tested in src/lib/data/now-posts.int.test.ts, the two addresses in net3-now-api.spec.ts.
// Run with E2E_NET3=1 (playwright.config.ts).

test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');

const WORDS = {
  bn: {
    post: 'পোস্ট করুন', chip: 'মানুষের পোস্ট', intro: /নথির খবর আর মানুষের পোস্ট/, only: /নিজের কথা/, end: 'এর চেয়ে পুরোনো কিছু এখানে দেখানো হয় না।', ended: 'এর চেয়ে পুরোনো কিছু এখানে দেখানো হয় না। আরও পুরোনো পোস্ট থাকলে “মানুষের পোস্ট” চাপলে পাবেন।', noneAtAll: 'গত ১৮০ দিনেও কোনো পোস্ট নেই।', open: 'মানুষের পোস্ট দেখুন', none: 'গত ৩০ দিনে এখানে কোনো পোস্ট নেই।', wider: 'পুরো উপজেলা দেখুন', noneFollowed: 'আপনি যা অনুসরণ করেন, তা নিয়ে গত ৩০ দিনে কোনো পোস্ট নেই।',
    union: 'ইউনিয়ন', upazila: 'উপজেলা', district: 'জেলা', mark: 'আপনি অনুসরণ করেন', older: 'আগের পোস্ট, ১৮০ দিন পর্যন্ত', deleted: 'আপনার পোস্টটি মুছে ফেলা হয়েছে।', likes: '৪০টি লাইক',
  },
  en: {
    post: 'Post', chip: 'People’s posts', intro: /The record and people’s posts/, only: /own words/, end: 'Nothing older is shown here.', ended: 'Nothing older is shown here. If there are older posts, they are under “People’s posts”.', noneAtAll: 'None in the last 180 days either.', open: 'See people’s posts', none: 'No posts here in the last 30 days.', wider: 'See the whole upazila', noneFollowed: 'No posts about what you follow in the last 30 days.',
    union: 'Union', upazila: 'Upazila', district: 'District', mark: 'You follow', older: 'Earlier posts, back to 180 days', deleted: 'Your post has been deleted.', likes: '40 likes',
  },
} as const;
// Bangla text in the page and in this file may differ in Unicode form (য় as one or two code points).
const nfc = (s: string | null) => (s ?? '').normalize('NFC');

interface Area {
  upazila: string;
  /** A work signed there these days, and the day. */
  work: string;
  firm: string;
  signed: string;
}

/** An upazila for one test in one language: the two are read side by side, and other tests post elsewhere. */
async function areaOf(nth: number, lang: Lang): Promise<Area> {
  const [area] = await e2eDb()<Area[]>`
    select upazila_id as upazila, (array_agg(anchor_record_id order by work_id))[1] as work, (array_agg(firm_id::text order by work_id))[1] as firm, (array_agg(signed_at::date::text order by work_id))[1] as signed
      from pub.work where signed_at > now() - interval '25 days' and signed_at < now() - interval '2 days' and anchor_record_id like 'C-%' and firm_id is not null and upazila_id like 'U-%' and upazila_id not in ('U-166', 'U-213')
     group by 1 having count(*) between 4 and 12 order by md5(upazila_id || 'feed') offset ${nth * LANGS.length + LANGS.indexOf(lang)} limit 1`;
  expect(area, 'an upazila of its own').toBeTruthy();
  return area!;
}

const RUN = `e2e feed ${testIp()} ${Date.now()}`;
const members: E2eAccount[] = [];
async function member(name = 'e2e রিনা'): Promise<E2eAccount> {
  const account = await e2eAccount({ displayName: name });
  members.push(account);
  return account;
}
const seed = async (by: E2eAccount, page: PageRef, minutes: number, post: Partial<SeedPost> = {}) =>
  (await seedPost({ body: `${RUN} ${minutes}`, createdAt: new Date(Date.now() - minutes * 60_000), ...post, accountId: by.accountId, page })).postId;

test.beforeAll(() => refuseLive(e2eDb()));
test.afterEach(async () => {
  const made = members.splice(0);
  if (made.length === 0) return;
  const accounts = made.map((a) => a.accountId);
  await cleanPosts({ accounts });
  await cleanSignup({ accounts, details: made });
});

const originOf = () => new URL(test.info().project.use.baseURL!).origin;
async function signIn(page: Page, as: E2eAccount) {
  await page.context().addCookies([{ ...as.cookie, url: originOf() }]);
}
async function speak(page: Page, lang: Lang) {
  await page.context().addCookies([{ name: LANG_COOKIE, value: lang, url: originOf() }]);
}
const feedOf = (place: string) => `/?place=${place}&pane=stories`;
async function ready(page: Page): Promise<Locator> {
  const view = page.getByTestId('now-view');
  await expect(view).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  return view;
}
/** The feed of a place by its address. */
async function open(page: Page, place: string, lang: Lang): Promise<Locator> {
  await speak(page, lang);
  await page.goto(feedOf(place));
  return ready(page);
}
const item = (view: Locator, id: string) => view.locator(`li[data-key="post:${id}"]`);
const card = (view: Locator, id: string) => item(view, id).getByTestId('post-card');
const keys = (view: Locator) => view.locator('li[data-key]').evaluateAll((all) => all.map((li) => (li as HTMLElement).dataset.key!));
/** Which items are on the first screenful of the list, and where. */
const onScreen = (view: Locator) =>
  view.locator('li[data-key]').evaluateAll((all) =>
    all.flatMap((li) => {
      const { top, bottom } = li.getBoundingClientRect();
      return bottom > 0 && top < window.innerHeight ? [`${(li as HTMLElement).dataset.key} ${Math.round(top)}`] : [];
    }),
  );
const chip = (page: Page) => page.getByTestId('now-posts-chip');
async function follow(page: Page, items: { kind: string; id: string }[]) {
  const since = new Date(Date.now() - 86_400_000).toISOString();
  await page.addInitScript((store) => localStorage.setItem('dm-follow-v1', JSON.stringify(store)), { v: 1, items: items.map((i) => ({ ...i, since })), seen: {}, sync: false, pending: [], lastVisit: since });
}
/** Next draws the page anew from the server, as after joining. */
const drawAgain = (page: Page) => page.evaluate(() => (window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh());

for (const lang of LANGS) {
  const w = WORDS[lang];

  test(`a post stands first on its day, by its time and not its likes, and its card is whole (${lang})`, async ({ page }) => {
    const area = await areaOf(0, lang);
    const author = await member();
    const at = (hour: number) => new Date(`${area.signed}T${String(hour).padStart(2, '0')}:00:00+06:00`);
    const liked = await seed(author, { kind: 'place', id: area.upazila }, 0, { createdAt: at(9), likeCount: 40 });
    const newer = await seed(author, { kind: 'work', id: area.work }, 0, { createdAt: at(12), body: `${RUN}\nhttps://example.com/<b>x</b>` });
    const view = await open(page, area.upazila, lang);

    const answer = (await (await page.request.get(`/api/now?place=${area.upazila}`, { headers: OWN_PAGE })).json()) as NowPage;
    expect(await keys(view), 'the order is the server’s').toEqual(answer.items.map((i) => i.key));
    const thatDay = answer.items.filter((i) => i.date === area.signed).map((i) => i.key);
    expect(thatDay.slice(0, 2)).toEqual([`post:${newer}`, `post:${liked}`]);
    expect(thatDay.length, 'and the record’s events of that day under them').toBeGreaterThan(2);

    const post = card(view, newer);
    await expect(post.getByTestId('post-name')).toHaveText('e2e রিনা');
    expect(await post.getByTestId('post-body').innerText()).toBe(`${RUN}\nhttps://example.com/<b>x</b>`);
    await expect(post.getByTestId('post-page'), 'its page is named').toHaveAttribute('href', `/w/${area.work}`);
    await expect(post.getByTestId('record-strip')).toBeVisible();
    await expect(post.getByTestId('post-comments')).toHaveAttribute('href', `/p/${newer}`);
    await expect(card(view, liked)).toContainText(w.likes);
    await expect(post.getByTestId('now-mark')).toHaveCount(0);
    await post.getByTestId('post-menu-button').click();
    await expect(post.getByTestId('post-share'), 'a visitor can share it').toBeVisible();
    await expect(post.getByTestId('post-delete')).toHaveCount(0);
    expect(nfc(await view.locator('header').first().innerText()), 'the header says what is in the list').toMatch(w.intro);
  });

  test(`the server’s copy and the live list are one: the same posts and events in the same places (${lang})`, async ({ page }) => {
    const area = await areaOf(1, lang);
    const author = await member('e2e মোহাম্মদ আনোয়ারুল ইসলাম চৌধুরী');
    const photo = { placeId: area.upazila, rough: true, picture: await sharp(await makeJpeg(480, 360)).webp().toBuffer() };
    await seed(author, { kind: 'work', id: area.work }, 1, { body: 'রাস্তার কাজ বন্ধ। '.repeat(12), photos: [photo, photo], likeCount: 3 });
    await seed(author, { kind: 'place', id: area.upazila }, 2);
    // Every frame from the first paint: which of the two is up, and where each of its items is. A visitor's
    // screen has the Join line above the list: the server's copy keeps its room.
    await page.addInitScript(() => {
      const frames: { copy: boolean; rows: string; words: string; post: string; fonts: string }[] = [];
      (window as unknown as { __frames: typeof frames }).__frames = frames;
      const sample = () => {
        const copy = document.querySelector('[data-testid="now-first"]');
        const box = copy ?? document.querySelector('[data-testid="now-view"]');
        const rows = [...(box?.querySelectorAll<HTMLElement>('li[data-key]') ?? [])].map((li) => {
          const { top, height } = li.firstElementChild!.getBoundingClientRect();
          return `${li.dataset.key} ${Math.round(top)} ${Math.round(height)}`;
        });
        const words = [...(box?.querySelectorAll<HTMLElement>('[data-testid^="post-"]:is([data-testid$=name], [data-testid$=time], [data-testid$=page], [data-testid$=body], [data-testid$=place], [data-testid$=likes], [data-testid$=comments])') ?? [])].map((el) => `${el.textContent} ${Math.round(el.getBoundingClientRect().x)}`);
        // "Post" above the list (card 13b), in both.
        const button = (copy ?? document.querySelector('[data-testid="feed-pane"]'))?.querySelector('[data-testid="post-button"]');
        const { x = 0, y = 0, width = 0, height = 0 } = button?.getBoundingClientRect() ?? {};
        const post = [button?.textContent, ...[x, y, width, height].map(Math.round)].join(' ');
        frames.push({ copy: !!copy, rows: rows.join('\n'), words: words.join('\n'), post, fonts: document.fonts.status });
        if (frames.length < 4000) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    const view = await open(page, area.upazila, lang);
    await expect(page.getByTestId('feed-join')).toBeVisible();
    await expect(page.getByTestId('suggest-card').first()).toBeVisible({ timeout: 30_000 });
    const frames = await page.evaluate(() => (window as unknown as { __frames: { copy: boolean; rows: string; words: string; post: string; fonts: string }[] }).__frames);
    const over = frames.findIndex((f) => !f.copy && f.rows !== '');
    expect(over, 'the server’s copy was up before').toBeGreaterThan(0);
    const [copy, live] = [frames[over - 1]!, frames[over]!];
    expect(copy.copy && copy.fonts).toBe('loaded');
    expect(copy.rows.split('\n').filter((row) => row.startsWith('post:')).length).toBeGreaterThanOrEqual(2);
    expect(live.rows).toBe(copy.rows);
    expect(live.words).toBe(copy.words);
    expect(copy.post).toMatch(new RegExp(`^${w.post} \\d+ \\d+ [1-9]\\d+ 4\\d$`));
    expect(live.post).toBe(copy.post);
    // Also when the heart and the menu come, whose code is not there yet.
    await expect(view.getByTestId('post-like').first()).toBeVisible({ timeout: 30_000 });
    await expect(view.getByTestId('post-menu-button')).toHaveCount(await view.getByTestId('post-card').count());
    const after = (await page.evaluate(() => (window as unknown as { __frames: { copy: boolean; rows: string; words: string }[] }).__frames)).slice(over);
    expect([...new Set(after.map((f) => `${f.rows}\n${f.words}`))], 'and nothing moves after it').toHaveLength(1);
    expect(await keys(view)).toEqual(live.rows.split('\n').map((row) => row.split(' ')[0]));
  });

  test(`“People’s posts”: posts alone, the reach still counts, and off again the list is as it was (${lang})`, async ({ page }) => {
    const area = await areaOf(2, lang);
    const author = await member();
    const [there] = await e2eDb()<{ id: string }[]>`
      select place_id as id from pub.place where district_id = (select district_id from pub.place where place_id = ${area.upazila}) and tier = 'upazila' and status = 'current' and place_id <> ${area.upazila} order by 1 limit 1`;
    const here = await seed(author, { kind: 'place', id: area.upazila }, 1);
    const near = await seed(author, { kind: 'place', id: there!.id }, 2);
    const old = await seed(author, { kind: 'place', id: area.upazila }, 40 * 24 * 60);
    const view = await open(page, area.upazila, lang);
    // As a reader leaves it: the older days are open, and the list is a little way down.
    await page.getByTestId('now-older').click();
    await expect(item(view, old)).toBeAttached();
    await view.evaluate((el) => (el.scrollTop = 30));
    const [before, where] = [await keys(view), await onScreen(view)];

    await expect(chip(page)).toHaveText(w.chip);
    await expect(chip(page)).toHaveAttribute('aria-pressed', 'false');
    await chip(page).click();
    await expect(chip(page)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => keys(view)).toEqual([`post:${here}`]);
    expect(nfc(await view.locator('header').first().innerText())).toMatch(w.only);
    await expect(page.getByTestId('now-thin'), 'nothing is said of the record').toHaveCount(0);
    await page.getByTestId('now-older').click();
    await expect(page.getByTestId('now-older-heading')).toHaveText(w.older);
    await expect.poll(() => keys(view)).toEqual([`post:${here}`, `post:${old}`]);
    // Another reach, with the chip still on.
    await page.getByTestId('reach-row').getByRole('radio', { name: w.district, exact: true }).click();
    await expect.poll(async () => (await keys(view)).filter((k) => [here, near, old].includes(k.slice(5)))).toEqual([`post:${here}`, `post:${near}`]);
    await expect(chip(page)).toHaveAttribute('aria-pressed', 'true');
    expect((await keys(view)).every((k) => k.startsWith('post:'))).toBe(true);
    await page.getByTestId('reach-row').getByRole('radio', { name: w.upazila, exact: true }).click();
    await expect.poll(() => keys(view)).toEqual([`post:${here}`]);

    await chip(page).click();
    await expect(chip(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await keys(view), 'at once, with the older days').toEqual(before);
    expect(await onScreen(view)).toEqual(where);
    await page.waitForLoadState('networkidle');
    expect(await keys(view)).toEqual(before);
    expect(await onScreen(view)).toEqual(where);
  });

  test(`“People’s posts” in a quiet union: one line says so and offers the wider reach (${lang})`, async ({ page }) => {
    const area = await areaOf(3, lang);
    const [union] = await e2eDb()<{ id: string }[]>`select place_id as id from pub.place where parent_id = ${area.upazila} and tier = 'union' and status = 'current' order by 1 limit 1`;
    const above = await seed(await member(), { kind: 'place', id: area.upazila }, 1);
    const view = await open(page, union!.id, lang);
    await page.getByTestId('reach-row').getByRole('radio', { name: w.union, exact: true }).click();
    await chip(page).click();
    await expect(page.getByTestId('now-posts-none')).toHaveText(w.none);
    await expect(view.locator('li[data-key]')).toHaveCount(0);
    await expect(page.getByTestId('now-wider')).toHaveText(w.wider);
    await page.getByTestId('now-older').click();
    await expect(page.getByTestId('now-end')).toHaveText(w.noneAtAll);
    await page.getByTestId('now-wider').click();
    await expect.poll(() => keys(view)).toEqual([`post:${above}`]);
    await expect(page.getByTestId('now-posts-none')).toHaveCount(0);
    await expect(page.getByTestId('reach-row').getByRole('radio', { checked: true })).toHaveText(w.upazila);
    await expect(chip(page)).toHaveAttribute('aria-pressed', 'true');
  });

  test(`“You follow” on a post of a followed firm’s work, and in “Following” (${lang})`, async ({ page }) => {
    const area = await areaOf(4, lang);
    const author = await member();
    const theirs = await seed(author, { kind: 'work', id: area.work }, 1);
    const other = await seed(author, { kind: 'place', id: area.upazila }, 2);
    await follow(page, [{ kind: 'firm', id: area.firm }]);
    const view = await open(page, area.upazila, lang);
    expect(nfc(await card(view, theirs).getByTestId('now-mark').innerText())).toBe(nfc(w.mark));
    await expect(card(view, other)).toBeVisible();
    await expect(card(view, other).getByTestId('now-mark')).toHaveCount(0);

    await page.getByTestId('now-following-chip').click();
    await expect(item(view, other)).toHaveCount(0);
    await expect(card(view, theirs).getByTestId('now-mark')).toBeVisible();
    await expect(view.getByTestId('now-item').first(), 'its works’ events too').toBeVisible();
    // To the post and back: still what is followed.
    const [all, where] = [await keys(view), await onScreen(view)];
    await card(view, theirs).getByTestId('post-comments').click();
    await expect(page.getByTestId('open-post')).toBeVisible({ timeout: 30_000 });
    await page.goBack();
    await ready(page);
    expect([await keys(view), await onScreen(view)]).toEqual([all, where]);
    await expect(page.getByTestId('now-following-chip')).toHaveAttribute('aria-pressed', 'true');
    await chip(page).click();
    await expect.poll(() => keys(view)).toEqual([`post:${theirs}`]);
    await e2eDb()`update app.post set state = 'hidden' where post_id = ${theirs}`;
    await chip(page).click();
    await chip(page).click();
    await expect(page.getByTestId('now-posts-none')).toHaveText(w.noneFollowed);
    await expect(page.getByTestId('now-wider')).toHaveCount(0);
  });

  test(`back from a post’s own address the feed is where it was; one deleted there is not drawn again (${lang})`, async ({ page }) => {
    const area = await areaOf(5, lang);
    const author = await member();
    const ids: string[] = [];
    for (let i = 1; i <= 9; i++) ids.push(await seed(author, { kind: 'place', id: area.upazila }, i));
    const old = await seed(author, { kind: 'place', id: area.upazila }, 40 * 24 * 60);
    await signIn(page, author);
    // By its address the server's copy comes too, and stands there again on the way back; by the rail it does not.
    let view: Locator;
    if (lang === 'bn') view = await open(page, area.upazila, lang);
    else {
      await speak(page, lang);
      await page.goto(`/?place=${area.upazila}`);
      await mapReady(page);
      await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
      await page.getByTestId('rail-stories').click();
      view = await ready(page);
    }
    await chip(page).click();
    await expect.poll(() => keys(view)).toEqual(ids.map((id) => `post:${id}`));
    await page.getByTestId('now-older').click();
    await expect(item(view, old)).toBeAttached();
    await item(view, ids[6]!).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const [all, where] = [await keys(view), await onScreen(view)];
    await card(view, ids[6]!).getByTestId('post-comments').click();
    await expect(page.getByTestId('open-post')).toBeVisible({ timeout: 30_000 });
    // Meanwhile a post further down is hidden: at the next look it is gone (C36), and nothing moves.
    await e2eDb()`update app.post set state = 'hidden' where post_id = ${old}`;
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { __seen: string[] }).__seen = seen;
      const sample = () => {
        if (document.querySelector('[data-testid="now-first"]')) seen.push('the server’s copy');
        const scrolled = document.querySelector('[data-testid="now-view"]')?.scrollTop;
        if (scrolled !== undefined) seen.push(String(Math.round(scrolled)));
        if (seen.length < 4000) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });

    await page.goBack();
    await ready(page);
    expect(await onScreen(view)).toEqual(where);
    await expect(item(view, old)).toHaveCount(0);
    all.pop();
    expect([await keys(view), await onScreen(view)]).toEqual([all, where]);
    expect([...new Set(await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen))], 'one picture from the first frame on').toHaveLength(1);
    await expect(chip(page)).toHaveAttribute('aria-pressed', 'true');

    await card(view, ids[6]!).getByTestId('post-comments').click();
    await expect(page.getByTestId('open-post')).toBeVisible();
    await page.getByTestId('post-menu-button').click();
    await page.getByTestId('post-delete').click();
    await page.getByTestId('post-delete-yes').click();
    await expect(page.getByTestId('post-gone')).toBeVisible();
    await page.goBack();
    await ready(page);
    expect(await keys(view), 'from the first frame on').toEqual(all.filter((k) => k !== `post:${ids[6]}`));
    await expect(card(view, ids[5]!)).toBeInViewport();
    await page.waitForLoadState('networkidle');
    expect(await keys(view)).toEqual(all.filter((k) => k !== `post:${ids[6]}`));
  });

  test(`where the list ends for good, the way on to people’s posts (${lang})`, async ({ page }) => {
    const area = await areaOf(10, lang);
    const id = await seed(await member(), { kind: 'place', id: area.upazila }, 1);
    // The country’s list ends after five pages; here its end comes with the older days.
    await page.route(/\/api\/now\?.*older=1/, (route) => route.fulfill({ json: { items: [], nextCursor: null, ended: true, older: true } }));
    const view = await open(page, area.upazila, lang);
    await page.getByTestId('now-older').click();
    await expect(page.getByTestId('now-ended')).toHaveText(w.ended);
    await expect(page.getByTestId('now-posts-open')).toHaveText(w.open);
    await page.getByTestId('now-posts-open').click();
    await expect.poll(() => keys(view)).toEqual([`post:${id}`]);
    await expect(chip(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(page), 'the button has gone with its list').toBeFocused();
    // Its own list has an end as well: nothing to lead to from there.
    await page.getByTestId('now-older').click();
    await expect(page.getByTestId('now-ended')).toHaveText(w.end);
    await expect(page.getByTestId('now-posts-open')).toHaveCount(0);
  });

  test(`a post deleted in the feed: a quiet line in its place, and the next item has the focus (${lang})`, async ({ page }) => {
    const area = await areaOf(6, lang);
    const author = await member();
    const first = await seed(author, { kind: 'place', id: area.upazila }, 1);
    const second = await seed(author, { kind: 'work', id: area.work }, 2);
    await signIn(page, author);
    const view = await open(page, area.upazila, lang);
    const all = await keys(view);
    expect(all.slice(0, 2)).toEqual([`post:${first}`, `post:${second}`]);
    const focused = () => page.evaluate(() => (document.activeElement?.closest('li[data-key]') as HTMLElement | null)?.dataset.key ?? document.activeElement?.tagName);
    const remove = async (id: string) => {
      await card(view, id).getByTestId('post-menu-button').click();
      await card(view, id).getByTestId('post-delete').click();
      await card(view, id).getByTestId('post-delete-yes').click();
      await expect(item(view, id)).toHaveCount(0);
    };
    await remove(second);
    const line = view.getByTestId('post-gone-line');
    await expect(line).toHaveText(w.deleted);
    await expect(view.getByRole('status').filter({ hasText: w.deleted })).toHaveCount(1);
    expect(await line.evaluate((el) => (el.previousElementSibling as HTMLElement | null)?.dataset.key)).toBe(`post:${first}`);
    expect(await focused(), 'an event of the record').toBe(all[2]);
    await page.waitForLoadState('networkidle');
    expect(await focused()).toBe(all[2]);
    await expect(page.getByTestId('panes')).toHaveAttribute('data-pane', 'stories');
    await expect(page).toHaveURL(/pane=stories/);

    await remove(first);
    await expect(line).toHaveCount(1);
    expect(await line.evaluate((el) => el.previousElementSibling)).toBeNull();
    expect(await focused()).toBe(all[2]);
    expect(await keys(view)).toEqual(all.slice(2));
  });
}

test('“Show more” goes on under a page of posts: each once, then the record’s events, and nothing is missing', async ({ page }) => {
  const area = await areaOf(7, 'bn');
  const author = await member();
  const ids = await Promise.all(Array.from({ length: 54 }, (_, i) => seed(author, { kind: 'place', id: area.upazila }, i + 1)));
  const view = await open(page, area.upazila, 'bn');
  await expect(view.locator('li[data-key]')).toHaveCount(50);
  await page.getByTestId('now-more').click();
  await expect.poll(async () => (await keys(view)).length).toBeGreaterThan(54);
  const all = await keys(view);
  expect(all.slice(0, 54)).toEqual(ids.map((id) => `post:${id}`));
  expect(all.slice(54).every((k) => !k.startsWith('post:'))).toBe(true);
  expect(new Set(all).size).toBe(all.length);
});

test('without scripts the feed reads the posts too, and each leads to its own address', async ({ browser, baseURL }) => {
  const area = await areaOf(8, 'en');
  const id = await seed(await member(), { kind: 'work', id: area.work }, 1, { likeCount: 40 });
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL, viewport: { width: 360, height: 740 }, isMobile: true, extraHTTPHeaders: { 'x-real-ip': testIp() } });
  try {
    await context.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`);
    await context.addCookies([{ name: LANG_COOKIE, value: 'en', url: baseURL! }]);
    const page = await context.newPage();
    await page.goto(feedOf(area.upazila));
    const copy = page.getByTestId('now-first');
    const post = copy.locator(`li[data-key="post:${id}"]`).getByTestId('post-card');
    await expect(post.getByTestId('post-name')).toHaveText('e2e রিনা');
    await expect(post.getByTestId('post-body')).toHaveText(`${RUN} 1`);
    await expect(post.getByTestId('record-strip')).toBeVisible();
    await expect(post).toContainText(WORDS.en.likes);
    // What only scripts can work is not there: no chip, no Join line, no menu.
    await expect(copy.getByRole('button')).toHaveCount(0);
    await expect(copy.getByText('Join, and your area')).toBeHidden();
    await post.getByTestId('post-comments').click();
    await expect(page).toHaveURL(new RegExp(`/p/${id}$`));
    await expect(page.getByTestId('post-body')).toHaveText(`${RUN} 1`);
  } finally {
    await context.close();
  }
});

test.describe('the code of the heart and the menu does not come', () => {
  test.use({ serviceWorkers: 'block' });

  test('the posts stand there all the same, and nothing moves once it does', async ({ page, allowProblems }) => {
    allowProblems.value = true; // the aborted file
    const area = await areaOf(12, 'en');
    const author = await member();
    const liked = await seed(author, { kind: 'work', id: area.work }, 1, { likeCount: 40 });
    const quiet = await seed(author, { kind: 'place', id: area.upazila }, 2);
    await follow(page, [{ kind: 'place', id: area.upazila }]);
    let blocking = true;
    const blocked: string[] = [];
    await page.route('**/_next/static/**/*.js', async (route) => {
      if (!blocking) return route.continue();
      const response = await route.fetch();
      const body = await response.text();
      if (!/["']post-like-problem["']/.test(body)) return route.fulfill({ response, body });
      blocked.push(new URL(route.request().url()).pathname);
      return route.abort('internetdisconnected');
    });
    const view = await open(page, area.upazila, 'en');
    await expect.poll(() => blocked.length, { timeout: 30_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(2_500); // It is tried once more after a moment, each time twice (Turbopack's own way).
    expect(new Set(blocked).size).toBe(1);
    expect(blocked.length, 'not once for each post').toBeLessThanOrEqual(4);
    await expect(view.getByTestId('post-card')).toHaveCount(2);
    await expect(view.getByTestId('post-like')).toHaveCount(0);
    await expect(card(view, liked)).toContainText(WORDS.en.likes);
    await expect(card(view, quiet).getByTestId('post-comments')).toHaveAttribute('href', `/p/${quiet}`);
    for (const id of [liked, quiet]) await expect(card(view, id).getByTestId('now-mark')).toBeVisible();
    const places = () =>
      view.locator('li[data-key], [data-testid="post-likes"], [data-testid="post-comments"]').evaluateAll((all) =>
        all.map((el) => {
          const { x, y, height } = el.getBoundingClientRect();
          return [x, y, height].map(Math.round).join(' ');
        }),
      );
    const before = await places();
    blocking = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(view.getByTestId('post-like')).toHaveCount(2, { timeout: 30_000 });
    await expect(view.getByTestId('post-menu-button')).toHaveCount(2);
    expect(await places()).toEqual(before);
  });
});

// One phone, two members: the second never sees what the first one liked and wrote, not even until the answer is there.
test('after “Sign out” the feed remembers nothing of whoever read it', async ({ page }) => {
  const area = await areaOf(12, 'en');
  const [first, second] = [await member(), await member('e2e সবুজ')];
  const own = await seed(first, { kind: 'place', id: area.upazila }, 1);
  const liked = await seed(second, { kind: 'place', id: area.upazila }, 2);
  await signIn(page, first);
  const view = await open(page, area.upazila, 'en');
  await card(view, liked).getByTestId('post-like').click();
  await expect(card(view, liked).getByTestId('post-like')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForLoadState('networkidle');
  await page.getByTestId('feed-pane').getByTestId('my-page-link').click();
  await page.getByTestId('signout').click({ timeout: 45_000 });
  await expect(page.getByTestId('account-signed-out')).toBeVisible({ timeout: 30_000 });
  await signIn(page, second);
  // The answer for the second is a long time coming.
  let asked = 0;
  await page.route((url) => url.pathname === '/api/now', () => void (asked += 1));
  await page.getByTestId('back-to-map').click();
  await page.waitForURL((url) => url.searchParams.get('place') === area.upazila, { timeout: 45_000 });
  await page.getByTestId('rail-stories').click({ timeout: 30_000 });
  await expect(view).toBeVisible({ timeout: 45_000 });
  await expect(async () => expect(asked + (await card(view, own).count())).toBeGreaterThan(0)).toPass({ timeout: 30_000 });
  await expect(card(view, liked).locator('[aria-pressed="true"]')).toHaveCount(0);
  // The server's own first list, if it stands there: made for the second.
  if ((await card(view, own).count()) === 0) return;
  await card(view, own).getByTestId('post-menu-button').click();
  await expect(card(view, own).getByTestId('post-share')).toBeVisible();
  await expect(card(view, own).getByTestId('post-delete')).toHaveCount(0);
});

test('who joins with the feed open keeps their place, and their own posts can be deleted', async ({ page }) => {
  const area = await areaOf(9, 'en');
  const author = await member();
  const ids: string[] = [];
  for (let i = 1; i <= 6; i++) ids.push(await seed(author, { kind: 'place', id: area.upazila }, i));
  const view = await open(page, area.upazila, 'en');
  await expect(page.getByTestId('feed-join')).toBeVisible();
  // By its row, which stays: the card in it is another one once the live cards' code is there, and a card that is just going scrolls nothing.
  const row = item(view, ids[4]!);
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(row).toBeInViewport();
  const was = (await onScreen(view)).length;
  const top = () => row.evaluate((el) => Math.round(el.getBoundingClientRect().top));
  const before = await top();
  await signIn(page, author);
  await drawAgain(page);
  await expect(page.getByTestId('feed-join')).toHaveCount(0, { timeout: 30_000 });
  await card(view, ids[4]!).getByTestId('post-menu-button').click();
  await expect(card(view, ids[4]!).getByTestId('post-delete')).toBeVisible();
  // The Join line above has gone and taken its room with it; the list itself was not thrown to its top.
  expect(was).toBeGreaterThan(0);
  expect(Math.abs((await top()) - before)).toBeLessThan(120);
});
