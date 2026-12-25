import type { Browser, Locator, Page } from '@playwright/test';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb, testIp } from '../src/lib/contrib/testing/e2e';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { cleanPosts, refuseLive, seedComment, seedPost, type SeedPost } from '../src/lib/posts/testing';
import type { PageRef } from '../src/lib/posts/types';
import { expect, OWN_PAGE, setOffline, test } from './fixtures';

// Network step 3, card 14: comments and likes (docs/specs/network-3-posts, C7, C8, C31 to C33). What the
// server does with them: src/lib/posts/{comments,likes}.int.test.ts; a visitor who joins first:
// net3-join-action.spec.ts. Run with E2E_NET3=1 (playwright.config.ts).

test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');

const WORDS = {
  bn: {
    comments: (n: string) => `${n}টি মন্তব্য`, none: 'মন্তব্য', likes: (n: string) => `${n}টি লাইক`, like: 'লাইক', likeDo: 'এই পোস্টে লাইক দিন',
    n: ['০', '১', '২', '৩', '৪', '৫'], count: ['০/৩০০', '৩০১/৩০০', '৩০০/৩০০'], over: '১টি অক্ষর বেশি হয়েছে',
    who: (name: string) => `পাঠালেই সবাই দেখবেন, “${name}” নামে।`, sent: 'মন্তব্য হয়ে গেছে। এখন সবাই দেখতে পাচ্ছেন।',
    deleted: 'আপনার মন্তব্যটি মুছে ফেলা হয়েছে।', notThere: 'মন্তব্যটি আর নেই।', notYours: 'মন্তব্যটি মুছে যায়নি: এখানে এখন অন্য একজন সদস্য ঢুকে আছেন, মন্তব্যটি তাঁর নয়।',
    signedOutDelete: 'আপনি বেরিয়ে গেছেন। আবার ঢুকে তারপর মুছুন।',
    blocked: 'এই ফোন বা অ্যাকাউন্ট থেকে লাইক ও মন্তব্য করা বন্ধ আছে।', gone: 'পোস্টটি এখন আর সবার জন্য খোলা নেই।',
    day: 'এক দিনে যত মন্তব্য করা যায়, তা হয়ে গেছে। ৯ ঘণ্টা পরে আবার মন্তব্য করতে পারবেন।', limit: 'অনেকবার চেষ্টা হয়েছে। ২ মিনিট পরে আবার চেষ্টা করুন।',
    offline: 'ইন্টারনেট সংযোগ নেই। সংযোগ পেলে আবার চেষ্টা করুন।', network: 'উত্তর আসার আগেই সংযোগ ভেঙে গেছে। আবার চেষ্টা করুন।', failed: 'কিছু একটা কাজ করেনি। আবার চেষ্টা করুন।',
    likeLead: 'লাইক দিতে DeshMap-এ যোগ দিন। কে লাইক দিয়েছেন, তা কাউকে দেখানো হয় না।', commentLead: 'মন্তব্য করতে DeshMap-এ যোগ দিন। আপনার বেছে নেওয়া নাম মন্তব্যের পাশে থাকবে।',
  },
  en: {
    comments: (n: string) => (n === '1' ? '1 comment' : `${n} comments`), none: 'Comments', likes: (n: string) => (n === '1' ? '1 like' : `${n} likes`), like: 'Like', likeDo: 'Like this post',
    n: ['0', '1', '2', '3', '4', '5'], count: ['0/300', '301/300', '300/300'], over: '1 letter too many',
    who: (name: string) => `As soon as you send it, everybody sees it, under the name “${name}”.`, sent: 'Your comment is live for everyone now.',
    deleted: 'Your comment has been deleted.', notThere: 'The comment is no longer there.', notYours: 'The comment was not deleted: another member is signed in here now, and it is not theirs.',
    signedOutDelete: 'You are signed out. Sign in again, then delete it.',
    blocked: 'Likes and comments from this phone or account are blocked.', gone: 'This post is no longer open to everybody.',
    day: 'You have reached the limit of comments for one day. You can comment again in 9 hours.', limit: 'Too many tries. Try again in 2 minutes.',
    offline: 'No internet connection. Try again when you are connected.', network: 'The connection broke before an answer came. Try again.', failed: 'Something did not work. Try again.',
    likeLead: 'Join DeshMap to like a post. Who liked it is shown to nobody.', commentLead: 'Join DeshMap to comment. The name you choose will stand beside your comment.',
  },
} as const;

const RUN = `e2e talk ${testIp()} ${Date.now()}`;

/** A work of Kapasia for each test and language: they run side by side. */
async function workPage(nth: number, lang: Lang): Promise<PageRef> {
  const [work] = await e2eDb()<{ id: string }[]>`
    select anchor_record_id as id from pub.work where upazila_id = 'U-166' and anchor_record_id like 'C-%' order by work_id desc offset ${120 + nth * 2 + LANGS.indexOf(lang)} limit 1`;
  expect(work, 'a work of its own').toBeTruthy();
  return { kind: 'work', id: work!.id };
}

const members: E2eAccount[] = [];
async function member(name = 'e2e আসমা'): Promise<E2eAccount & { name: string }> {
  const account = await e2eAccount({ displayName: name });
  members.push(account);
  return { ...account, name };
}
const seed = async (by: E2eAccount, page: PageRef, post: Partial<SeedPost> = {}) =>
  (await seedPost({ body: `${RUN} কথা`, createdAt: new Date(Date.now() - 3600_000), ...post, accountId: by.accountId, page })).postId;
/** `minutes` ago. */
const say = (postId: string, by: E2eAccount, body: string, minutes: number) => seedComment({ postId, accountId: by.accountId, body, createdAt: new Date(Date.now() - minutes * 60_000) });

test.beforeAll(() => refuseLive(e2eDb()));
test.afterEach(async () => {
  const accounts = members.splice(0);
  if (accounts.length === 0) return;
  const ids = accounts.map((a) => a.accountId);
  await cleanPosts({ accounts: ids });
  await cleanSignup({ accounts: ids, details: accounts });
});

const site = () => new URL(test.info().project.use.baseURL!).origin;
/** The language, and who reads. */
async function reads(page: Page, lang: Lang, as?: E2eAccount): Promise<void> {
  await page.context().addCookies([{ name: LANG_COOKIE, value: lang, url: site() }, ...(as ? [{ ...as.cookie, url: site() }] : [])]);
}
const card = (page: Page | Locator, words = RUN) => page.getByTestId('post-card').filter({ hasText: words });
const heart = (on: Locator) => on.getByTestId('post-like');
const comments = (page: Page) => page.getByTestId('comment');
const comment = (page: Page, words: string) => comments(page).filter({ hasText: words });
const bodies = (page: Page) => page.getByTestId('comment-body').allInnerTexts();
/** The heading over the comments and the number under the post: always the same. */
async function counted(page: Page, words: string, foot = words) {
  await expect(page.getByTestId('comments-title')).toHaveText(words);
  await expect(page.getByTestId('open-post').getByTestId('post-comments')).toHaveText(foot);
}
/** What everybody gets: a second phone, with nobody signed in. */
async function everybody(browser: Browser, page: Page, path: string): Promise<string> {
  const other = await browser.newContext({ storageState: { cookies: (await page.context().cookies()).filter((c) => c.name !== 'dm_session'), origins: [] } });
  try {
    return await (await other.request.get(`${site()}${path}`)).text();
  } finally {
    await other.close();
  }
}
/** The page asks for itself again after an act: until that is through, nothing else is begun. */
const drawnAgain = (page: Page) => page.waitForResponse((r) => r.request().headers().rsc === '1' && r.request().method() === 'GET');

/** From here on the page waits at the door when it is asked for again; the answer lets it in. */
async function holdBack(page: Page, path: string): Promise<() => void> {
  let arrive = () => {};
  const held = new Promise<void>((resolve) => (arrive = resolve));
  await page.route((url) => url.pathname === path, async (route) => {
    await held;
    await route.continue();
  });
  return arrive;
}

for (const lang of LANGS) {
  const w = WORDS[lang];

  test(`a member comments: the words as typed, everybody’s at once, and one number everywhere (${lang})`, async ({ page, browser }) => {
    test.slow();
    const at = await workPage(0, lang);
    const [author, other, me] = [await member('e2e লেখক'), await member('e2e সবুজ'), await member('e2e আসমা <i>')];
    const postId = await seed(author, at);
    await say(postId, author, 'দ্বিতীয়', 20);
    await say(postId, other, 'প্রথম', 30);
    await reads(page, lang, me);
    await page.goto(`/w/${at.id}`);
    await expect(card(page).getByTestId('post-comments')).toHaveText(w.comments(w.n[2]));
    await card(page).getByTestId('post-comments').click();
    await page.waitForURL(`**/p/${postId}`);
    await counted(page, w.comments(w.n[2]));
    expect(await bodies(page)).toEqual(['প্রথম', 'দ্বিতীয়']);
    await expect(page.getByTestId('comment-name')).toHaveText(['e2e সবুজ', 'e2e লেখক']);
    await expect(page.getByTestId('comment-delete')).toHaveCount(0);

    // The box: under which name, and 300 letters as people count them. Too many are not sent, and not cut.
    const sent: unknown[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/comments')) sent.push(r.postDataJSON());
    });
    await page.getByTestId('comment-button').click();
    const words = page.getByTestId('comment-words');
    await expect(words).toBeFocused({ timeout: 30_000 });
    await expect(page.getByTestId('comment-count')).toHaveText(w.count[0]);
    await expect(page.getByTestId('comment-who')).toHaveText(w.who(me.name));
    await words.fill('ক্ষি'.repeat(301));
    await expect(page.getByTestId('comment-count')).toHaveText(w.count[1]);
    await expect(page.getByTestId('comment-problem')).toHaveText(w.over);
    await page.getByTestId('comment-send').click({ force: true });
    await words.fill('ক্ষি'.repeat(300));
    await expect(page.getByTestId('comment-count')).toHaveText(w.count[2]);
    await expect(page.getByTestId('comment-problem')).toBeEmpty();
    expect(sent).toEqual([]);

    const body = '<b>আমিও</b> দেখেছি https://example.com\nদ্বিতীয় লাইন';
    await words.fill(body);
    const arrive = await holdBack(page, `/p/${postId}`);
    const again = drawnAgain(page);
    await page.getByTestId('comment-send').dblclick();
    await expect(comments(page)).toHaveCount(3);
    expect(await bodies(page)).toEqual(['প্রথম', 'দ্বিতীয়', body]);
    await expect(comments(page).last()).toBeFocused();
    await expect(comments(page).last().locator('b, a')).toHaveCount(0);
    await expect(page.getByText(w.sent)).toBeVisible();
    await expect(page.getByTestId('comment-box')).toHaveCount(0);
    await counted(page, w.comments(w.n[3]));
    // The page comes back from the server, now with this comment in its list: what the reader has begun at it stays.
    await comments(page).last().getByTestId('comment-delete').click();
    await expect(page.getByTestId('comment-delete-keep')).toBeFocused();
    arrive();
    await (await again).finished();
    await page.waitForTimeout(500);
    await expect(comments(page)).toHaveCount(3);
    await expect(page.getByTestId('comment-delete-keep')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(comments(page).last().getByTestId('comment-delete')).toBeFocused();
    await counted(page, w.comments(w.n[3]));
    expect(sent).toHaveLength(1);

    // Everybody reads it now, from the server; and whose account it is stands nowhere.
    const html = await everybody(browser, page, `/p/${postId}`);
    expect(html).toContain('আমিও');
    for (const { accountId } of [author, other, me]) expect(html).not.toContain(accountId);
    // The page Back shows was drawn before: it says the new number all the same.
    await page.goBack();
    await expect(card(page).getByTestId('post-comments')).toHaveText(w.comments(w.n[3]));
  });

  test(`“Delete” on one’s own comment: a second step, then it goes, the number with it, and the focus has a place (${lang})`, async ({ page, browser, allowProblems }) => {
    allowProblems.value = true;
    test.slow();
    const [author, me] = [await member('e2e লেখক'), await member()];
    const at = await workPage(1, lang);
    const postId = await seed(author, at);
    await say(postId, me, 'এক', 40);
    await say(postId, author, 'দুই', 30);
    await say(postId, me, 'তিন', 20);
    await say(postId, me, 'চার', 10);
    await reads(page, lang, me);
    await page.goto(`/p/${postId}`);
    await counted(page, w.comments(w.n[4]));
    // To the work's page and here again: the history has this page twice.
    await page.getByTestId('open-post').locator(`a[href^="/w/${at.id}"]`).first().click();
    await page.waitForURL('**/w/**');
    await card(page).getByTestId('post-comments').click();
    await page.waitForURL(`**/p/${postId}`);
    await counted(page, w.comments(w.n[4]));
    await expect(page.getByTestId('comment-delete')).toHaveCount(3);
    await expect(comment(page, 'দুই').getByTestId('comment-delete')).toHaveCount(0);

    const remove = async (words: string) => {
      await comment(page, words).getByTestId('comment-delete').click();
      await expect(comment(page, words).getByTestId('comment-delete-keep')).toBeFocused();
      await comment(page, words).getByTestId('comment-delete-yes').click();
    };
    await comment(page, 'এক').getByTestId('comment-delete').click();
    await page.keyboard.press('Enter'); // "Keep it"
    await expect(comment(page, 'এক').getByTestId('comment-delete')).toBeFocused();
    await expect(page.getByTestId('comment-delete-question')).toHaveCount(0);

    // Each thing that can go wrong has its line, and the comment stays.
    const problem = page.getByTestId('comment-delete-problem');
    const answers = [
      [{ status: 401, json: { type: 'signed_out' } }, w.signedOutDelete],
      [{ status: 403, json: { type: 'not_yours' } }, w.notYours],
      [{ status: 429, headers: { 'retry-after': '100' }, json: { type: 'rate_limited' } }, w.limit],
      [{ status: 500, json: {} }, w.failed],
    ] as const;
    await comment(page, 'এক').getByTestId('comment-delete').click();
    for (const [answer, line] of answers) {
      await page.route('**/api/comments/*', (route) => route.fulfill(answer as Parameters<typeof route.fulfill>[0]), { times: 1 });
      await page.getByTestId('comment-delete-yes').click();
      await expect(problem).toContainText(line);
    }
    await setOffline(page, true);
    await page.getByTestId('comment-delete-yes').click();
    await expect(problem).toHaveText(w.offline);
    await setOffline(page, false);
    await expect(comments(page)).toHaveCount(4);

    // It goes at once: nobody waits for the page that is asked for again behind it.
    const arrive = await holdBack(page, `/p/${postId}`);
    const again = drawnAgain(page);
    await page.getByTestId('comment-delete-yes').click();
    await expect(comments(page)).toHaveCount(3);
    await expect(comment(page, 'দুই')).toBeFocused();
    await expect(page.getByText(w.deleted)).toBeVisible();
    await counted(page, w.comments(w.n[3]));
    expect(await everybody(browser, page, `/p/${postId}`)).not.toContain('>এক<');
    arrive();
    await (await again).finished();
    await page.waitForTimeout(300);
    await expect(comment(page, 'দুই')).toBeFocused();

    // The last one: the focus goes to the heading.
    await remove('চার');
    await expect(page.getByTestId('comments-title')).toBeFocused();
    await counted(page, w.comments(w.n[2]));

    // And one that was deleted in another tab.
    await e2eDb()`delete from app.post_comment where post_id = ${postId} and body = 'তিন'`;
    await remove('তিন');
    await expect(page.getByText(w.notThere)).toBeVisible();
    await counted(page, w.comments(w.n[1]));
    expect(await bodies(page)).toEqual(['দুই']);

    // The first visit to this page, two steps back, had all four: they stay away there too.
    await page.goBack();
    await page.waitForURL('**/w/**');
    await expect(card(page).getByTestId('post-comments')).toHaveText(w.comments(w.n[1]));
    await page.goBack();
    await page.waitForURL(`**/p/${postId}`);
    await expect(comment(page, 'দুই')).toBeVisible();
    expect(await bodies(page)).toEqual(['দুই']);
    await counted(page, w.comments(w.n[1]));
  });

  test(`each thing that can go wrong with a comment has its line, and the words stay (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true;
    test.slow();
    const [author, me] = [await member('e2e লেখক'), await member()];
    const postId = await seed(author, await workPage(2, lang));
    await reads(page, lang, me);
    await page.goto(`/p/${postId}`);
    await counted(page, w.none, lang === 'bn' ? 'এখনো মন্তব্য নেই' : 'No comments yet');
    await page.getByTestId('comment-button').click();
    const [words, problem, send] = [page.getByTestId('comment-words'), page.getByTestId('comment-problem'), page.getByTestId('comment-send')];
    await words.fill('আমার কথা');
    await expect(page.getByTestId('comment-who')).toHaveText(w.who(me.name));

    const keys: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/comments')) keys.push((r.postDataJSON() as { key: string }).key);
    });
    const answers = [
      [{ status: 403, json: { type: 'blocked' } }, w.blocked],
      [{ status: 404, json: { type: 'no_such_post' } }, w.gone],
      [{ status: 429, headers: { 'retry-after': `${8.5 * 3600}` }, json: { type: 'comments_per_day' } }, w.day],
      [{ status: 429, headers: { 'retry-after': '100' }, json: { type: 'rate_limited' } }, w.limit],
      [{ status: 500, json: {} }, w.failed],
      [{ status: 200, contentType: 'text/html', body: '<p>the sign-in page of a hotel</p>' }, w.network],
    ] as const;
    for (const [answer, line] of answers) {
      await page.route('**/api/posts/*/comments', (route) => route.fulfill(answer as Parameters<typeof route.fulfill>[0]), { times: 1 });
      await send.click();
      await expect(problem).toHaveText(line);
      await expect(words).toHaveValue('আমার কথা');
    }
    await setOffline(page, true);
    await send.click();
    await expect(problem).toHaveText(w.offline);
    await setOffline(page, false);

    // The comment came to the server and its answer was lost: the next try finds it, and makes no second one.
    await page.route('**/api/posts/*/comments', async (route) => {
      await route.fetch();
      await route.abort('connectionreset');
    }, { times: 1 });
    await send.click();
    await expect(problem).toHaveText(w.network);
    await send.click();
    await expect(comments(page)).toHaveCount(1);
    await counted(page, w.comments(w.n[1]));
    expect(new Set(keys).size, 'the same words, the same key').toBe(1);
    expect((await e2eDb()`select 1 from app.post_comment where post_id = ${postId}`).count).toBe(1);
  });

  test(`“More comments” brings the next 50 and goes on to the first of them; one’s own new one stands once (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true;
    test.slow();
    const [author, me] = [await member('e2e লেখক'), await member()];
    const postId = await seed(author, await workPage(4, lang));
    await e2eDb()`
      insert into app.post_comment (comment_id, post_id, account_id, body, created_at)
      select left(md5(${postId} || n), 22), ${postId}, ${author.accountId}, 'no. ' || n || ';', now() - (300 - n) * interval '1 minute' from generate_series(1, 120) n`;
    await reads(page, lang, me);
    await page.goto(`/p/${postId}`);
    await expect(comments(page)).toHaveCount(50);
    await counted(page, w.comments(lang === 'bn' ? '১২০' : '120'));

    // A comment of one's own is at the end at once, under the button for those between.
    await page.getByTestId('comment-button').click();
    await page.getByTestId('comment-words').fill('আমার নতুন');
    const again = drawnAgain(page);
    await page.getByTestId('comment-send').click();
    await expect(page.locator('[data-testid=comments-more] ~ [data-testid=comment]')).toHaveCount(1);
    await (await again).finished();
    await counted(page, w.comments(lang === 'bn' ? '১২১' : '121'));

    const more = page.getByTestId('comments-more-button');
    await page.route('**/api/posts/*/comments?**', (route) => route.abort('connectionreset'), { times: 1 });
    await more.click();
    await expect(page.getByTestId('comments-more-problem')).toHaveText(w.network);
    await expect(more).toBeFocused();
    await more.click();
    await expect(comments(page)).toHaveCount(101);
    await expect(comment(page, 'no. 51;')).toBeFocused();
    await more.click();
    await expect(more).toHaveCount(0);
    await expect(comments(page)).toHaveCount(121);
    await expect(comments(page).last()).toContainText('আমার নতুন');
    expect(await bodies(page)).toEqual([...Array.from({ length: 120 }, (_, i) => `no. ${i + 1};`), 'আমার নতুন']);
  });

  test(`the heart: given and taken back by the same tap, counted from 1, the same on every screen (${lang})`, async ({ page }) => {
    test.slow();
    const at = await workPage(5, lang);
    const [author, other, me] = [await member('e2e লেখক'), await member('e2e সবুজ'), await member()];
    const postId = await seed(author, at);
    await reads(page, lang, me);
    await page.goto(`/w/${at.id}`);
    const inList = heart(card(page));
    await expect(inList).toHaveText(w.like);
    await expect(inList).toHaveAttribute('aria-pressed', 'false');
    await expect(inList).toHaveAccessibleName(w.likeDo);
    const outline = await inList.locator('svg').evaluate((el) => getComputedStyle(el).fill);

    // It answers before the server does. A double tap is one tap.
    const asked: string[] = [];
    let go = () => {};
    const held = new Promise<void>((resolve) => (go = resolve));
    await page.route('**/api/posts/*/like', async (route) => {
      asked.push(route.request().postData()!);
      await held;
      await route.continue();
    });
    await inList.dblclick();
    await expect(inList).toHaveAttribute('aria-pressed', 'true');
    await expect(inList).toHaveText(w.likes(w.n[1]));
    await expect(inList).toHaveAccessibleName(`${w.likeDo}, ${w.likes(w.n[1])}`);
    expect(await inList.locator('svg').evaluate((el) => getComputedStyle(el).fill), 'filled, not only another colour').not.toBe(outline);
    const answer = page.waitForResponse('**/api/posts/*/like');
    go();
    expect(await (await answer).json()).toMatchObject({ liked: true, likes: 1 });
    expect(asked).toEqual(['{"on":true}']);
    await page.reload();
    await expect(inList).toHaveAttribute('aria-pressed', 'true');
    await expect(inList).toHaveText(w.likes(w.n[1]));

    // Others like it too. At its own address there are two; the list that Back shows is an old copy, and says the same.
    await e2eDb().begin(async (tx) => {
      await tx`insert into app.post_like (post_id, account_id) values (${postId}, ${other.accountId}), (${postId}, ${author.accountId})`;
      await tx`update app.post set like_count = 3 where post_id = ${postId}`;
    });
    await card(page).getByTestId('post-comments').click();
    await page.waitForURL(`**/p/${postId}`);
    const whole = heart(page.getByTestId('open-post'));
    await expect(whole).toHaveText(w.likes(w.n[3]));
    await whole.click();
    await expect(whole).toHaveAttribute('aria-pressed', 'false');
    await expect(whole).toHaveText(w.likes(w.n[2]));
    await expect.poll(async () => (await e2eDb()`select 1 from app.post_like where post_id = ${postId}`).count).toBe(2);
    await page.goBack();
    await expect(inList).toHaveText(w.likes(w.n[2]));
    await expect(inList).toHaveAttribute('aria-pressed', 'false');
  });

  test(`a heart that the server refuses goes back, and says why (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true;
    test.slow();
    const at = await workPage(6, lang);
    const [author, me] = [await member('e2e লেখক'), await member()];
    const postId = await seed(author, at, { likeCount: 4 });
    await reads(page, lang, me);
    await page.goto(`/w/${at.id}`);
    const [it, problem] = [heart(card(page)), card(page).getByTestId('post-like-problem')];
    const answers = [
      [{ status: 403, json: { type: 'blocked' } }, w.blocked],
      [{ status: 429, headers: { 'retry-after': '100' }, json: { type: 'likes_per_hour' } }, w.limit],
      [{ status: 500, json: {} }, w.failed],
    ] as const;
    for (const [answer, line] of answers) {
      await page.route('**/api/posts/*/like', (route) => route.fulfill(answer as Parameters<typeof route.fulfill>[0]), { times: 1 });
      await it.click();
      await expect(problem).toHaveText(line);
      await expect(it).toHaveAttribute('aria-pressed', 'false');
      await expect(it).toHaveText(w.likes(w.n[4]));
      await page.waitForTimeout(600); // or the next tap is the second of a double tap
    }
    await setOffline(page, true);
    await it.click();
    await expect(problem).toHaveText(w.offline);
    await setOffline(page, false);
    // Hidden meanwhile, by the server's own answer.
    await e2eDb()`update app.post set state = 'hidden' where post_id = ${postId}`;
    await page.waitForTimeout(600);
    await it.click();
    await expect(problem).toHaveText(w.gone);
    await e2eDb()`update app.post set state = 'public' where post_id = ${postId}`;

    expect((await e2eDb()`select 1 from app.post_like where post_id = ${postId}`).count).toBe(0);
  });
}

test('a post that waits or is hidden, as its author reads it, has no heart to tap and no box', async ({ page }) => {
  const at = await workPage(7, 'bn');
  const author = await member();
  await reads(page, 'bn', author);
  for (const state of ['waiting', 'hidden'] as const) {
    const postId = await seed(author, at, { state, likeCount: 2 });
    await say(postId, author, 'আগের কথা', 5);
    await page.goto(`/p/${postId}`);
    await expect(page.getByTestId('open-post').getByTestId('post-likes')).toHaveText('২টি লাইক');
    for (const part of ['post-like', 'comments', 'comment', 'comment-button']) await expect(page.getByTestId(part), part).toHaveCount(0);
  }
});

test.describe('an answer that is held back', () => {
  test.use({ serviceWorkers: 'block' }); // a request that goes through it is not seen by page.route

  test('a like and its number outlive an older answer that was on its way, and the older posts that are read again', async ({ page }) => {
    test.slow();
    const at = await workPage(8, 'en');
    const [author, me] = [await member('e2e লেখক'), await member()];
    const ids: string[] = [];
    for (let i = 0; i < 24; i++) ids.push(await seed(author, at, { body: `${RUN} no. ${24 - i};`, createdAt: new Date(Date.now() - (30 - i) * 60_000) }));
    await reads(page, 'en', me);
    await page.goto(`/w/${at.id}`);
    await page.getByTestId('posts-older-button').click();
    await expect(page.getByTestId('post-card')).toHaveCount(24);
    const far = heart(card(page, `${RUN} no. 23;`));

    // The page is drawn again; the older posts are read behind it, and their answer waits at the door.
    let go = () => {};
    const held = new Promise<void>((resolve) => (go = resolve));
    let read = () => {};
    const isRead = new Promise<void>((resolve) => (read = resolve));
    await page.route('**/api/posts/page?**', async (route) => {
      const old = await route.fetch();
      read();
      await held;
      await route.fulfill({ response: old });
    });
    await page.evaluate(() => (window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh());
    await isRead;
    const liked = page.waitForResponse('**/api/posts/*/like');
    await far.click();
    await (await liked).finished();
    await expect(far).toHaveText('1 like');
    const older = page.waitForResponse('**/api/posts/page?**');
    go();
    await (await older).finished();
    await page.waitForTimeout(300);
    await expect(far).toHaveAttribute('aria-pressed', 'true');
    await expect(far).toHaveText('1 like');

    // To another page and Back: the list is the one that was kept, the heart the one that was given.
    await card(page, `${RUN} no. 23;`).getByTestId('post-comments').click();
    await page.waitForURL('**/p/*');
    await expect(heart(page.getByTestId('open-post'))).toHaveAttribute('aria-pressed', 'true');
    await page.goBack();
    await expect(far).toHaveAttribute('aria-pressed', 'true');
    await expect(far).toHaveText('1 like');
    expect((await e2eDb()`select 1 from app.post_like where post_id = ${ids[1]!}`).count).toBe(1);
  });
});

test('who liked a post stands nowhere: not in a page, a list, the feed or an answer, for its author neither', async ({ page }) => {
  const at = await workPage(9, 'en');
  const [author, fan] = [await member('e2e লেখক'), await member('e2e গোপন ভক্ত')];
  const postId = await seed(author, at);
  await say(postId, author, 'কথা', 5);
  await e2eDb().begin(async (tx) => {
    await tx`insert into app.post_like (post_id, account_id) values (${postId}, ${fan.accountId})`;
    await tx`update app.post set like_count = 1 where post_id = ${postId}`;
  });
  await reads(page, 'en', author);
  const get = async (path: string) => (await page.request.get(path, { headers: OWN_PAGE })).text();
  const post = async (path: string, data: object) => (await page.request.post(path, { headers: { ...OWN_PAGE, origin: site() }, data })).text();
  const answers = {
    '/p/<id>': await get(`/p/${postId}`),
    '/w/<id>': await get(`/w/${at.id}`),
    '/me': await get('/me'),
    'a list': await get(`/api/posts/page?kind=work&id=${at.id}`),
    'the feed': await get('/api/now?place=U-166&posts=1'),
    'the comments': await get(`/api/posts/${postId}/comments`),
    'a like': await post(`/api/posts/${postId}/like`, { on: true }),
  };
  expect(answers['a list']).toContain('"likes":1');
  expect(answers['a like']).toContain('"likes":2');
  for (const [where, text] of Object.entries(answers)) {
    expect(text.length, where).toBeGreaterThan(20);
    for (const secret of [fan.accountId, author.accountId, 'e2e গোপন ভক্ত']) expect(text.includes(secret), `${where} says who`).toBe(false);
  }
});

test('the box to write in comes only when it is asked for', async ({ page }) => {
  const [author, me] = [await member('e2e লেখক'), await member()];
  const postId = await seed(author, await workPage(10, 'bn'));
  await reads(page, 'bn', me);
  const code: Promise<string>[] = [];
  const names: string[] = [];
  page.on('response', (r) => {
    if (r.request().resourceType() === 'script') code.push(r.text().catch(() => ''));
    if (r.url().includes('/api/auth/account')) names.push(r.url());
  });
  const hasBox = async () => (await Promise.all(code)).some((text) => text.includes('comment-words'));
  await page.goto(`/p/${postId}`);
  await expect(page.getByTestId('comment-button')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect((await Promise.all(code)).some((text) => text.includes('comment-button')), 'the code of the page is seen').toBe(true);
  expect(await hasBox()).toBe(false);
  expect(names).toEqual([]);
  await page.getByTestId('comment-button').click();
  await expect(page.getByTestId('comment-words')).toBeFocused({ timeout: 30_000 });
  await expect.poll(hasBox).toBe(true);
  await expect.poll(() => names.length).toBeGreaterThan(0);
});

test('an answer that comes late takes the focus from nobody who is writing: more comments, and one that is deleted', async ({ page }) => {
  test.slow();
  const [author, me] = [await member('e2e লেখক'), await member()];
  const postId = await seed(author, await workPage(12, 'en'));
  await e2eDb()`
    insert into app.post_comment (comment_id, post_id, account_id, body, created_at)
    select left(md5(${postId} || n), 22), ${postId}, ${author.accountId}, 'no. ' || n || ';', now() - (300 - n) * interval '1 minute' from generate_series(1, 60) n`;
  const mine = await say(postId, me, 'my old one', 400);
  await reads(page, 'en', me);
  await page.goto(`/p/${postId}`);
  await expect(comments(page)).toHaveCount(50);
  // What the phone has saved of it for reading offline, as the service worker does it.
  const saved = (path: string) => page.evaluate(async (path) => !!(await (await caches.open('dm-pages-v1')).match(path)), path);
  await page.evaluate(async (id) => {
    const cache = await caches.open('dm-pages-v1');
    await cache.put('/w/e2e-with-it', new Response(`<li data-comment="${id}">`));
    await cache.put('/w/e2e-without', new Response('<li>'));
  }, mine);

  const [words, more] = [page.getByTestId('comment-words'), page.getByTestId('comments-more-button')];
  let arrive = await holdBack(page, `/api/posts/${postId}/comments`);
  await more.click();
  await page.getByTestId('comment-button').click();
  await expect(words).toBeFocused({ timeout: 30_000 });
  await page.keyboard.type('I am still ');
  arrive();
  await expect(comments(page)).toHaveCount(61);
  await expect(words).toBeFocused();
  await expect(words).toBeInViewport({ ratio: 1 });

  arrive = await holdBack(page, `/api/comments/${mine}`);
  await comment(page, 'my old one').getByTestId('comment-delete').click();
  await page.getByTestId('comment-delete-yes').click();
  await words.focus();
  arrive();
  await expect(comments(page)).toHaveCount(60);
  await expect(words).toBeFocused();
  await page.keyboard.type('writing');
  await expect(words).toHaveValue('I am still writing');
  await expect.poll(() => saved('/w/e2e-with-it')).toBe(false);
  expect(await saved('/w/e2e-without')).toBe(true);
});

test('back from another tab where somebody else signed in, or everybody signed out, nothing goes out before the box says whose name it is now', async ({ page, allowProblems }) => {
  allowProblems.value = true; // 401
  const [author, me, other] = [await member('e2e লেখক'), await member(), await member('e2e সবুজ')];
  const postId = await seed(author, await workPage(11, 'en'));
  await reads(page, 'en', me);
  await page.goto(`/p/${postId}`);
  await page.getByTestId('comment-button').click();
  const [who, words] = [page.getByTestId('comment-who'), page.getByTestId('comment-words')];
  await expect(who).toHaveText(WORDS.en.who(me.name), { timeout: 30_000 });
  await words.fill('Whose words?');
  const [send, problem] = [page.getByTestId('comment-send'), page.getByTestId('comment-problem')];
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await reads(page, 'en', other); // the same phone
  const arrive = await holdBack(page, '/api/auth/account');
  await comeBack();
  await expect(who).toBeEmpty();
  await expect(send).toHaveAttribute('aria-disabled', 'true');
  await send.click({ force: true });
  await expect(words).toBeFocused();
  arrive();
  await expect(who).toHaveText(WORDS.en.who(other.name));
  await expect(send).not.toHaveAttribute('aria-disabled');
  // Without a connection no name is known. The way on is to ask again.
  await page.route('**/api/auth/account', (route) => route.abort('connectionreset'), { times: 1 });
  await comeBack();
  await expect(problem).toHaveText('Your name could not be loaded. Check the internet connection and try again.');
  await expect(who).not.toContainText(other.name);
  await expect(send).toHaveText('Try again');
  await send.click();
  await expect(who).toHaveText(WORDS.en.who(other.name));
  await expect(problem).toBeEmpty();
  expect((await e2eDb()`select 1 from app.post_comment where post_id = ${postId}`).count, 'nothing was sent yet').toBe(0);
  await page.context().clearCookies({ name: me.cookie.name });
  await comeBack();
  await expect(page.getByTestId('comment-sign-in')).toBeVisible();
  await expect(send).toHaveCount(0);
  await reads(page, 'en', me); // back in, in that other tab
  await comeBack();
  await expect(who).toHaveText(WORDS.en.who(me.name));
  await expect(words).toBeFocused();
  // A window beside this one: nobody comes back, so the box hears of it only from the server.
  await reads(page, 'en', other);
  await send.click();
  await expect(problem).toHaveText('Another member is signed in here now. Look at the name before you send it.');
  await expect(who).toHaveText(WORDS.en.who(other.name));
  await expect(words).toHaveValue('Whose words?');
  expect((await e2eDb()`select 1 from app.post_comment where post_id = ${postId}`).count).toBe(0);
  await send.click();
  await expect(comment(page, 'Whose words?').getByTestId('comment-name')).toHaveText(other.name);
});
