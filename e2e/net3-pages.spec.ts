import type { Locator, Page } from '@playwright/test';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb, testIp } from '../src/lib/contrib/testing/e2e';
import { LANG_COOKIE, LANGS, type Lang } from '../src/lib/i18n/lang';
import { cleanPosts, refuseLive, seedPost } from '../src/lib/posts/testing';
import type { PageKind } from '../src/lib/posts/types';
import { expect, test } from './fixtures';

// Network step 3, card 5a: the section "Posts" on the work, place, office and firm pages
// (docs/specs/network-3-posts, C18, C19, C20): its title and line, a work's posts on the pages of its
// place, its office and its firm, a page without posts, the lines under an office's and a firm's
// header, and where the section stands. One post in all its parts: net3-post-card.spec.ts.
// Run with E2E_NET3=1 (playwright.config.ts).

test.skip(({ isMobile }) => !isMobile, 'the phone screen is the one checked');
test.describe.configure({ mode: 'serial' }); // one set of posts for all

/** Raozan: its pages are in no other test. */
const UPAZILA = 'U-74';
const SAID = `e2e pages ${testIp()} ${Date.now()}`;
const FOUR: readonly PageKind[] = ['work', 'place', 'office', 'firm'];

const WORDS = {
  bn: {
    title: 'পোস্ট',
    intro: 'পোস্ট মানুষের নিজের কথা, তাঁদের বেছে নেওয়া নামে। DeshMap আগে থেকে যাচাই করে না।',
    none: 'এই পাতায় এখনো কোনো পোস্ট নেই।',
    works: 'কাজের তালিকা',
    record: {
      work: 'এই পাতা সরকারি নথি থেকে তৈরি।',
      place: 'এই পাতা সরকারি নথি থেকে তৈরি।',
      office: 'এই পাতা সরকারি নথি ও মানুষের পোস্ট থেকে তৈরি। এই অফিস এটি চালায় না।',
      firm: 'এই পাতা সরকারি নথি ও মানুষের পোস্ট থেকে তৈরি। এই প্রতিষ্ঠান এটি চালায় না।',
    },
  },
  en: {
    title: 'Posts',
    intro: 'Posts are people’s own words, under names they chose. DeshMap does not check them first.',
    none: 'No posts on this page yet.',
    works: 'List of works',
    record: {
      work: 'This page is made from the public record.',
      place: 'This page is made from the public record.',
      office: 'This page is made from the public record and people’s posts. This office does not run it.',
      firm: 'This page is made from the public record and people’s posts. This firm does not run it.',
    },
  },
} as const;

interface Work {
  work: string;
  office: string;
  firm: string;
  titleBn: string;
  titleEn: string;
}
/** The work the posts are on, and one of another office, firm and upazila that nobody posts about. */
let busy: Work;
let quiet: Work & { place: string };
let author: E2eAccount;

const paths = (w: Work, place: string): Record<PageKind, string> => ({ work: `/w/${w.work}`, place: `/place/${place}`, office: `/office/${w.office}`, firm: `/firm/${w.firm}` });

test.beforeAll(async ({}, { project }) => {
  if (!project.use.isMobile) return; // it runs before a test is skipped, and a second set of posts would stand on the same pages
  const db = e2eDb();
  await refuseLive(db);
  const columns = db`anchor_record_id as work, office_id::text as office, firm_id::text as firm, coalesce(headline_bn, headline_en, title_en) as "titleBn", coalesce(headline_en, headline_bn, title_en) as "titleEn", upazila_id as place`;
  [busy] = await db<Work[]>`
    select ${columns} from pub.work where upazila_id = ${UPAZILA} and anchor_record_id like 'C-%' and office_id is not null and firm_id is not null order by work_id limit 1`;
  [quiet] = await db<(Work & { place: string })[]>`
    select ${columns} from pub.work
     where upazila_id = 'U-72' and anchor_record_id like 'C-%' and office_id <> ${busy.office} and firm_id <> ${busy.firm} order by work_id limit 1`;
  author = await e2eAccount();
  const post = (kind: PageKind, id: string, minutes: number, titleBn = 'পরীক্ষার পাতা', titleEn = 'A test page') =>
    seedPost({ accountId: author.accountId, page: { kind, id }, titleBn, titleEn, body: `${SAID} ${kind}`, createdAt: new Date(Date.now() - minutes * 60_000) });
  await post('work', busy.work, 4, busy.titleBn, busy.titleEn);
  await post('place', UPAZILA, 3);
  await post('office', busy.office, 2);
  await post('firm', busy.firm, 1);
});

test.afterAll(async () => {
  if (!author) return; // nothing was made
  await cleanPosts({ accounts: [author.accountId] });
  await cleanSignup({ accounts: [author.accountId], details: [author] });
});

async function open(page: Page, path: string, lang: Lang): Promise<Locator> {
  await page.context().addCookies([{ name: LANG_COOKIE, value: lang, url: new URL(test.info().project.use.baseURL!).origin }]);
  await page.goto(path);
  const section = page.getByTestId('posts-section');
  await expect(section).toHaveCount(1);
  return section;
}
/** The posts of this run, in the order they stand. */
const ours = (section: Locator) => section.getByTestId('post-card').filter({ hasText: SAID });

for (const lang of LANGS) {
  const w = WORDS[lang];

  test(`each kind of page has the section, with the line that posts are people’s own words (${lang})`, async ({ page }) => {
    for (const kind of FOUR) {
      const section = await open(page, paths(busy, UPAZILA)[kind], lang);
      const count = await section.getByTestId('post-card').count();
      expect(count, kind).toBeGreaterThan(0);
      await expect(section.getByRole('heading', { level: 2 })).toHaveText(new RegExp(`^${w.title}\\s?[০-৯0-9]+$`));
      await expect(section.getByTestId('posts-intro')).toHaveText(w.intro);
      await expect(section.getByTestId('posts-none')).toHaveCount(0);
      await expect(page.getByTestId('page-header-record')).toHaveText(w.record[kind]);
      // One heading of its kind on the page, and the page has no second section.
      await expect(page.locator('#posts-h')).toHaveCount(1);
    }
  });

  test(`a work’s post stands on the pages of its place, its office and its firm too, under the work’s name (${lang})`, async ({ page }) => {
    const title = lang === 'bn' ? busy.titleBn : busy.titleEn;
    for (const kind of FOUR) {
      const section = await open(page, paths(busy, UPAZILA)[kind], lang);
      // The page's own post, newer here, then the work's; on the work's page only its own.
      const said = kind === 'work' ? ['work'] : [kind, 'work'];
      await expect(ours(section).getByTestId('post-body')).toHaveText(said.map((of) => `${SAID} ${of}`));
      const about = ours(section).last();
      if (kind === 'work') await expect(about.getByTestId('post-page')).toHaveCount(0);
      else {
        await expect(about.getByTestId('post-page')).toContainText(title);
        await expect(about.getByTestId('post-page')).toHaveAttribute('href', new RegExp(`^/w/${busy.work}$`));
        await expect(ours(section).first().getByTestId('post-page')).toHaveCount(0);
      }
      // What the record says stands under each.
      for (const card of await ours(section).all()) await expect(card.getByTestId('record-strip')).toBeVisible();
    }
  });

  test(`a page with no posts says so in one line and shows no sample (${lang})`, async ({ page }) => {
    for (const kind of FOUR) {
      const section = await open(page, paths(quiet, quiet.place)[kind], lang);
      await expect(section.getByTestId('posts-none')).toHaveText(w.none);
      await expect(section.getByRole('heading', { level: 2 })).toHaveText(w.title);
      await expect(section.getByTestId('posts-intro')).toHaveText(w.intro);
      await expect(section.getByTestId('post-card')).toHaveCount(0);
      await expect(section.getByRole('button')).toHaveCount(0); // "Post" comes with card 7
      if (kind !== 'work') await expect(page.getByTestId('jump-nav').getByRole('link').first()).toHaveText(w.title);
    }
  });
}

test('the section is the first link of the page, and the list of works after it is still reached', async ({ page }) => {
  for (const kind of ['place', 'office', 'firm'] as const) {
    const section = await open(page, paths(busy, UPAZILA)[kind], 'bn');
    const count = await section.getByTestId('posts-count').innerText();
    const links = page.getByTestId('jump-nav').getByRole('link');
    await expect(links.first()).toHaveText(`${WORDS.bn.title} (${count})`);
    await expect(links.nth(1)).toHaveText(WORDS.bn.works);
    for (const [link, heading] of [[links.first(), section.getByRole('heading', { level: 2 })], [links.nth(1), page.locator('#works h2').first()]] as const) {
      await link.click();
      await expect(heading, kind).toBeInViewport();
    }
    // The posts stand before the works, whose list grows as it is scrolled.
    const order = await page.locator('#posts, #works').evaluateAll((els) => els.map((el) => el.id));
    expect(order, kind).toEqual(['posts', 'works']);
  }
});

test('on a work’s page the section follows “Have you seen this work yourself?”', async ({ page }) => {
  const section = await open(page, paths(busy, UPAZILA).work, 'bn');
  expect(await section.evaluate((el) => el.previousElementSibling?.getAttribute('data-testid'))).toBe('contribute-entry');
});

test('the first posts come with the page itself', async ({ context, baseURL }) => {
  for (const kind of FOUR) {
    const html = await (await context.request.get(`${baseURL}${paths(busy, UPAZILA)[kind]}`)).text();
    expect(html, kind).toContain(`${SAID} ${kind}</p>`);
  }
});
