import { createHash } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import sharp from 'sharp';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { formatDateTime } from '../src/lib/format';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { cleanPosts, refuseLive, seedComment, seedPost, type SeedPost } from '../src/lib/posts/testing';
import type { PageRef } from '../src/lib/posts/types';
import { expect, setOffline, test } from './fixtures';

// Network step 3, card 5a: one post on the pages of the record, as a phone shows it
// (docs/specs/network-3-posts, C7, C18, C21, C22, C28, C33): what a visitor reads, the menu with
// "Share", its author's "Delete" and all that can go wrong with it, and "Older". What stands in the
// card's HTML is checked without a browser in src/components/posts/PostCard.test.ts.
// Run with E2E_NET3=1 (playwright.config.ts).

test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');

const WORDS = {
  bn: {
    nobody: 'একজন নাগরিক', likes: '২টি লাইক', comments: '২টি মন্তব্য', none: 'এই পাতায় এখনো কোনো পোস্ট নেই।',
    photo: (n: string, name: string, place: string) => `ছবি ${n}/২, তুলেছেন ${name}. তোলার জায়গা: ${place}, ফোনের অবস্থান অনুযায়ী`,
    share: 'শেয়ার করুন', delete: 'মুছে ফেলুন', question: 'পোস্টটি মুছে ফেলবেন?', keep: 'রেখে দিন', yes: 'হ্যাঁ, মুছে ফেলুন', deleted: 'আপনার পোস্টটি মুছে ফেলা হয়েছে।', gone: 'পোস্টটি আর নেই।',
    offline: 'ইন্টারনেট সংযোগ নেই। সংযোগ পেলে আবার চেষ্টা করুন।', network: 'উত্তর আসার আগেই সংযোগ ভেঙে গেছে। আবার চেষ্টা করুন।', failed: 'কিছু একটা কাজ করেনি। আবার চেষ্টা করুন।', limit: 'অনেকবার চেষ্টা হয়েছে। ২ মিনিট পরে আবার চেষ্টা করুন।', signedOut: 'আপনি বেরিয়ে গেছেন। আবার ঢুকে তারপর মুছুন।', signIn: 'ঢুকুন',
    older: 'আরও পুরোনো', retry: 'আবার চেষ্টা করুন', olderOffline: 'সংযোগ পাওয়া যাচ্ছে না, তাই পুরোনো পোস্ট আনা যায়নি।', olderFailed: 'পুরোনো পোস্ট এখন আনা যায়নি। একটু পরে আবার চেষ্টা করুন।', ended: 'এখানে সবচেয়ে নতুন ২০০টি পোস্ট দেখানো হলো। তালিকা এখানেই শেষ।',
  },
  en: {
    nobody: 'A citizen', likes: '2 likes', comments: '2 comments', none: 'No posts on this page yet.',
    photo: (n: string, name: string, place: string) => `Photo ${n}/2 by ${name}. Taken in ${place}, by the phone’s position`,
    share: 'Share', delete: 'Delete', question: 'Delete this post?', keep: 'Keep it', yes: 'Yes, delete it', deleted: 'Your post has been deleted.', gone: 'The post is no longer there.',
    offline: 'No internet connection. Try again when you are connected.', network: 'The connection broke before an answer came. Try again.', failed: 'Something did not work. Try again.', limit: 'Too many tries. Try again in 2 minutes.', signedOut: 'You are signed out. Sign in again, then delete it.', signIn: 'Sign in',
    older: 'Older', retry: 'Try again', olderOffline: 'No connection, so the older posts could not be loaded.', olderFailed: 'The older posts could not be loaded just now. Try again in a little while.', ended: 'These are the newest 200 posts. The list ends here.',
  },
} as const;
const digits = (n: number, lang: Lang) => (lang === 'bn' ? String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]!) : String(n));

/** Two places of Dinajpur that are in no other test, one for each language: the two are read side by side. */
const PLACES = { bn: { id: 'U-405', name: 'দিনাজপুর সদর উপজেলা' }, en: { id: 'U-404', name: 'Parbatipur Upazila' } };
const RUN = `e2e card ${testIp()} ${Date.now()}`;
const markOf = (accountId: string) => createHash('sha256').update(accountId).digest()[0]! % 8;

/** A page of its own for a test that changes something: a firm of Dinajpur with one work here. */
async function firmPage(nth: number): Promise<PageRef> {
  const [firm] = await e2eDb()<{ id: string }[]>`
    select firm_id::text as id from pub.work where district_id = 'D-53' and firm_id is not null group by 1 having count(*) = 1 order by 1 offset ${nth} limit 1`;
  expect(firm, 'a firm of its own').toBeTruthy();
  return { kind: 'firm', id: firm!.id };
}

/** Members and posts made in a test, and gone after it. */
const members: E2eAccount[] = [];
async function member(name = 'e2e member'): Promise<E2eAccount> {
  const account = await e2eAccount({ displayName: name });
  members.push(account);
  return account;
}
/** A post so many minutes old. */
const seed = (by: E2eAccount | null, page: PageRef, minutes: number, post: Partial<SeedPost> = {}) =>
  seedPost({ body: `${RUN} ${minutes}`, ...post, accountId: by?.accountId ?? null, page, createdAt: new Date(Date.now() - minutes * 60_000) });

test.beforeAll(() => refuseLive(e2eDb()));
test.afterEach(async () => {
  const accounts = members.splice(0);
  if (accounts.length === 0) return;
  const ids = accounts.map((a) => a.accountId);
  await cleanPosts({ accounts: ids });
  await e2eDb()`delete from app.post where account_id is null and body like ${`${RUN}%`}`;
  await cleanSignup({ accounts: ids, details: accounts });
});

/** Opens a page in a language, as a member if one is given. */
async function open(page: Page, at: PageRef, lang: Lang, as?: E2eAccount): Promise<Locator> {
  const url = new URL(test.info().project.use.baseURL!).origin;
  await page.context().addCookies([{ name: LANG_COOKIE, value: lang, url }, ...(as ? [{ ...as.cookie, url }] : [])]);
  await page.goto(`/${at.kind === 'work' ? 'w' : at.kind}/${at.id}`);
  const section = page.getByTestId('posts-section');
  await expect(section).toBeVisible();
  return section;
}
const card = (section: Locator, words: string) => section.getByTestId('post-card').filter({ hasText: words });
const count = (section: Locator) => section.getByTestId('posts-count');

for (const lang of LANGS) {
  const w = WORDS[lang];

  test(`a visitor reads a post: who, when, for which page, the words, the photos, the record, the counts (${lang})`, async ({ page }) => {
    const place = PLACES[lang];
    const [work] = await e2eDb()<{ id: string; bn: string; en: string }[]>`
      select anchor_record_id as id, coalesce(headline_bn, headline_en, title_en) as bn, coalesce(headline_en, headline_bn, title_en) as en
        from pub.work where upazila_id = ${place.id} and anchor_record_id like 'C-%' order by work_id limit 1`;
    const [author, first] = [await member('e2e রিনা'), await member('e2e সবুজ')];
    // Another member of the same name, whose mark is another: one time in eight it is the same, then a third is made.
    let second = await member('e2e সবুজ');
    while (markOf(second.accountId) === markOf(first.accountId)) second = await member('e2e সবুজ');
    const at = new Date(Date.now() - 60_000);
    const body = `${RUN} প্রথম লাইন\nhttps://example.com/${'long'.repeat(25)}\n\n<b>শেষ</b> লাইন`;
    const photo = { placeId: place.id, rough: true, picture: await sharp(await makeJpeg(480, 360)).webp().toBuffer() };
    const { postId } = await seedPost({ accountId: author.accountId, page: { kind: 'work', id: work!.id }, titleBn: work!.bn, titleEn: work!.en, body, likeCount: 2, photos: [photo, photo], createdAt: at });
    for (const by of [first, second]) await seedComment({ postId, accountId: by.accountId, body: 'e2e' });
    await seed(first, { kind: 'place', id: place.id }, 2);
    await seed(second, { kind: 'place', id: place.id }, 3);
    await seed(null, { kind: 'place', id: place.id }, 4);

    const section = await open(page, { kind: 'place', id: place.id }, lang);
    const post = card(section, `${RUN} প্রথম লাইন`);
    await expect(post).toHaveAccessibleName(lang === 'bn' ? 'পোস্ট করেছেন e2e রিনা' : 'Post by e2e রিনা');
    await expect(post.getByRole('heading', { name: 'e2e রিনা' })).toBeVisible();
    await expect(post.getByRole('link', { name: /রিনা$/ })).toHaveCount(0); // a name leads nowhere (C21)
    await expect(post.getByTestId('post-time')).toHaveText(formatDateTime(at, lang));
    await expect(post.getByTestId('post-page')).toHaveAttribute('href', `/w/${work!.id}`);
    await expect(post.getByTestId('post-page')).toContainText(work![lang]);
    // Text only: the lines stay, a web address is no link, a tag is letters; the page is not widened.
    expect(await post.getByTestId('post-body').innerText()).toBe(body);
    await expect(post.getByTestId('post-body').locator('a, b')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    const images = post.getByRole('img');
    await expect(images).toHaveCount(2);
    for (const i of [0, 1]) {
      await expect(images.nth(i)).toHaveAccessibleName(w.photo(digits(i + 1, lang), 'e2e রিনা', place.name));
      await expect(images.nth(i).locator('xpath=ancestor::a')).toHaveAttribute('href', `/p/${postId}`);
      await images.nth(i).scrollIntoViewIfNeeded();
      await expect.poll(() => images.nth(i).evaluate((img: HTMLImageElement) => img.naturalWidth), 'the small copy came').toBe(480);
    }
    await expect(post.getByTestId('record-strip')).toHaveAttribute('href', `/w/${work!.id}`);
    await expect(post.getByTestId('post-likes')).toHaveText(w.likes);
    await expect(post.getByTestId('post-comments')).toHaveText(w.comments);
    await expect(post.getByTestId('post-comments')).toHaveAttribute('href', `/p/${postId}`);

    // Two members of one name are told apart by the colour of their marks; the mark is decoration.
    const [one, other] = [2, 3].map((minutes) => card(section, `${RUN} ${minutes}`));
    const colours = [];
    for (const [by, of] of [[first, one!], [second, other!]] as const) {
      await expect(of.getByRole('heading')).toHaveText('e2e সবুজ');
      const mark = of.getByTestId('post-mark');
      await expect(mark).toHaveText('E');
      await expect(mark).toHaveAttribute('data-mark', String(markOf(by.accountId)));
      await expect(mark).toHaveAttribute('aria-hidden', 'true');
      colours.push(await mark.evaluate((el) => getComputedStyle(el).backgroundColor));
    }
    expect(colours[0]).toMatch(/^rgb\(/);
    expect(colours[0]).not.toBe(colours[1]);

    // Between two facts of a line stands a dot; where the line breaks there, none does.
    const dots = await page.locator('.fact-dot').evaluateAll((all) => all.map((el) => ({ width: el.getBoundingClientRect().width, breaks: el.nextElementSibling!.getBoundingClientRect().left < el.getBoundingClientRect().left - 1 })));
    expect(dots.length).toBeGreaterThan(2); // the page's header and the strips of the posts about the place
    for (const dot of dots) expect(dot.width > 0, JSON.stringify(dot)).toBe(!dot.breaks);

    // Someone who has left their posts without their name (C64).
    const left = card(section, `${RUN} 4`);
    await expect(left.getByRole('heading')).toHaveText(w.nobody);
    await expect(left.getByTestId('post-mark')).not.toHaveAttribute('data-mark');

    // A visitor's menu: "Share" alone. It opens by the keyboard too, and does not stay over what the focus goes on to.
    await post.getByTestId('post-menu-button').press('Enter');
    await expect(post.getByTestId('post-menu').getByRole('button')).toHaveText([w.share]);
    await expect(post.getByTestId('post-share')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(post.getByTestId('post-menu')).toHaveCount(0);
    await expect(post.getByTestId('post-page')).toBeFocused();
  });

  test(`“Share” sends the page’s name and the post’s address, never the member’s words (${lang})`, async ({ page }) => {
    const at = await firmPage(lang === 'bn' ? 0 : 1);
    const { postId } = await seed(await member(), at, 1);
    // In English the phone has a share sheet of its own; in Bangla it has none, and the menu shows the ways.
    await page.addInitScript((has) => {
      const share = async (data: ShareData) => void ((window as unknown as { shared: ShareData }).shared = data);
      Object.defineProperty(navigator, 'share', { value: has ? share : undefined, configurable: true });
    }, lang === 'en');
    const section = await open(page, at, lang);
    const button = section.getByTestId('post-menu-button');
    await button.click();
    await section.getByTestId('post-share').click();
    const address = `${new URL(page.url()).origin}/p/${postId}${lang === 'en' ? '?lang=en' : ''}`;
    const name = (await page.locator('h1').innerText()).trim();
    if (lang === 'en') {
      const shared = await page.evaluate(() => (window as unknown as { shared: ShareData }).shared);
      expect(shared).toEqual({ title: name, text: expect.stringContaining(name), url: address });
      expect(shared.text).not.toContain(RUN);
    } else {
      const whatsapp = section.locator('[data-share=whatsapp]');
      await expect(whatsapp).toBeFocused();
      await expect(section.locator('[data-share]')).toHaveCount(3); // and Facebook, and the link itself
      const text = new URL((await whatsapp.getAttribute('href'))!).searchParams.get('text')!;
      expect(text).toContain(name);
      expect(text).toContain(address);
      expect(text).not.toContain(RUN);
      await page.keyboard.press('Escape');
    }
    await expect(section.getByTestId('post-menu')).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test(`the author deletes a post: a second step first, then it goes, a line says so, and the focus has a place (${lang})`, async ({ page }) => {
    const at = await firmPage(lang === 'bn' ? 2 : 3);
    const [author, somebody] = [await member(), await member()];
    await seed(author, at, 1);
    await seed(somebody, at, 2);
    await seed(author, at, 3);
    let asked = 0;
    page.on('request', (request) => void (request.method() === 'DELETE' && asked++));

    const section = await open(page, at, lang, author);
    await expect(count(section)).toHaveText(digits(3, lang));
    const menuOf = async (post: Locator) => {
      await post.getByTestId('post-menu-button').click();
      return post.getByTestId('post-menu');
    };
    // Another member's post has no "Delete".
    await expect((await menuOf(card(section, `${RUN} 2`))).getByRole('button')).toHaveText([w.share]);

    const mine = card(section, `${RUN} 1`);
    const menu = await menuOf(mine); // the press outside closes the first one
    await expect(section.getByTestId('post-menu')).toHaveCount(1);
    await expect(menu.getByRole('button')).toHaveText([w.share, w.delete]);
    const ask = async () => {
      await menu.getByTestId('post-delete').click();
      await expect(menu).toHaveAccessibleName(w.question);
      await expect(menu.getByRole('button', { name: w.keep })).toBeFocused(); // the safe answer
    };
    await ask();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(mine.getByTestId('post-menu-button')).toBeFocused();
    await menuOf(mine);
    await ask();
    await menu.getByRole('button', { name: w.keep }).click();
    await expect(menu).toHaveCount(0);
    expect(asked).toBe(0);

    await menuOf(mine);
    await ask();
    await menu.getByRole('button', { name: w.yes }).dblclick();
    await expect(mine).toHaveCount(0);
    await expect(section.getByRole('status').filter({ hasText: w.deleted })).toHaveCount(1);
    await expect(section.getByTestId('post-gone-line')).toHaveText(w.deleted);
    await expect(card(section, `${RUN} 2`)).toBeFocused(); // the post that stands there now
    await expect(count(section)).toHaveText(digits(2, lang)); // the page was asked for again
    expect(asked, 'a double tap deletes once').toBe(1);

    // The last one of the list: nothing stands after it, so the title gets the focus.
    const last = card(section, `${RUN} 3`);
    await (await menuOf(last)).getByTestId('post-delete').click();
    await last.getByRole('button', { name: w.yes }).click();
    await expect(last).toHaveCount(0);
    await expect(section.getByRole('heading', { level: 2 })).toBeFocused();
    await expect(section.getByRole('heading', { level: 2 })).toBeInViewport();
    await expect(section.getByTestId('post-gone-line')).toHaveCount(1); // the line of the act before is gone
    await expect(count(section)).toHaveText(digits(1, lang));
    expect(await e2eDb()`select 1 from app.post where account_id = ${author.accountId}`).toHaveLength(0);
  });

  test(`each thing that can go wrong with “Delete” has its line, and the post stays (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the browser logs the failing requests
    const at = await firmPage(lang === 'bn' ? 4 : 5);
    const author = await member();
    const { postId } = await seed(author, at, 1);
    const section = await open(page, at, lang, author);
    const post = card(section, RUN);
    await post.getByTestId('post-menu-button').click();
    await post.getByTestId('post-delete').click();
    const yes = post.getByRole('button', { name: w.yes });
    const line = post.getByRole('alert');
    const address = `**/api/posts/${postId}`;

    await setOffline(page, true);
    await yes.click();
    await expect(line).toHaveText(w.offline);
    await setOffline(page, false);
    for (const [said, answer] of [
      [w.network, 'abort'],
      [w.failed, { status: 500, json: { error: 'internal' } }],
      [w.limit, { status: 429, headers: { 'retry-after': '115' }, json: { error: 'rate_limited' } }],
    ] as const) {
      await page.route(address, (route) => (answer === 'abort' ? route.abort('connectionreset') : route.fulfill(answer)), { times: 1 });
      await yes.click();
      await expect(line).toHaveText(said);
      await expect(yes, 'the focus stays where the finger was').toBeFocused();
    }
    // Signed out in another tab: the line has the way back in.
    await e2eDb()`delete from app.session where account_id = ${author.accountId}`;
    await yes.click();
    await expect(line).toContainText(w.signedOut);
    await expect(line.getByRole('link', { name: w.signIn })).toHaveAttribute('href', '/me');
    await expect(post).toHaveCount(1);
  });

  test(`a post that was deleted elsewhere: the card goes and the line says that it is no longer there (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // a 404 is logged
    const at = await firmPage(lang === 'bn' ? 6 : 7);
    const author = await member();
    const { postId } = await seed(author, at, 1);
    const section = await open(page, at, lang, author);
    await section.getByTestId('post-menu-button').click();
    await section.getByTestId('post-delete').click();
    await cleanPosts({ posts: [postId] });
    await section.getByRole('button', { name: w.yes }).click();
    await expect(section.getByTestId('post-card')).toHaveCount(0);
    await expect(section.getByTestId('post-gone-line')).toHaveText(w.gone);
    await expect(section.getByTestId('posts-none')).toHaveText(w.none);
    await expect(count(section)).toHaveCount(0);
    await expect(section.getByRole('heading', { level: 2 })).toBeFocused();
  });

  test(`“Older” adds the next posts and goes on to the first of them; without a connection it says so (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true;
    const at = await firmPage(lang === 'bn' ? 8 : 9);
    const author = await member();
    await Promise.all(Array.from({ length: 23 }, (_, i) => seed(author, at, i + 1, { body: `${RUN} no. ${i + 1};` })));
    const section = await open(page, at, lang);
    const cards = section.getByTestId('post-card');
    await expect(cards).toHaveCount(20);
    await expect(count(section)).toHaveText(digits(23, lang)); // all of them, not only those shown
    const button = section.getByTestId('posts-older-button');
    const line = section.getByTestId('posts-older-problem');
    await expect(button).toHaveText(w.older);
    await expect(line).toHaveText('');

    await setOffline(page, true);
    await button.click();
    await expect(line).toHaveText(w.olderOffline);
    await expect(button).toHaveText(w.retry);
    await setOffline(page, false);
    await page.route('**/api/posts/page?**', (route) => route.fulfill({ status: 500, json: { error: 'internal' } }), { times: 1 });
    await button.click();
    await expect(line).toHaveText(w.olderFailed);
    await expect(cards).toHaveCount(20);

    let asked = 0;
    page.on('request', (request) => void (request.url().includes('/api/posts/page?') && asked++));
    await button.dblclick();
    await expect(cards).toHaveCount(23);
    expect(asked, 'a double tap asks once').toBe(1);
    await expect(cards.nth(20)).toBeFocused();
    await expect(cards.nth(20)).toBeInViewport();
    await expect(cards.getByTestId('post-body')).toHaveText(Array.from({ length: 23 }, (_, i) => `${RUN} no. ${i + 1};`));
    await expect(cards.nth(20).getByTestId('record-strip')).toBeVisible();
    await expect(section.getByTestId('posts-older')).toHaveCount(0); // nothing older is left
    await expect(section.getByTestId('posts-ended')).toHaveCount(0);
  });

  test(`the list ends at the newest 200, and says so (${lang})`, async ({ page }) => {
    const at = await firmPage(lang === 'bn' ? 10 : 11);
    const author = await member();
    for (let from = 0; from < 203; from += 29) await Promise.all(Array.from({ length: 29 }, (_, i) => seed(author, at, from + i + 1)));
    const section = await open(page, at, lang);
    const cards = section.getByTestId('post-card');
    await expect(count(section)).toHaveText(digits(203, lang));
    for (let shown = 20; shown < 200; shown += 20) {
      await expect(cards).toHaveCount(shown);
      await section.getByTestId('posts-older-button').click();
    }
    await expect(cards).toHaveCount(200);
    await expect(section.getByTestId('posts-ended')).toHaveText(w.ended);
    await expect(section.getByTestId('posts-older')).toHaveCount(0);
  });
}

test('on a strip a long address is cut to three lines for the eye alone, and the chip has an edge', async ({ page }) => {
  const [firm] = await e2eDb()<{ id: string; address: string }[]>`select firm_id::text as id, address from pub.firm where length(address) > 150 order by length(address) desc, firm_id limit 1`;
  const [work] = await e2eDb()<{ id: string }[]>`select anchor_record_id as id from pub.work where stage = 'tender_closed' order by work_id desc limit 1`;
  const author = await member();
  await seed(author, { kind: 'firm', id: firm!.id }, 1);
  await seed(author, { kind: 'work', id: work!.id }, 1);

  const strip = card(await open(page, { kind: 'firm', id: firm!.id }, 'bn'), RUN).getByTestId('record-strip');
  await expect(strip).toContainText(firm!.address.replace(/\s+/g, ' ').trim());
  const { shown, whole, line } = await strip.locator('div').evaluate((el) => ({ shown: el.clientHeight, whole: el.scrollHeight, line: parseFloat(getComputedStyle(el).lineHeight) }));
  expect(Math.round(shown / line)).toBe(3);
  expect(whole).toBeGreaterThan(shown);

  const chip = card(await open(page, { kind: 'work', id: work!.id }, 'bn'), RUN).locator('[data-stage=tender_closed]');
  await expect(chip).toHaveCSS('box-shadow', /inset/);
});

test('posts deleted while older ones are on their way stay away, and the list keeps what was loaded', async ({ page }) => {
  const at = await firmPage(14);
  const author = await member();
  await Promise.all(Array.from({ length: 24 }, (_, i) => seed(author, at, i + 1, { body: `${RUN} no. ${i + 1};` })));
  const section = await open(page, at, 'bn', author);
  const cards = section.getByTestId('post-card');
  const remove = async (n: number) => {
    const post = card(section, `no. ${n};`);
    await post.getByTestId('post-menu-button').click();
    await post.getByTestId('post-delete').click();
    await post.getByTestId('post-delete-yes').click();
    await expect(post).toHaveCount(0);
    await expect(card(section, `no. ${n + 1};`)).toBeFocused();
  };

  // The older ones take their time; two posts go meanwhile.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/posts/page?**', async (route) => {
    await held;
    await route.continue();
  });
  await section.getByTestId('posts-older-button').click();
  await remove(1);
  await remove(2);
  // Not even for a moment, until the page has been drawn again.
  await section.evaluate((el) => new MutationObserver(() => el.textContent!.includes('no. 1;') && (el.dataset.back = 'yes')).observe(el, { childList: true, subtree: true }));
  release();
  await expect(cards).toHaveCount(22);
  await expect(count(section)).toHaveText(digits(22, 'bn'));
  await expect(section).not.toHaveAttribute('data-back');
  await expect(cards.first()).toContainText('no. 3;');
  await expect(cards.first(), 'the focus is not taken from where the reader is').toBeFocused();

  // Far down, past the first 20: the page is drawn again, and what was loaded stays.
  await remove(23);
  await expect(count(section)).toHaveText(digits(21, 'bn'));
  await expect(cards).toHaveCount(21);
  await expect(card(section, 'no. 24;')).toBeFocused();
});

test('a menu whose code does not come says so, and opens at the next tap', async ({ page, allowProblems }) => {
  allowProblems.value = true; // the browser logs what did not come
  const at = await firmPage(13);
  await seed(await member(), at, 1);
  const section = await open(page, at, 'bn');
  const button = section.getByTestId('post-menu-button');
  await setOffline(page, true);
  await button.click();
  await expect(page.getByText('এটি খোলা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চাপুন।')).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await setOffline(page, false);
  await button.click();
  await expect(section.getByTestId('post-share')).toBeVisible();
});

test('a member’s new name stands beside the posts they wrote before', async ({ page }) => {
  const at = await firmPage(12);
  const author = await member('e2e old name');
  await seed(author, at, 1);
  const section = await open(page, at, 'bn');
  await expect(card(section, RUN).getByTestId('post-name')).toHaveText('e2e old name');
  await e2eDb()`update app.account set display_name = 'e2e নতুন নাম' where account_id = ${author.accountId}`;
  await page.reload();
  await expect(card(section, RUN).getByTestId('post-name')).toHaveText('e2e নতুন নাম');
});
