import type { Locator, Page } from '@playwright/test';
import { expect, mapReady, test } from './fixtures';

// Network step 1, card C6 (docs/specs/network-1-pages-feed/SPEC.md A23): every screen of the step
// at 360×740, in Bangla and English: no sideways scroll, and every control at least 44 px. The
// feed pane (with Pages to follow and See all), the four page headers and /following. Runs with
// E2E_NET1=1. E2E_SHOTS_DIR, when set, keeps a screenshot of each screen there.

const PLACE = 'U-166'; // Kapasia upazila
const STORE = 'dm-follow-v1';
const SHOTS = process.env.E2E_SHOTS_DIR;
const TAG = process.env.E2E_SHOTS_TAG ?? 'c6';

const PAGES = [
  { kind: 'work', path: '/w/C-852809' },
  { kind: 'place', path: '/place/U-166' },
  { kind: 'firm', path: '/firm/1024107' },
  { kind: 'office', path: '/office/3280778205441099' },
] as const;

const LANGS = ['bn', 'en'] as const;
const at = (path: string, lang: 'bn' | 'en', more = '') => `${path}?lang=${lang}${more}`;

/** What a finger presses: buttons, radios, tabs, fields. Links inside running text are left out (WCAG 2.5.8). */
const CONTROLS = 'button, [role=button], [role=radio], [role=tab], [role=switch], input:not([type=hidden]), select, summary';

async function noSidewaysScroll(page: Page): Promise<void> {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over, 'the page scrolls sideways').toBeLessThanOrEqual(0);
}

/** The pane scrolls on its own: nothing in it may be wider than it. */
async function noSidewaysScrollIn(box: Locator): Promise<void> {
  const over = await box.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(over, 'the pane scrolls sideways').toBeLessThanOrEqual(0);
}

async function controlsAre44(scope: Locator): Promise<void> {
  const small = await scope.locator(CONTROLS).evaluateAll((els) =>
    els
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && !el.closest('[hidden], .sr-only');
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { what: `${el.tagName.toLowerCase()}[${el.getAttribute('data-testid') ?? el.textContent?.trim().slice(0, 30) ?? ''}]`, w: Math.round(r.width), h: Math.round(r.height) };
      })
      .filter((c) => c.w < 44 || c.h < 44),
  );
  expect(small, 'controls under 44 px').toEqual([]);
}

async function followSomething(page: Page) {
  // A place far from Kapasia: something is followed, so the row goes after the second item.
  const since = new Date(Date.now() - 86_400_000).toISOString();
  await page.evaluate(
    ({ key, since }) => {
      localStorage.setItem(key, JSON.stringify({ v: 1, items: [{ kind: 'place', id: 'D-1', since }], seen: {}, sync: false, pending: [], lastVisit: since }));
    },
    { key: STORE, since },
  );
}

async function openFeed(page: Page, lang: 'bn' | 'en') {
  await page.goto(at('/', lang, `&place=${PLACE}`));
  await mapReady(page);
  await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
  await page.getByTestId('rail-stories').click();
  await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
}

test.describe('network step 1: every screen at 360 px', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 1024, 'the phone screen is the one checked');

  for (const lang of LANGS) {
    test(`the feed pane, Pages to follow and See all (${lang})`, async ({ page }) => {
      await openFeed(page, lang);
      const view = page.getByTestId('now-view');
      await expect(page.getByTestId('suggest-row')).toBeVisible({ timeout: 30_000 });
      await noSidewaysScroll(page);
      await noSidewaysScrollIn(view);
      await controlsAre44(view);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${TAG}-feed-nothing-followed-${lang}.png` });

      await page.getByTestId('suggest-all-open').click();
      const all = page.getByTestId('suggest-all');
      await expect(all).toBeVisible();
      await noSidewaysScroll(page);
      await noSidewaysScrollIn(all);
      await controlsAre44(all);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${TAG}-see-all-${lang}.png` });
    });

    test(`the feed with something followed: two items on the first screen (${lang})`, async ({ page }) => {
      await page.goto('/');
      await followSomething(page);
      await openFeed(page, lang);
      const items = page.getByTestId('now-item');
      test.skip((await items.count()) < 2, 'Kapasia has fewer than two items today');
      await noSidewaysScroll(page);
      await controlsAre44(page.getByTestId('now-view'));
      // The second item starts on the first screen (above the foot rail).
      const second = await items.nth(1).boundingBox();
      const rail = await page.getByTestId('rail-stories').boundingBox();
      const bottom = Math.min(page.viewportSize()!.height, rail && rail.y > 0 ? rail.y : Infinity);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${TAG}-feed-followed-${lang}.png` });
      expect(second!.y, 'the second item starts on the first screen').toBeLessThan(bottom - 24);
      // Pages to follow, after the second item; the cards past the first slot, scrolled to.
      const row = page.getByTestId('suggest-row');
      await row.scrollIntoViewIfNeeded();
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${TAG}-row-followed-${lang}.png` });
      await row.getByTestId('suggest-card').nth(3).scrollIntoViewIfNeeded();
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${TAG}-row-followed-scrolled-${lang}.png` });
    });

    for (const { kind, path } of PAGES) {
      test(`the ${kind} page header (${lang})`, async ({ page }) => {
        await page.goto(at(path, lang));
        const header = page.getByTestId('page-header');
        await expect(header).toHaveCount(1);
        await noSidewaysScroll(page);
        await controlsAre44(header);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/${TAG}-header-${kind}-${lang}.png` });
      });
    }

    test(`a place with nothing new: Older replaces the wider area, and no empty heading (${lang})`, async ({ page }) => {
      // The place's first answer is made empty (thin, with the wider area's items as fallback);
      // its older answer is the real Kapasia page, or nothing on the second visit.
      let olderEmpty = false;
      await page.route('**/api/now?*', async (route) => {
        const url = new URL(route.request().url());
        if (url.searchParams.has('fold') || url.searchParams.has('cursor')) return route.continue();
        const real = await route.fetch({ url: `${url.origin}/api/now?place=${PLACE}` });
        const body = (await real.json()) as { items: unknown[]; nextCursor: string | null; ended?: true };
        const older = url.searchParams.get('older') === '1';
        const answer = older
          ? { ...body, items: olderEmpty ? [] : body.items, nextCursor: null, older: true }
          : { ...body, items: [], nextCursor: null, thin: true, wider: 'district', fallback: { ...body, nextCursor: null } };
        await route.fulfill({ response: real, json: answer });
      });

      for (const empty of [false, true]) {
        olderEmpty = empty;
        await openFeed(page, lang);
        await expect(page.getByTestId('now-fallback')).toBeVisible();
        const n = await page.getByTestId('now-item').count();
        test.skip(n === 0, 'Kapasia has nothing in 30 days today');
        await page.getByTestId('now-older').click();
        if (!empty) {
          // The place's own older items arrive: the wider area's go, under the Earlier heading.
          await expect(page.getByTestId('now-older-heading')).toBeVisible();
          await expect(page.getByTestId('now-fallback')).toHaveCount(0);
          await expect(page.getByTestId('now-item')).toHaveCount(n);
        } else {
          // Nothing older: no heading with nothing under it; the wider area stays.
          await expect(page.getByTestId('now-older')).toHaveCount(0);
          await expect(page.getByTestId('now-older-heading')).toHaveCount(0);
          await expect(page.getByTestId('now-fallback')).toBeVisible();
        }
      }
    });

    test(`/following (${lang})`, async ({ page }) => {
      await page.goto('/');
      const since = new Date(Date.now() - 86_400_000).toISOString();
      await page.evaluate(
        ({ key, since }) => {
          const items = [
            { kind: 'place', id: 'U-166', since },
            { kind: 'office', id: '3280778205441099', since },
            { kind: 'firm', id: '1024107', since },
            { kind: 'work', id: 'C-852809', since },
          ];
          localStorage.setItem(key, JSON.stringify({ v: 1, items, seen: {}, sync: false, pending: [], lastVisit: since }));
        },
        { key: STORE, since },
      );
      await page.goto(at('/following', lang));
      await expect(page.locator('main article').first()).toBeVisible({ timeout: 30_000 });
      await noSidewaysScroll(page);
      await controlsAre44(page.locator('main'));
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${TAG}-following-${lang}.png`, fullPage: true });
    });
  }
});
