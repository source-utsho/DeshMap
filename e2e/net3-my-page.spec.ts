import type { Locator, Page } from '@playwright/test';
import sharp from 'sharp';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { cleanUp, e2eDb, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { contrib as contribBn } from '../src/lib/i18n/messages/bn/contrib';
import { posts as wordsBn } from '../src/lib/i18n/messages/bn/posts';
import { contrib as contribEn } from '../src/lib/i18n/messages/en/contrib';
import { posts as wordsEn } from '../src/lib/i18n/messages/en/posts';
import { newIdentityId } from '../src/lib/identity/token';
import { cleanPosts, refuseLive, seedComment, seedNotice, seedPost, type SeedPost } from '../src/lib/posts/testing';
import type { PageRef } from '../src/lib/posts/types';
import { expect, OWN_PAGE, PRODUCTION, setOffline, test } from './fixtures';

// Network step 3, card 15: "My page" lists what the member posted and commented, in every state, and
// what they were told of it; and every screen has a way to it, with a mark while something is new
// (docs/specs/network-3-posts, C27, C30, C36). Every state and every kind of notice in words:
// src/components/posts/OwnParts.test.ts. What is read, and for whom: src/lib/posts/read.int.test.ts,
// src/lib/posts/notices.int.test.ts. Run with E2E_NET3=1 (playwright.config.ts).

test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');
test.use({ serviceWorkers: 'block' }); // a request that goes through it is not seen by page.route

const WORDS = { bn: wordsBn, en: wordsEn as Record<keyof typeof wordsBn, string> } as const;
const RENAME = { bn: contribBn['me.rename'], en: contribEn['me.rename'] as string };
const NAME_FIELD = { bn: contribBn['me.nameLabel'], en: contribEn['me.nameLabel'] as string };
const RUN = `e2e mine ${testIp()} ${Date.now()}`;
const NAME = 'e2e শাপলা নিজের';
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);

/** A work of Kapasia with a page of its own for each test and language, which run side by side. */
async function workPage(nth: number, lang: Lang): Promise<PageRef & { bn: string; en: string }> {
  const [work] = await e2eDb()<{ id: string; bn: string; en: string }[]>`
    select anchor_record_id as id, headline_bn as bn, headline_en as en from pub.work
     where upazila_id = 'U-166' and anchor_record_id like 'C-%' and headline_bn is not null and headline_en is not null
     order by work_id desc offset ${120 + nth * 2 + LANGS.indexOf(lang)} limit 1`;
  expect(work, 'a work of its own').toBeTruthy();
  return { kind: 'work', ...work! };
}

const members: E2eAccount[] = [];
const devices: string[] = [];
async function member(name = NAME): Promise<E2eAccount> {
  const account = await e2eAccount({ displayName: name });
  members.push(account);
  return account;
}
const seed = async (by: E2eAccount, page: PageRef | undefined, post: Partial<SeedPost> = {}) => (await seedPost({ body: `${RUN} কথা`, createdAt: ago(5), ...post, accountId: by.accountId, page })).postId;
const unseen = async (of: E2eAccount) => (await e2eDb()`select 1 from app.member_notice where account_id = ${of.accountId} and seen_at is null`).count;

test.beforeAll(() => refuseLive(e2eDb()));
test.afterEach(async () => {
  const accounts = members.splice(0);
  const ids = accounts.map((a) => a.accountId);
  await cleanUp({ identities: devices.splice(0) });
  await cleanPosts({ accounts: ids });
  await cleanSignup({ accounts: ids, details: accounts });
});

/** The language, and who reads. */
async function reads(page: Page, lang: Lang, as?: E2eAccount): Promise<void> {
  const url = new URL(test.info().project.use.baseURL!).origin;
  await page.context().addCookies([{ name: LANG_COOKIE, value: lang, url }, ...(as ? [{ ...as.cookie, url }] : [])]);
}
const mine = (page: Page) => page.getByTestId('my-posts');
const items = (page: Page) => mine(page).getByTestId('own-item');
const item = (page: Page, id: string) => mine(page).locator(`[data-item="${id}"]`);
const link = (page: Page) => page.getByTestId('my-page-link').filter({ visible: true });
/** What it calls itself to a screen reader: the mark in words too. */
const called = (lang: Lang, news: boolean) => (news ? new RegExp(`^${WORDS[lang].me}.+${WORDS[lang]['me.news']}$`) : WORDS[lang].me);

/** Of the whole country the map's sheet is low at first; what is in it comes up with a pull at its handle. */
async function raise(page: Page): Promise<void> {
  await page.getByTestId('sheet-handle').focus();
  await page.keyboard.press('ArrowUp');
}

async function marked(page: Page, lang: Lang, news: boolean, where: string): Promise<void> {
  await expect(link(page), where).toHaveCount(1);
  await expect(link(page), where).toHaveAccessibleName(called(lang, news));
  await expect(link(page).getByTestId('my-page-mark'), where).toHaveCount(news ? 1 : 0);
}

for (const lang of LANGS) {
  const w = WORDS[lang];

  test(`what a member has posted and commented, in every state, and what they were told of it (${lang})`, async ({ page }) => {
    const at = await workPage(0, lang);
    const [me, other] = [await member(), await member('e2e সবুজ')];
    const photos = [{ placeId: 'U-166', rough: true, picture: await sharp(await makeJpeg(800, 600)).webp().toBuffer() }];
    const secret = `${RUN} গোপন কথা`;
    const theirs = await seed(other, at, { body: `${RUN} অন্যের` });
    const id = {
      open: await seed(me, at, { createdAt: ago(20), photos }),
      waiting: await seed(me, at, { createdAt: ago(19), state: 'waiting' }),
      hidden: await seed(me, at, { createdAt: ago(18), state: 'hidden', photos }),
      removed: await seed(me, at, { createdAt: ago(17), state: 'removed', removedRule: 'private', body: secret, photos }),
      gone: await seed(me, undefined, { createdAt: ago(16), titleBn: 'e2e পুরান সেতু', titleEn: 'e2e old bridge' }),
      said: await seedComment({ postId: theirs, accountId: me.accountId, body: `${RUN} মন্তব্য`, createdAt: ago(15) }),
      saidHidden: await seedComment({ postId: theirs, accountId: me.accountId, body: `${RUN} ঢাকা মন্তব্য`, state: 'hidden', createdAt: ago(14) }),
      saidRemoved: await seedComment({ postId: theirs, accountId: me.accountId, body: secret, state: 'removed', removedRule: 'hate', createdAt: ago(13) }),
    };
    const seenAt = ago(1);
    await seedNotice({ accountId: me.accountId, kind: 'hidden', postId: id.removed, createdAt: ago(12), seenAt });
    await seedNotice({ accountId: me.accountId, kind: 'removed', postId: id.removed, rule: 'private', note: 'e2e একটি <b>ফোন</b> নম্বর ছিল।', createdAt: ago(11), seenAt });
    await seedNotice({ accountId: me.accountId, kind: 'hidden', postId: id.hidden, createdAt: ago(10), seenAt });

    await reads(page, lang, me);
    await page.goto('/me');
    await expect(items(page)).toHaveCount(8);
    expect(await items(page).evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.item))).toEqual([id.saidRemoved, id.saidHidden, id.said, id.gone, id.removed, id.hidden, id.waiting, id.open]);

    // Each says who can see it; a removed one by which rule.
    const says = (which: string) => item(page, which).getByTestId('own-state');
    await expect(says(id.open)).toHaveText(w['mine.public']);
    await expect(says(id.waiting)).toHaveText(`${w.waiting} ${w.onlyYou}`);
    await expect(says(id.hidden)).toHaveText(`${w.hidden} ${w.onlyYou}`);
    await expect(says(id.removed)).toContainText(w.removed);
    await expect(says(id.removed)).toContainText(w['rule.private']);
    await expect(says(id.said)).toHaveText(w['mine.public']);
    await expect(says(id.saidHidden)).toHaveText(`${w['comment.hidden']} ${w.onlyYou}`);
    await expect(says(id.saidRemoved)).toContainText(w['comment.removed']);
    await expect(says(id.saidRemoved)).toContainText(w['rule.hate']);

    // A hidden post is still whole for its author, with its photo.
    const photo = item(page, id.hidden).getByRole('img');
    await photo.scrollIntoViewIfNeeded();
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth), 'the photo of a hidden post').toBe(800);
    // What can be done with a post elsewhere can be done here: a part of its photo can be blurred, though nobody else sees it.
    await item(page, id.hidden).getByTestId('post-menu-button').click();
    await item(page, id.hidden).getByTestId('post-blur').click();
    const editor = page.getByTestId('blur-sheet');
    await expect(editor.getByTestId('blur-yes')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(editor).toHaveCount(0);

    // Of a removed one there is its page, and what they were told, oldest last; not its words, not its photo.
    const removed = item(page, id.removed);
    await expect(removed).toContainText(at[lang]);
    await expect(removed.getByRole('img')).toHaveCount(0);
    await expect(removed.getByTestId('own-notice')).toHaveCount(2);
    await expect(removed.getByTestId('own-notice').first()).toContainText('e2e একটি <b>ফোন</b> নম্বর ছিল।');
    expect(await page.content()).not.toContain('গোপন কথা');
    await expect(item(page, id.gone)).toContainText(w.gone);
    await expect(item(page, id.gone)).toContainText(lang === 'bn' ? 'e2e পুরান সেতু' : 'e2e old bridge');

    // Nothing here is new, nothing here is wider than the phone, and the page has no link to itself.
    await expect(mine(page).getByTestId('my-news')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    await expect(link(page)).toHaveCount(0);

    // A comment leads to the post it stands under.
    await expect(item(page, id.said)).toContainText(at[lang]);
    await item(page, id.said).getByTestId('own-comment-post').click();
    await expect(page).toHaveURL(new RegExp(`/p/${theirs}$`));

    // Nobody else reads any of it, whatever they ask.
    await reads(page, lang, other);
    const answer = await page.request.get('/api/posts/mine', { headers: OWN_PAGE });
    expect((await answer.json()).posts.map((o: { id: string }) => o.id)).toEqual([theirs]);
    expect(answer.headers()['cache-control']).toBe('private, no-store');
    expect((await page.request.get(`/api/posts/mine?account=${me.accountId}`, { headers: OWN_PAGE })).status()).toBe(400);
  });

  test(`something new carries a mark on every screen, until My page has shown it (${lang})`, async ({ page, context }) => {
    const at = await workPage(1, lang);
    const me = await member();
    // Told of an old post, under more than a first part of newer ones; and of one that is no longer there.
    const old = await seed(me, at, { state: 'hidden', body: `${RUN} পুরোনো`, createdAt: ago(60 * 24 * 30) });
    const others: string[] = [];
    for (let i = 0; i < 21; i++) others.push(await seed(me, undefined, { createdAt: ago(100 + i) }));
    await seedNotice({ accountId: me.accountId, kind: 'hidden', postId: old, createdAt: ago(3) });
    await seedNotice({ accountId: me.accountId, kind: 'removed', postId: newIdentityId(), rule: 'photo', createdAt: ago(2) });
    const writes: string[] = [];
    page.on('request', (request) => request.method() === 'POST' && request.url().endsWith('/api/posts/notices') && writes.push(request.postData() ?? ''));

    await reads(page, lang, me);
    for (const address of ['/', '/?place=U-166', `/?work=${at.id}`, `/w/${at.id}`, '/place/U-166', '/about', '/?pane=stories']) {
      await page.goto(address);
      if (address.includes('pane')) await expect(page.getByTestId('feed-pane')).toBeVisible();
      if (address === '/') await raise(page);
      await marked(page, lang, true, address);
    }
    const tab = await context.newPage();
    await tab.goto(`/w/${at.id}`);
    await marked(tab, lang, true, 'another tab');

    // Whatever only fetches the page shows nobody anything: a link checker, a prefetch.
    const askers: Record<string, string>[] = [{}, { rsc: '1' }, { rsc: '1', 'next-router-prefetch': '1' }, { purpose: 'prefetch', 'sec-purpose': 'prefetch' }];
    for (const headers of askers) {
      expect((await page.request.get('/me', { headers })).ok(), JSON.stringify(headers)).toBe(true);
    }
    expect(await unseen(me)).toBe(2);
    expect(writes).toEqual([]);

    // Opened: what is new stands first, whole, however old the post is.
    await link(page).click();
    const news = mine(page).getByTestId('my-news');
    await expect(news.getByTestId('own-item')).toHaveCount(1);
    await expect(news.locator(`[data-item="${old}"]`)).toContainText(`${RUN} পুরোনো`);
    await expect(news.getByTestId('own-notice')).toHaveCount(2);
    await expect(news).toContainText(w['told.removed']);
    await expect(news).toContainText(w['rule.photo']);
    await expect(news).toContainText(w['delete.gone']);
    await expect(news).toBeInViewport();
    await expect.poll(() => unseen(me)).toBe(0);
    expect(writes).toHaveLength(1);
    // Told already, and still there to read; also when the page is drawn again, as a new name does it, and once each.
    await expect(news.getByTestId('own-notice')).toHaveCount(2);
    const account = page.locator('#account');
    await account.getByRole('button', { name: RENAME[lang] }).click();
    await account.locator('form input').fill('e2e নতুন নাম');
    await account.locator('form input').press('Enter');
    await expect(item(page, others[0]!)).toContainText('e2e নতুন নাম');
    await expect(news.getByTestId('own-notice')).toHaveCount(2);
    await expect(mine(page).getByTestId('own-notice')).toHaveCount(2);

    // One of the others is deleted: the line stands where it was, not among what is new.
    await item(page, others[0]!).getByTestId('post-menu-button').click();
    await item(page, others[0]!).getByTestId('post-delete').click();
    await item(page, others[0]!).getByTestId('post-delete-yes').click();
    await expect(item(page, others[1]!)).toBeFocused();
    await expect(mine(page).getByTestId('post-gone-line')).toHaveText(w['delete.done']);
    await expect(news.getByTestId('post-gone-line')).toHaveCount(0);

    // The mark is gone: on the screen Back shows, in another tab once it is read again, everywhere.
    await page.goBack();
    await expect(page.getByTestId('feed-pane')).toBeVisible();
    await marked(page, lang, false, 'the feed, by Back');
    await tab.reload();
    await marked(tab, lang, false, 'another tab, after a reload');
    await tab.close();

    // Opened again there is nothing new, and nothing is written. The post is in its place; what has none is under the list.
    await page.goto('/me');
    await expect(items(page)).toHaveCount(20);
    await expect(mine(page).getByTestId('my-news')).toHaveCount(0);
    await expect(mine(page).getByTestId('my-told').getByTestId('own-notice')).toHaveCount(1);
    await mine(page).getByTestId('posts-older-button').click();
    await expect(item(page, old).getByTestId('own-notice')).toHaveCount(1);
    expect(writes).toHaveLength(1);
  });

  test(`the page that Back shows loses its mark once the server knows, soon or late; without a connection it is there all the same (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the lost connection
    const at = await workPage(8, lang);
    const me = await member();
    const post = await seed(me, undefined);
    const document = () => page.evaluate(() => performance.timeOrigin);
    /** Something new, seen on My page by way of the link; `answered` once the server knows. */
    const read = async () => {
      await seedNotice({ accountId: me.accountId, kind: 'put_back', postId: post });
      await page.goto(`/w/${at.id}`);
      await marked(page, lang, true, 'something new');
      const answered = page.waitForResponse('**/api/posts/notices');
      await link(page).click();
      await expect(mine(page).getByTestId('my-news')).toBeVisible();
      return { answered, was: await document() };
    };
    const back = async (was: number) => {
      await page.goBack();
      await expect(page.getByTestId('posts-section')).toBeVisible();
      expect(await document(), 'not loaded anew').toBe(was);
    };
    await reads(page, lang, me);

    // The server knew while My page stood there.
    let { answered, was } = await read();
    await answered;
    await back(was);
    await marked(page, lang, false, 'after Back');

    // It answers after the reader has gone back.
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/api/posts/notices', async (route) => {
      await held;
      await route.continue();
    });
    ({ answered, was } = await read());
    await back(was);
    await marked(page, lang, true, 'the server does not know yet');
    answer();
    await answered;
    await marked(page, lang, false, 'now it does');
    await page.unroute('**/api/posts/notices');

    // The connection goes before Back: the page is there, as it was.
    ({ answered, was } = await read());
    await answered;
    await setOffline(page, true);
    await back(was);
    await page.waitForTimeout(1_000);
    expect(await document(), 'nor a moment later').toBe(was);
    await expect(page.getByTestId('posts-section')).toBeVisible();
    await setOffline(page, false);
  });

  test(`what nobody saw, or could not be marked as seen, stays new (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the browser logs the lost request
    const me = await member();
    await seedNotice({ accountId: me.accountId, kind: 'put_back', postId: await seed(me, undefined) });
    await reads(page, lang, me);
    await page.route('**/api/posts/notices', (route) => route.abort());
    await page.goto('/me');
    await expect(mine(page).getByTestId('my-news')).toContainText(w['told.put_back']);
    await page.unroute('**/api/posts/notices');
    await page.goto('/about');
    await marked(page, lang, true, 'after the write was lost');

    // Opened in a tab behind this one, nobody has seen it yet: only when they come to that tab.
    const behind = await page.context().newPage();
    const writes: string[] = [];
    behind.on('request', (request) => request.url().endsWith('/api/posts/notices') && writes.push(request.method()));
    await behind.addInitScript(() => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }));
    await behind.goto('/me');
    await expect(mine(behind).getByTestId('my-news')).toBeVisible();
    await mine(behind).getByTestId('post-menu-button').click(); // the page's code runs
    await expect(mine(behind).getByTestId('post-delete')).toBeVisible();
    expect(writes).toEqual([]);
    expect(await unseen(me)).toBe(1);
    await behind.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(() => unseen(me)).toBe(0);
    expect(writes, 'once').toEqual(['POST']);
  });

  test(`the code of the list does not come: it stands there as the server drew it, and the account works (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the aborted file
    const me = await member();
    const id = await seed(me, await workPage(7, lang), { state: 'hidden' });
    await seedNotice({ accountId: me.accountId, kind: 'hidden', postId: id });
    let blocking = true;
    let blocked = 0;
    await page.route('**/_next/static/**/*.js', async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (!blocking || !/["']own-notice["']/.test(body)) return route.fulfill({ response, body });
      blocked += 1;
      return route.abort('internetdisconnected');
    });
    /** Read, with the account beside it, by a page whose own code runs. */
    const stands = async () => {
      // The page waits for the code a moment before it does without it.
      await expect(async () => {
        await page.getByRole('button', { name: RENAME[lang] }).click({ timeout: 1_000 });
        await expect(page.getByRole('textbox', { name: NAME_FIELD[lang] })).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 20_000 });
      expect(blocked, 'asked for, and asked for again').toBeGreaterThan(1);
      await expect(page.getByTestId('error-page')).toHaveCount(0);
      await expect(item(page, id).getByTestId('own-notice')).toContainText(w['told.hidden']);
      await expect(mine(page).getByTestId('my-posts-asleep')).toBeVisible();
      await expect(mine(page).getByTestId('my-posts-asleep')).toHaveText(w['mine.asleep']);
      if (process.env.E2E_SHOTS_DIR) {
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/asleep-${lang}.png` });
      }
      expect(await unseen(me), 'whether it was seen, nobody has said').toBe(1);
    };
    await reads(page, lang, me);
    await page.goto('/me');
    await stands();

    // From another page the server has drawn no list that could stay.
    await page.goto('/about');
    blocked = 0;
    await link(page).click();
    await page.waitForURL('**/me');
    await stands();

    // Nobody looks: it is not asked for. (Once is enough: it takes as long as the next try would.)
    if (lang === 'bn') {
      const looks = (hidden: boolean) => page.evaluate((hidden) => Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden }), hidden);
      await looks(true);
      await page.waitForTimeout(500);
      blocked = 0;
      await page.waitForTimeout(13_000);
      expect(blocked).toBe(0);
      await looks(false);
    }

    blocking = false;
    await expect.poll(() => unseen(me), { timeout: 45_000 }).toBe(0);
    await expect(mine(page).getByTestId('my-posts-asleep')).toBeHidden();
    await item(page, id).getByTestId('post-menu-button').click();
    await expect(item(page, id).getByTestId('post-delete')).toBeVisible();
    await expect(items(page)).toHaveCount(1);
    await expect(page.getByRole('textbox', { name: NAME_FIELD[lang] }), 'the rest of the page is as it was').toBeVisible();
  });

  test(`a visitor has no link to it, and My page is as it was for them (${lang})`, async ({ page }) => {
    await reads(page, lang);
    for (const address of ['/', '/?place=U-166', '/about', '/?pane=stories', '/me']) {
      await page.goto(address);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeAttached();
      await expect(page.getByTestId('my-page-link'), address).toHaveCount(0);
    }
    await expect(mine(page)).toHaveCount(0);
    expect((await page.request.get('/api/posts/mine', { headers: OWN_PAGE })).status()).toBe(401);
  });

  test(`a member who has posted nothing yet reads one line and has a way to post (${lang})`, async ({ page }) => {
    await reads(page, lang, await member());
    await page.goto('/me');
    await expect(mine(page).getByTestId('my-posts-none')).toHaveText(w['mine.none']);
    await expect(items(page)).toHaveCount(0);
    await mine(page).getByRole('link', { name: w['mine.start'] }).click();
    await expect(page.getByTestId('feed-pane')).toBeVisible();
  });

  test(`21 posts: the older one by a tap; what is deleted here is gone in every list (${lang})`, async ({ page }) => {
    const at = await workPage(2, lang);
    const me = await member();
    const ids: string[] = [];
    for (let i = 0; i < 20; i++) ids.push(await seed(me, at, { body: `${RUN} নং-${i}`, createdAt: ago(i + 2) }));
    ids.push(await seedComment({ postId: ids[19]!, accountId: me.accountId, body: `${RUN} মন্তব্য`, createdAt: ago(50) }));
    await reads(page, lang, me);
    await page.goto(`/w/${at.id}`);
    await expect(page.locator(`[data-post="${ids[1]}"]`)).toBeVisible();
    await link(page).click();
    await expect(items(page)).toHaveCount(20);

    await mine(page).getByTestId('posts-older-button').click();
    await expect(items(page)).toHaveCount(21);
    await expect(item(page, ids[20]!)).toBeFocused();
    await expect(mine(page).getByTestId('posts-older-button')).toHaveCount(0);

    // To the post it stands under, and Back: the long list is there again, where it was left.
    await item(page, ids[20]!).getByTestId('own-comment-post').click();
    await expect(page).toHaveURL(new RegExp(`/p/${ids[19]}$`));
    await page.goBack();
    await expect(items(page)).toHaveCount(21);
    await expect(item(page, ids[20]!)).toBeInViewport();

    // A comment, from the place where its state is said: at the post a hidden one is not to be seen.
    const count = item(page, ids[19]!).getByTestId('post-comments');
    await expect(count).not.toHaveText(w['comments.open']);
    await page.evaluate(async (id) => (await caches.open('dm-pages-v1')).put('/w/e2e-with-it', new Response(`<li data-comment="${id}">`)), ids[20]!);
    await item(page, ids[20]!).getByTestId('comment-delete').click();
    await item(page, ids[20]!).getByTestId('comment-delete-yes').click();
    await expect(mine(page).getByTestId('post-gone-line')).toHaveText(w['comment.delete.done']);
    await expect(item(page, ids[20]!)).toHaveCount(0);
    await expect(item(page, ids[19]!)).toBeFocused();
    expect((await e2eDb()`select 1 from app.post_comment where comment_id = ${ids[20]!}`).count).toBe(0);
    // Its post, which is on this screen too, counts it no more, and the phone keeps no page with it for reading offline.
    await expect(count).toHaveText(w['comments.open']);
    await expect.poll(() => page.evaluate(async () => !!(await (await caches.open('dm-pages-v1')).match('/w/e2e-with-it')))).toBe(false);

    // A post.
    await item(page, ids[1]!).getByTestId('post-menu-button').click();
    await item(page, ids[1]!).getByTestId('post-delete').click();
    await item(page, ids[1]!).getByTestId('post-delete-yes').click();
    await expect(mine(page).getByTestId('post-gone-line')).toHaveText(w['delete.done']);
    await expect(items(page)).toHaveCount(19);
    await expect(item(page, ids[2]!)).toBeFocused();

    // Back shows the page of the work as it was drawn before: without the post all the same.
    await page.goBack();
    await expect(page.locator(`[data-post="${ids[2]}"]`)).toBeVisible();
    await expect(page.locator(`[data-post="${ids[1]}"]`)).toHaveCount(0);
    await page.goForward();
    await expect(item(page, ids[2]!)).toBeVisible();
    await expect(item(page, ids[1]!)).toHaveCount(0);
    await expect(item(page, ids[20]!)).toHaveCount(0);
  });

  test(`a post takes its author’s own comments with it; what was removed can be deleted too (${lang})`, async ({ page }) => {
    const at = await workPage(9, lang);
    const [me, other] = [await member(), await member('e2e সবুজ')];
    const mineOpen = await seed(me, at, { createdAt: ago(50) });
    const theirs = await seed(other, at, { createdAt: ago(60) });
    const under = await seedComment({ postId: mineOpen, accountId: me.accountId, body: `${RUN} নিজের পোস্টে`, createdAt: ago(40) });
    const removed = await seed(me, at, { state: 'removed', removedRule: 'hate', createdAt: ago(30) });
    const saidRemoved = await seedComment({ postId: theirs, accountId: me.accountId, state: 'removed', removedRule: 'hate', createdAt: ago(20) });
    const last = await seed(me, undefined, { createdAt: ago(70) });
    const underLast = await seedComment({ postId: last, accountId: me.accountId, body: `${RUN} শেষেরটিতে`, createdAt: ago(65) });
    await reads(page, lang, me);
    await page.goto('/me');
    await expect(items(page)).toHaveCount(6);

    const dropOpen = async (id: string) => {
      await item(page, id).getByTestId('post-menu-button').click();
      await item(page, id).getByTestId('post-delete').click();
      await item(page, id).getByTestId('post-delete-yes').click();
      await expect(mine(page).getByTestId('post-gone-line')).toHaveText(w['delete.done']);
      await expect(item(page, id)).toHaveCount(0);
    };
    await dropOpen(mineOpen);
    await expect(items(page)).toHaveCount(4);
    await expect(item(page, under)).toHaveCount(0);
    await expect(item(page, underLast)).toBeFocused();

    // Kept after all, then deleted; the question is the same as for any other.
    const drop = async (id: string, what: 'post' | 'comment') => {
      await item(page, id).getByTestId(`${what}-delete`).click();
      await expect(item(page, id).getByTestId(`${what}-delete-question`)).toContainText(what === 'post' ? w['delete.title'] : w['comment.delete.title']);
      await expect(item(page, id).getByTestId(`${what}-delete-keep`)).toBeFocused();
      await item(page, id).getByTestId(`${what}-delete-keep`).click();
      await expect(item(page, id).getByTestId(`${what}-delete`)).toBeFocused();
      await item(page, id).getByTestId(`${what}-delete`).click();
      await item(page, id).getByTestId(`${what}-delete-yes`).click();
      await expect(item(page, id)).toHaveCount(0);
    };
    await drop(removed, 'post');
    await drop(saidRemoved, 'comment');
    // The last two go together, so nothing is left that the focus could go to.
    await dropOpen(last);
    await expect(items(page)).toHaveCount(0);
    await expect(mine(page).getByRole('heading', { level: 2 })).toBeFocused();
    expect((await e2eDb()`select 1 from app.post where account_id = ${me.accountId} union all select 1 from app.post_comment where account_id = ${me.accountId}`).count).toBe(0);
    await page.reload();
    await expect(page.getByTestId('my-posts-none')).toBeVisible();
  });

  test(`one’s own posts cannot be read just now: a line says so, and the account is there (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the development server tells the browser what its log says
    const me = await member();
    const post = await seed(me, undefined);
    await seedNotice({ accountId: me.accountId, kind: 'hidden', postId: post });
    await e2eDb()`update app.member_notice set created_at = 'infinity' where account_id = ${me.accountId}`; // no such day: reading it throws
    await reads(page, lang, me);
    await page.goto('/me');
    await expect(mine(page).getByTestId('my-posts-failed')).toHaveText(w['mine.failed']);
    await expect(page.getByRole('button', { name: RENAME[lang] })).toBeVisible();
  });

  test(`what was sent before posts stays below, only when there is any (${lang})`, async ({ page }) => {
    const at = await workPage(3, lang);
    const me = await member();
    await reads(page, lang, me);
    await page.goto('/me');
    await expect(mine(page)).toBeVisible();
    await expect(page.getByTestId('my-contributions')).toHaveCount(0);

    // A report from before posts, and a pin, which is sent as ever: the two are not one thing.
    const device = newIdentityId();
    devices.push(device);
    await e2eDb()`insert into app.identity (identity_id) values (${device})`;
    await e2eDb()`insert into app.contribution (record_id, identity_id, account_id, kind, body, category) values (${at.id}, ${device}, ${me.accountId}, 'report', ${`${RUN} আগের খবর`}, 'other')`;
    await e2eDb()`insert into app.contribution (record_id, identity_id, account_id, kind, lng, lat, zoom) values (${at.id}, ${device}, ${me.accountId}, 'pin', 90.5, 24.1, 15)`;
    await page.reload();
    const lists = page.getByTestId('my-contributions');
    await expect(lists).toHaveCount(2);
    await expect(lists.getByRole('heading', { level: 2 })).toHaveText([w['mine.map'], w['mine.before']]);
    await expect(lists.nth(1)).toContainText(`${RUN} আগের খবর`);
    // Under what they have posted.
    const [above, below] = [(await mine(page).boundingBox())!, (await lists.first().boundingBox())!];
    expect(below.y).toBeGreaterThan(above.y + above.height);
  });

  test(`the bar of a page holds all four at 360 px, none cut (${lang})`, async ({ page }) => {
    await reads(page, lang, await member());
    const ahead: string[] = [];
    page.on('request', (request) => new URL(request.url()).pathname === '/me' && ahead.push(request.url()));
    await page.addInitScript(() =>
      localStorage.setItem('dm-follow-v1', JSON.stringify({ v: 1, items: [{ kind: 'place', id: 'U-166', since: new Date().toISOString() }], seen: {}, sync: false, pending: [], lastVisit: null })),
    );
    await page.goto('/about');
    const bar = page.locator('header').first();
    await expect(bar.getByTestId('following-link')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const boxes = await bar.locator('a').evaluateAll((all) => all.map((el) => ({ id: el.getAttribute('data-testid'), ...(({ x, right, width, height }) => ({ x, right, width, height }))(el.getBoundingClientRect()) })));
    expect(boxes.map((b) => b.id)).toEqual(['back-to-map', 'following-link', 'my-page-link', 'lang-switch']);
    for (const [i, box] of boxes.entries()) {
      expect(box.x, `${box.id} inside the phone, clear of the one before`).toBeGreaterThanOrEqual(i === 0 ? 0 : boxes[i - 1]!.right);
      expect(box.right).toBeLessThanOrEqual(360);
      expect(box.height, `${box.id} on one line`).toBeLessThanOrEqual(48);
    }
    for (const b of boxes.slice(0, 3)) expect(Math.min(b.width, b.height), `${b.id}, for a finger`).toBeGreaterThanOrEqual(44);
    // The words of the way back stand whole or not at all, and a screen reader has them either way.
    await expect(page.getByTestId('back-to-map')).toHaveAccessibleName(lang === 'bn' ? 'মানচিত্রে ফিরুন' : 'Back to the map');
    expect((await bar.boundingBox())!.height).toBeLessThanOrEqual(58);
    // Every page has this link and few follow it: it is not fetched ahead (which only a build does).
    if (PRODUCTION) await page.waitForLoadState('networkidle');
    expect(ahead).toEqual([]);
  });

  test(`with larger letters nothing lies over anything, and no word or sign is cut (${lang})`, async ({ page }) => {
    await reads(page, lang, await member());
    await page.addInitScript(() =>
      localStorage.setItem('dm-follow-v1', JSON.stringify({ v: 1, items: [{ kind: 'place', id: 'U-166', since: new Date().toISOString() }], seen: {}, sync: false, pending: [], lastVisit: null })),
    );
    /** What is wrong in one row: a control over the next one or past the edge, too narrow for a finger, or with half a word or sign in sight. */
    const wrong = (row: Locator) =>
      row.evaluate((el) => {
        const found: string[] = [];
        const controls = [...el.querySelectorAll<HTMLElement>('a, button')].filter((c) => c.getClientRects().length > 0);
        let right = 0;
        for (const control of controls) {
          const box = control.getBoundingClientRect();
          const name = control.dataset.testid ?? control.id;
          // The words themselves: a tab's may stand outside its own box.
          const words = document.createRange();
          words.selectNodeContents(control);
          const inks = [...control.querySelectorAll('svg')].map((svg) => svg.getBoundingClientRect()).concat([...words.getClientRects()]);
          const shut = [control, ...control.querySelectorAll('span')].find((box) => getComputedStyle(box).overflowY === 'hidden')?.getBoundingClientRect() ?? null;
          const seen = inks.filter((ink) => ink.width > 0 && (!shut || ink.top < shut.bottom - 1));
          if (seen.some((ink) => ink.left < right - 1)) found.push(`${name} lies over the one before`);
          if (shut && seen.some((ink) => ink.right > shut.right + 1 || ink.bottom > shut.bottom + 1)) found.push(`${name} is cut`);
          if (box.width < 44) found.push(`${name} is ${Math.round(box.width)} px wide`);
          // "Post" has its sign alone under the whole of it, which hides it where there is room (Folding).
          const alone = name === 'post-button' ? control.firstElementChild!.getBoundingClientRect() : null;
          const whole = alone && control.lastElementChild!.getBoundingClientRect().top < alone.bottom - 1;
          if (whole && control.firstElementChild!.contains(document.elementFromPoint(alone.left + alone.width / 2, alone.top + alone.height / 2))) found.push(`${name} shows its sign twice`);
          right = Math.max(...seen.map((ink) => ink.right), right);
          const edged = getComputedStyle(control).borderTopWidth !== '0px'; // its own box is to be seen
          if (Math.max(right, edged ? box.right : 0) > innerWidth) found.push(`${name} is past the edge`);
        }
        return controls.length < 3 ? ['no row'] : found;
      });
    for (const [address, row] of [['/about', page.locator('header').first()], ['/?pane=stories', page.getByTestId('feed-pane').locator('div:has(> [role=tablist])')]] as const) {
      await page.goto(address);
      await expect(row).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      // Neither row has room for four signs at 320 px with letters half as large again.
      for (const [width, size] of [[360, '100%'], [360, '115%'], [360, '125%'], [360, '150%'], [320, '100%'], [320, '115%'], [320, '125%']] as const) {
        await page.setViewportSize({ width, height: 740 });
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size;
          return new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)));
        }, size);
        if (process.env.E2E_SHOTS_DIR) await row.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/row-${address === '/about' ? 'page' : 'feed'}-${width}-${size.slice(0, -1)}-${lang}.png` });
        expect.soft(await wrong(row), `${address}, letters at ${size}, ${width} px`).toEqual([]);
        // On the usual phone with the usual letters "Post" has its word.
        if (address !== '/about' && width === 360 && size === '100%') expect.soft(await row.getByTestId('post-button').evaluate((b) => b.lastElementChild!.getBoundingClientRect().top < b.getBoundingClientRect().bottom - 1), 'the word of “Post”').toBe(true);
      }
    }
  });
}

test('more than a hundred things that are new, all on one screen: all of them are seen', async ({ page }) => {
  const me = await member();
  const post = await seed(me, undefined);
  await e2eDb()`insert into app.member_notice (account_id, kind, post_id, created_at) select ${me.accountId}, 'put_back', ${post}, now() - n * interval '1 minute' from generate_series(1, 130) n`;
  await reads(page, 'bn', me);
  await page.goto('/me');
  await expect(mine(page).getByTestId('my-news').getByTestId('own-notice')).toHaveCount(130);
  await expect.poll(() => unseen(me)).toBe(0);
});
