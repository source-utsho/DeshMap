import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Network step 1, one page header (docs/specs/network-1-pages-feed/SPEC.md §4, A15–A18): the work,
// place, office and firm pages share one header — what kind of page it is, the name, one line of
// facts, Follow, Share, the record line — and a follower count only from 5 up. Runs with the
// switch on (E2E_NET1=1). Real pages, the same as e2e/net1-off.spec.ts uses.

const PAGES = [
  { kind: 'work', path: '/w/C-852809', label: { bn: 'সরকারি কাজ', en: 'Government work' } },
  { kind: 'place', path: '/place/U-166', label: { bn: 'এলাকা', en: 'Place' } },
  { kind: 'firm', path: '/firm/1024107', label: { bn: 'ঠিকাদার প্রতিষ্ঠান', en: 'Contractor' } },
  { kind: 'office', path: '/office/3280778205441099', label: { bn: 'সরকারি ক্রয়কারী অফিস', en: 'Government buying office' } },
] as const;

/** With posts on (E2E_POSTS=on) an office's and a firm's page is made from people's posts too: network step 3, C19. */
const FROM = process.env.E2E_POSTS === 'on' ? { bn: 'সরকারি নথি ও মানুষের পোস্ট', en: 'the public record and people’s posts' } : { bn: 'সরকারি নথি', en: 'the public record' };
const RECORD = {
  office: {
    bn: `এই পাতা ${FROM.bn} থেকে তৈরি। এই অফিস এটি চালায় না।`,
    en: `This page is made from ${FROM.en}. This office does not run it.`,
  },
  firm: {
    bn: `এই পাতা ${FROM.bn} থেকে তৈরি। এই প্রতিষ্ঠান এটি চালায় না।`,
    en: `This page is made from ${FROM.en}. This firm does not run it.`,
  },
  work: { bn: 'এই পাতা সরকারি নথি থেকে তৈরি।', en: 'This page is made from the public record.' },
  place: { bn: 'এই পাতা সরকারি নথি থেকে তৈরি।', en: 'This page is made from the public record.' },
} as const;

const SHOTS = process.env.E2E_SHOTS_DIR;

// The language is named every time: a ?lang= choice is remembered for the next page.
const at = (path: string, lang: 'bn' | 'en') => `${path}?lang=${lang}`;

async function noSidewaysScroll(page: Page): Promise<void> {
  const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(width).toBeLessThanOrEqual(0);
}

test.describe('network step 1: one page header', () => {
  for (const { kind, path, label } of PAGES) {
    for (const lang of ['bn', 'en'] as const) {
      test(`one header on the ${kind} page (${lang})`, async ({ page }, info) => {
        await page.goto(at(path, lang));
        const header = page.getByTestId('page-header');
        await expect(header).toHaveCount(1);
        await expect(header).toHaveAttribute('data-kind', kind);
        await expect(header.getByTestId('page-header-kind')).toHaveText(label[lang]);
        // The page's one h1 is the header's.
        await expect(page.locator('h1')).toHaveCount(1);
        await expect(header.locator('h1')).not.toBeEmpty();
        await expect(header.getByTestId('page-header-facts')).not.toBeEmpty();
        const follow = header.getByTestId('follow-button');
        await expect(follow).toHaveAttribute('data-follow-kind', kind);
        await expect(header.getByTestId('share-button')).toBeVisible();
        // Follow and Share appear once on the page: in the header, nowhere else.
        await expect(page.locator(`[data-testid=follow-button][data-follow-kind=${kind}]`).filter({ visible: true })).toHaveCount(1);
        for (const button of [follow, header.getByTestId('share-button')]) {
          const box = await button.boundingBox();
          expect(box!.height).toBeGreaterThanOrEqual(44);
        }
        // No official's name and no judgement: the header carries only these parts.
        await expect(header.getByTestId('page-header-record')).toHaveText(RECORD[kind][lang]);
        await noSidewaysScroll(page);
        if (SHOTS && info.project.name === 'phone') await page.screenshot({ path: `${SHOTS}/header-${kind}-${lang}.png` });
      });
    }
  }

  test('record lines: office and firm say who does not run the page, place and work only the record', async ({ page }) => {
    for (const { kind, path } of PAGES) {
      for (const lang of ['bn', 'en'] as const) {
        await page.goto(at(path, lang));
        await expect(page.getByTestId('page-header-record')).toHaveText(RECORD[kind][lang]);
      }
    }
  });

  for (const { kind, path } of PAGES) {
    test(`follow, undo, reload, Following page: ${kind}`, async ({ page }) => {
      test.slow();
      await page.goto(path);
      const button = page.getByTestId('page-header').getByTestId('follow-button');
      await expect(button).toHaveAttribute('data-ready', '');
      const id = (await button.getAttribute('data-follow-id'))!;
      await expect(button).toHaveAttribute('aria-pressed', 'false');

      // One tap, no account.
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await page.reload();
      await expect(button).toHaveAttribute('data-ready', '');
      await expect(button).toHaveAttribute('aria-pressed', 'true');

      const listed = page.locator(`article[data-follow-kind=${kind}]`);
      await page.goto('/following');
      await expect(page.getByTestId('following')).toBeVisible();
      await expect(listed).toHaveCount(1);
      await expect(listed).toHaveAttribute('data-follow-id', new RegExp(`^${id}$`, 'i'));

      // The same button undoes it.
      await page.goto(path);
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      await page.reload();
      await expect(button).toHaveAttribute('data-ready', '');
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      await page.goto('/following');
      await expect(page.getByTestId('following')).toBeVisible();
      await expect(listed).toHaveCount(0);
    });
  }

  test('no follower text at 0', async ({ page }) => {
    // Nobody has signed in and followed these pages, so no count, and no space kept for one.
    for (const { path } of PAGES) {
      for (const lang of ['bn', 'en'] as const) {
        await page.goto(at(path, lang));
        const header = page.getByTestId('page-header');
        await expect(header).toBeVisible();
        await expect(page.getByTestId('follower-count')).toHaveCount(0);
        const text = (await page.locator('main').innerText()).toLowerCase();
        expect(text).not.toContain('অনুসরণকারী');
        expect(text).not.toMatch(/\bfollowers?\b/);
      }
    }
  });
});
