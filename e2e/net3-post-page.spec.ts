import type { Locator, Page } from '@playwright/test';
import sharp from 'sharp';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb, sameOrigin, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { newIdentityId } from '../src/lib/identity/token';
import { cleanPosts, refuseLive, seedComment, seedPost, type SeedPost } from '../src/lib/posts/testing';
import type { PageKind, PageRef } from '../src/lib/posts/types';
import { expect, OWN_PAGE, test } from './fixtures';

// Network step 3, card 5b: a post at its own address, /p/<id> (docs/specs/network-3-posts, C23, C28,
// C30, C36): all of it, what each state shows to everybody and to its author, what a chat or a search
// engine gets of it, "Share" and "Delete" there. How the card itself is drawn without a browser:
// src/components/posts/PostCard.test.ts. That no search engine may keep it: src/app/p/[postId]/page.test.ts,
// as the server of these tests is a private preview and says so of every page.
// Run with E2E_NET3=1 (playwright.config.ts).

test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');

const WORDS = {
  bn: {
    says: 'নথি যা বলে তা-ই দেখানো হলো। কেন দেরি বা কার দোষ, নথি তা বলে না।',
    hidden: 'এই পোস্টটি ঢেকে রাখা হয়েছে, যতক্ষণ না একজন মডারেটর দেখেন।',
    removed: 'একজন মডারেটর এই পোস্টটি সরিয়ে দিয়েছেন।',
    waiting: 'এই পোস্টটি একজন মডারেটর দেখার অপেক্ষায় আছে।',
    onlyYou: 'এখন এটি শুধু আপনি ও মডারেটর দেখতে পাচ্ছেন।',
    gone: 'এই পাতাটি এখন আর নথিতে নেই।',
    title: (page: string) => `পোস্ট: ${page} · দেশম্যাপ`,
    none: 'পোস্ট · দেশম্যাপ',
    intro: 'পোস্ট মানুষের নিজের কথা, তাঁদের বেছে নেওয়া নামে। DeshMap আগে থেকে যাচাই করে না।',
    comments: '২টি মন্তব্য', share: 'শেয়ার করুন', blur: 'ছবির অংশ ঝাপসা করুন', delete: 'মুছে ফেলুন',
    deleted: 'আপনার পোস্টটি মুছে ফেলা হয়েছে।', notThere: 'পোস্টটি আর নেই।', toPage: 'যে পাতায় ছিল, সেখানে যান',
  },
  en: {
    says: 'This is what the record says. The record does not say why it is late or who is at fault.',
    hidden: 'This post is hidden until a moderator looks.',
    removed: 'A moderator has removed this post.',
    waiting: 'This post is waiting for a moderator to look.',
    onlyYou: 'Only you and the moderator can see it now.',
    gone: 'This page is no longer in the record.',
    title: (page: string) => `Post: ${page} · DeshMap`,
    none: 'Post · DeshMap',
    intro: 'Posts are people’s own words, under names they chose. DeshMap does not check them first.',
    comments: '2 comments', share: 'Share', blur: 'Blur part of a photo', delete: 'Delete',
    deleted: 'Your post has been deleted.', notThere: 'The post is no longer there.', toPage: 'Go to the page it was on',
  },
} as const;

const RUN = `e2e address ${testIp()} ${Date.now()}`;
const NAME = 'e2e শাপলা ঠিকানা';

/** A work of Kapasia with a page of its own for each test and language, which run side by side. */
async function workPage(nth: number, lang: Lang): Promise<PageRef & { bn: string; en: string }> {
  const [work] = await e2eDb()<{ id: string; bn: string; en: string }[]>`
    select anchor_record_id as id, headline_bn as bn, headline_en as en from pub.work
     where upazila_id = 'U-166' and anchor_record_id like 'C-%' and headline_bn is not null and headline_en is not null
     order by work_id desc offset ${40 + nth * 2 + LANGS.indexOf(lang)} limit 1`;
  expect(work, 'a work of its own').toBeTruthy();
  return { kind: 'work', ...work! };
}

const members: E2eAccount[] = [];
async function member(name = NAME): Promise<E2eAccount> {
  const account = await e2eAccount({ displayName: name });
  members.push(account);
  return account;
}
const seed = (by: E2eAccount, page: PageRef | undefined, post: Partial<SeedPost> = {}) =>
  seedPost({ body: `${RUN} কথা`, createdAt: new Date(Date.now() - 60_000), ...post, accountId: by.accountId, page });
const picture = async (width: number, height: number) => sharp(await makeJpeg(width, height)).webp().toBuffer();

test.beforeAll(() => refuseLive(e2eDb()));
test.afterEach(async () => {
  const accounts = members.splice(0);
  if (accounts.length === 0) return;
  const ids = accounts.map((a) => a.accountId);
  await cleanPosts({ accounts: ids });
  await cleanSignup({ accounts: ids, details: accounts });
});

/** The language, and who reads. */
async function reads(page: Page, lang: Lang, as?: E2eAccount): Promise<void> {
  const url = new URL(test.info().project.use.baseURL!).origin;
  await page.context().addCookies([{ name: LANG_COOKIE, value: lang, url }, ...(as ? [{ ...as.cookie, url }] : [])]);
}
const main = (page: Page) => page.locator('main');
const card = (page: Page | Locator, words = RUN) => page.getByTestId('post-card').filter({ hasText: words });

/** A page as a chat app or a search engine gets it: its status, the whole answer, its title and its tags. */
async function fetched(page: Page, path: string, headers: Record<string, string> = { 'user-agent': 'WhatsApp/2.24.6.77 A' }) {
  const response = await page.request.get(path, { headers });
  const html = await response.text();
  const plain = (s: string) => s.replace(/&(?:amp|quot|lt|gt|#x27);/g, (e) => ({ '&amp;': '&', '&quot;': '"', '&lt;': '<', '&gt;': '>', '&#x27;': "'" })[e]!);
  const tags = Object.fromEntries([...html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)"/g)].map(([, name, content]) => [name!, plain(content!)]));
  return { status: response.status(), html, tags, title: plain(/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '') };
}
/** What a chat draws: the tags of the share card. */
const shared = (tags: Record<string, string>) => Object.fromEntries(Object.entries(tags).filter(([name]) => /^(og|twitter):/.test(name)));

for (const lang of LANGS) {
  const w = WORDS[lang];

  test(`a post at its own address: all of it, large photos, and what a record can say (${lang})`, async ({ page }) => {
    const at = await workPage(0, lang);
    const [author, other] = [await member(), await member('e2e সবুজ')];
    const body = `${RUN} প্রথম লাইন\nhttps://example.com/${'long'.repeat(25)}\n\n${'আরও কথা। '.repeat(20)}শেষ।\n<b>শেষ</b> লাইন`;
    const { postId } = await seed(author, at, {
      body,
      likeCount: 3,
      photos: [
        { placeId: 'U-166', rough: true, picture: await picture(1600, 1200) },
        { placeId: 'U-405', rough: true, tag: 'after', picture: await picture(1600, 1200) },
      ],
    });
    for (const by of [author, other]) await seedComment({ postId, accountId: by.accountId, body: 'e2e' });

    await reads(page, lang);
    await page.goto(`/p/${postId}`);
    const post = card(main(page));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(NAME);
    expect(await post.getByTestId('post-body').innerText()).toBe(body);
    await expect(post.getByTestId('post-likes')).toBeVisible();

    // The photos themselves, across the card, one under the other, each with its place.
    const [box, images] = [(await post.boundingBox())!, post.getByRole('img')];
    await expect(images).toHaveCount(2);
    for (const i of [0, 1]) {
      await images.nth(i).scrollIntoViewIfNeeded();
      await expect.poll(() => images.nth(i).evaluate((img: HTMLImageElement) => img.naturalWidth), 'the photo came').toBe(1600);
      expect(await images.nth(i).getAttribute('src')).not.toContain('thumb');
      expect((await images.nth(i).boundingBox())!.width, 'as wide as the card').toBeGreaterThanOrEqual(box.width - 3);
    }
    const places = await post.getByTestId('post-photo-place').allInnerTexts();
    expect(places).toHaveLength(2);
    expect(places[0]).not.toBe(places[1]);

    // Under the strip, before anything else, the line of SPEC §5.
    const strip = post.getByTestId('record-strip');
    await expect(post.getByTestId('post-strip-line')).toHaveText(w.says);
    const [above, line] = [(await strip.boundingBox())!, (await post.getByTestId('post-strip-line').boundingBox())!];
    expect(line.y - (above.y + above.height)).toBeGreaterThanOrEqual(0);
    expect(line.y - (above.y + above.height)).toBeLessThan(16);

    // How many comments, until they stand here themselves; no way to the address one is at.
    await expect(post.getByTestId('post-comments')).toHaveText(w.comments);
    await expect(main(page).locator('a[href^="/p/"]')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    await expect(page).toHaveTitle(w.title(at[lang]));

    // The way to its page: by its name, and by the strip.
    await expect(strip).toHaveAttribute('href', `/w/${at.id}`);
    await post.getByTestId('post-page').click();
    await expect(page).toHaveURL(new RegExp(`/w/${at.id}$`));
  });

  test(`a post that waits, is hidden or is removed: one line or nothing for everybody, the post and its state for its author (${lang})`, async ({ page }) => {
    const at = await workPage(1, lang);
    const author = await member();
    const photos = [{ placeId: 'U-166', rough: true, picture: await picture(800, 600) }];
    const id = {
      waiting: (await seed(author, at, { state: 'waiting', photos })).postId,
      hidden: (await seed(author, at, { state: 'hidden', photos })).postId,
      // A request for removal nobody answered in a day hides it as well (C41).
      byTheClock: (await seed(author, at, { clockDueAt: new Date(Date.now() - 1_000), photos })).postId,
      removed: (await seed(author, at, { state: 'removed', photos })).postId,
      open: (await seed(author, at, { photos })).postId,
    };
    const secrets = [RUN, NAME, at.bn, at.en, `/w/${at.id}`, '/api/posts/photo/'];

    // Everybody: a visitor, and here a member who did not write it.
    for (const reader of [undefined, await member('e2e other')]) {
      await reads(page, lang, reader);
      for (const [state, line] of [['hidden', w.hidden], ['byTheClock', w.hidden], ['removed', w.removed]] as const) {
        const answer = await page.goto(`/p/${id[state]}`);
        expect(answer!.status(), state).toBe(200);
        expect((await main(page).innerText()).trim(), state).toBe(line);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(line);
        const { html } = await fetched(page, `/p/${id[state]}`);
        for (const secret of secrets) expect(html.includes(secret), `${state} says ${secret}`).toBe(false);
      }
      const { status, html } = await fetched(page, `/p/${id.waiting}`);
      expect(status, 'a waiting post is told to nobody').toBe(404);
      for (const secret of secrets) expect(html.includes(secret), `waiting says ${secret}`).toBe(false);
    }

    // Its author reads it, with its photo, and is told what it is. The phone does not keep that page.
    await reads(page, lang, author);
    for (const [state, line] of [['waiting', w.waiting], ['hidden', w.hidden], ['byTheClock', w.hidden]] as const) {
      await page.goto(`/p/${id[state]}`);
      await expect(main(page).getByTestId('post-state'), state).toHaveText(`${line} ${w.onlyYou}`);
      await expect(card(page).getByTestId('post-body')).toContainText(RUN);
      await expect.poll(() => card(page).getByRole('img').evaluate((img: HTMLImageElement) => img.naturalWidth), `${state}: its photo`).toBe(800);
      // Sent to others it would lead to nothing: the menu has no "Share". A face in it can be blurred meanwhile.
      await card(page).getByTestId('post-menu-button').click();
      await expect(card(page).getByTestId('post-menu').getByRole('button')).toHaveText([w.blur, w.delete]);
      expect((await fetched(page, `/p/${id[state]}`)).html, state).toContain('data-dm-private');
    }
    await page.goto(`/p/${id.removed}`);
    expect((await main(page).innerText()).trim()).toBe(w.removed);
    await page.goto(`/p/${id.open}`);
    await expect(card(page)).toBeVisible();
    await expect(page.getByTestId('post-state')).toHaveCount(0);
    expect((await fetched(page, `/p/${id.open}`)).html, 'everybody’s post may be kept').not.toContain('data-dm-private');
  });

  test(`what a chat and a search engine get: the page’s own card and name, and of a closed post nothing (${lang})`, async ({ page, baseURL }) => {
    const at = await workPage(2, lang);
    const author = await member();
    // A union, an office and a firm for each language, that no other test counts the posts of.
    const [others] = await e2eDb()<{ union: string; office: string; firm: string }[]>`
      select w.office_id::text as office, w.firm_id::text as firm,
             (select place_id from pub.place where parent_id = 'U-166' and tier = 'union' order by place_id desc offset ${LANGS.indexOf(lang)} limit 1) as union
        from pub.work w where w.upazila_id = 'U-166' and w.office_id is not null and w.firm_id is not null order by w.work_id desc offset ${60 + LANGS.indexOf(lang)} limit 1`;
    const pages: Record<PageKind, [PageRef, string]> = {
      work: [at, `/w/${at.id}`],
      place: [{ kind: 'place', id: others!.union }, `/place/${others!.union}`],
      office: [{ kind: 'office', id: others!.office }, `/office/${others!.office}`],
      firm: [{ kind: 'firm', id: others!.firm }, `/firm/${others!.firm}`],
    };
    const said = (path: string) => fetched(page, `${path}?lang=${lang}`);
    for (const [kind, [ref, path]] of Object.entries(pages)) {
      const { postId } = await seed(author, ref, { photos: [{ placeId: 'U-166', rough: true }] });
      const [post, own] = [await said(`/p/${postId}`), await said(path)];
      expect(post.status, kind).toBe(200);
      for (const tag of ['og:title', 'og:image', 'og:image:alt', 'og:site_name', 'twitter:card', 'twitter:title', 'twitter:image']) {
        expect(own.tags[tag], `${kind}: ${tag} of the page`).toBeTruthy();
        expect(post.tags[tag], `${kind}: ${tag}`).toBe(own.tags[tag]);
      }
      expect(new URL(post.tags['og:url']!, baseURL).pathname, 'the address that is shared').toBe(`/p/${postId}`);
      expect([post.tags['og:description'], post.tags['twitter:description'], post.tags.description]).toEqual([w.intro, w.intro, w.intro]);
      expect(post.title).toBe(w.title(own.tags['og:title']!));
      expect(JSON.stringify([post.title, post.tags])).not.toMatch(new RegExp(`${RUN}|${NAME}`));
    }

    // Closed, or not there: no name, no words, no page, for its author neither.
    const closed = {
      hidden: (await seed(author, at, { state: 'hidden' })).postId,
      removed: (await seed(author, at, { state: 'removed' })).postId,
      byTheClock: (await seed(author, at, { clockDueAt: new Date(Date.now() - 1_000) })).postId,
      waiting: (await seed(author, at, { state: 'waiting' })).postId,
    };
    for (const as of [undefined, author]) {
      await reads(page, lang, as);
      for (const [state, id] of Object.entries(closed)) {
        const post = await said(`/p/${id}`);
        expect(shared(post.tags), state).toEqual({});
        if (post.status === 200) expect(post.title, state).toBe(w.none);
        expect(JSON.stringify([post.title, post.tags]), state).not.toMatch(new RegExp(`${RUN}|${NAME}|${at.id}|/p/`));
        expect(post.title).not.toContain(at[lang]);
      }
    }
    // Not an id, or nobody's: both are not found, and say so in the same words.
    for (const id of [newIdentityId(), 'x', '1', `${closed.hidden}A`, closed.hidden.slice(1), '%00', '..%2F..%2Fme']) {
      const none = await said(`/p/${id}`);
      expect(none.status, id).toBe(404);
      expect(shared(none.tags), id).toEqual({});
    }
  });

  test(`a post for a page that has left the data keeps its title and says so (${lang})`, async ({ page }) => {
    const title = { bn: 'e2e পুরোনো সড়ক', en: 'e2e old road' };
    const { postId } = await seed(await member(), undefined, { titleBn: title.bn, titleEn: title.en });
    await reads(page, lang);
    await page.goto(`/p/${postId}`);
    const post = card(page);
    await expect(post.getByTestId('post-page')).toContainText(title[lang]);
    await expect(post.getByTestId('post-page-gone')).toHaveText(w.gone);
    await expect(post.getByRole('link')).toHaveCount(0);
    await expect(post.getByTestId('post-strip-line')).toHaveCount(0);
    // Its name goes with a shared address as before; a card of what is gone there is none.
    const { tags } = await fetched(page, `/p/${postId}`);
    expect(tags['og:title']).toBe(title[lang]);
    expect(Object.keys(tags).filter((name) => name.includes('image'))).toEqual([]);
    expect(tags['twitter:card']).toBe('summary');
  });

  test(`“Share” gives the post’s address, from a work’s page and from the address itself (${lang})`, async ({ page }) => {
    const at = await workPage(3, lang);
    const { postId } = await seed(await member(), at);
    // In English the phone has a share sheet of its own; in Bangla it has none, and the menu shows the ways.
    await page.addInitScript((has) => {
      const share = async (data: ShareData) => void ((window as unknown as { shared: ShareData }).shared = data);
      Object.defineProperty(navigator, 'share', { value: has ? share : undefined, configurable: true });
    }, lang === 'en');
    await reads(page, lang);
    for (const path of [`/w/${at.id}`, `/p/${postId}`]) {
      await page.goto(path);
      await card(page).getByTestId('post-menu-button').click();
      await card(page).getByTestId('post-share').click();
      const address = `${new URL(page.url()).origin}/p/${postId}${lang === 'en' ? '?lang=en' : ''}`;
      if (lang === 'en') {
        const sent = await page.evaluate(() => (window as unknown as { shared: ShareData }).shared);
        expect(sent, path).toEqual({ title: at.en, text: expect.stringContaining(at.en), url: address });
      } else {
        const whatsapp = card(page).locator('[data-share=whatsapp]');
        const text = new URL((await whatsapp.getAttribute('href'))!).searchParams.get('text')!;
        expect(text, path).toContain(at.bn);
        expect(text.endsWith(address), path).toBe(true);
        expect(text).not.toContain(RUN);
      }
    }
  });

  test(`“Delete” at the address: a line in its place, the way to its page, and Back shows no deleted post (${lang})`, async ({ page }) => {
    const at = await workPage(4, lang);
    const author = await member();
    const { postId } = await seed(author, at);
    await seed(author, at, { body: `${RUN} অন্য` });
    await reads(page, lang, author);
    await page.goto(`/w/${at.id}`);
    await card(page, `${RUN} কথা`).getByTestId('post-comments').click();
    await expect(page).toHaveURL(new RegExp(`/p/${postId}$`));

    const post = card(main(page));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(NAME);
    await post.getByTestId('post-menu-button').click();
    await post.getByTestId('post-delete').click();
    await post.getByTestId('post-delete-yes').dblclick();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(w.deleted);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(page.getByTestId('post-card')).toHaveCount(0);
    expect((await main(page).innerText()).trim().split(/\n+/)).toEqual([w.deleted, w.toPage]);

    if (lang === 'bn') {
      await page.goBack();
    } else {
      // The dead address gives its place to the page: Back leads past it.
      await page.getByRole('link', { name: w.toPage }).click();
      await expect(page).toHaveURL(new RegExp(`/w/${at.id}#posts$`));
      await expect(page.locator('#posts')).toBeInViewport();
      await expect(card(page, `${RUN} অন্য`)).toBeVisible();
      await expect(card(page, `${RUN} কথা`)).toHaveCount(0);
      await page.goBack();
    }
    await expect(page).toHaveURL(new RegExp(`/w/${at.id}$`));
    await expect(card(page, `${RUN} অন্য`)).toBeVisible();
    await expect(card(page, `${RUN} কথা`)).toHaveCount(0);
    expect((await fetched(page, `/p/${postId}`)).status).toBe(404);
  });

  test(`deleting a hidden post that is gone already: what was said of it goes too (${lang})`, async ({ page, allowProblems }) => {
    allowProblems.value = true; // the browser logs the 404
    const author = await member();
    const { postId } = await seed(author, await workPage(5, lang), { state: 'hidden' });
    await reads(page, lang, author);
    await page.goto(`/p/${postId}`);
    await card(page).getByTestId('post-menu-button').click();
    await card(page).getByTestId('post-delete').click();
    await cleanPosts({ posts: [postId] });
    await card(page).getByTestId('post-delete-yes').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(w.notThere);
    await expect(page.getByTestId('post-state')).toHaveCount(0);
  });
}

test('the only post of a page deleted at its address, and Back: the page does not say that it has none while it still counts one', async ({ page }) => {
  const at = await workPage(8, 'en');
  const author = await member();
  const { postId } = await seed(author, at);
  await reads(page, 'en', author);
  await page.goto(`/w/${at.id}`);
  await card(page).getByTestId('post-comments').click();
  await expect(page).toHaveURL(new RegExp(`/p/${postId}$`));
  await card(main(page)).getByTestId('post-menu-button').click();
  await card(main(page)).getByTestId('post-delete').click();
  await card(main(page)).getByTestId('post-delete-yes').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(WORDS.en.deleted);
  // Its new drawing takes a while, as on a slow connection.
  await page.route((url) => url.pathname === `/w/${at.id}`, async (route) => {
    if (route.request().headers().rsc) await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue().catch(() => {});
  });
  await page.goBack();
  await expect(page.getByTestId('posts-count')).toHaveText('1', { timeout: 1_300 }); // as it was drawn before
  expect(await page.getByTestId('posts-none').count()).toBe(0);
  await expect(page.getByTestId('post-card')).toHaveCount(0);
  await expect(page.getByTestId('posts-none')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('posts-count')).toHaveCount(0);
});

test('one address says nothing of the next: two posts made one after the other', async ({ page, baseURL }) => {
  const at = await workPage(6, 'bn');
  const author = await member();
  await page.context().addCookies([{ ...author.cookie, url: baseURL! }]);
  const made: { id: string; key: string }[] = [];
  for (const words of ['এক', 'দুই']) {
    const key = newIdentityId();
    const answer = await page.request.post('/api/posts', { headers: { ...OWN_PAGE, ...sameOrigin(baseURL!, testIp()) }, data: { key, page: { kind: at.kind, id: at.id }, body: `${RUN} ${words}` } });
    expect(answer.status()).toBe(201);
    const { id, path } = await answer.json();
    expect(path).toBe(`/p/${id}`);
    made.push({ id, key });
  }
  const [one, two] = made as [(typeof made)[0], (typeof made)[0]];
  // 22 characters of 64, all of them drawn: the time, a counter or the member would show as places that agree.
  const agree = (a: string, b: string) => [...a].filter((letter, i) => letter === b[i]).length;
  for (const { id } of made) expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
  for (const [a, b] of [[one.id, two.id], [one.id, one.key], [two.id, two.key], [one.id, author.accountId]] as const) expect(agree(a, b), `${a} ${b}`).toBeLessThan(8);
});
