import type { Page } from '@playwright/test';
import { expect, PRODUCTION, SCREENSHOTS, setOffline, test } from './fixtures';

// docs/SPEC.md §11: offline, the last place viewed and the works opened recently are readable, and
// the notice says truthfully what is shown. public/sw.js, src/components/offline.
//
// Against `next dev` a page loaded offline never starts its scripts (see e2e/offline.spec.ts), so
// there only the saved HTML is checked; with E2E_PROD=1 the notice and /following's saved answer too.

const KAPASIA = '/place/gazipur-kapasia';
const BANNER_SAVED = /^ইন্টারনেট নেই — (এইমাত্র|[০-৯]+ মিনিট আগে) সংরক্ষিত তথ্য দেখানো হচ্ছে$/;

async function underServiceWorker(page: Page) {
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { timeout: 30_000 }).toBe(true);
}

/** A navigation that does not wait for the page's scripts (offline in development they never run). */
async function plainGoto(page: Page, url: string) {
  await page.evaluate((href) => {
    window.location.href = href;
  }, url);
  await page.waitForURL(`**${url}`);
  await page.waitForLoadState('domcontentloaded');
}

/** When the worker saved this address, if it did. */
async function savedAt(page: Page, url: string): Promise<string | null> {
  return page.evaluate(async (href) => {
    const copy = await (await caches.open('dm-pages-v1')).match(new URL(href, location.origin).href, { ignoreVary: true });
    return copy?.headers.get('x-dm-saved-at') ?? null;
  }, url);
}

const suffix = (name: string) => (name === 'phone' ? 'phone' : 'desktop');

test.describe('offline, what was opened stays readable', () => {
  test('a work opened inside the app is saved; offline it opens, and the offline page lists what is saved', async ({ page, allowProblems }, info) => {
    test.slow();
    allowProblems.value = true; // offline, the browser logs every request it could not make
    await page.goto(KAPASIA);
    await underServiceWorker(page);
    await page.reload(); // from now on the place page passes through the worker
    await expect.poll(() => savedAt(page, KAPASIA), { timeout: 30_000 }).not.toBeNull();

    // Opened by a tap inside the app: only data travels, so the page asks the worker to save it.
    const card = page.locator('[data-section=tender_open] [data-testid=work-card] a, [data-section=under_way] [data-testid=work-card] a').first();
    const href = (await card.getAttribute('href'))!;
    await card.click();
    await page.waitForURL(`**${href}`);
    const headline = (await page.getByRole('heading', { level: 1 }).textContent())!;
    await expect.poll(() => savedAt(page, href), { timeout: 30_000 }).not.toBeNull();

    await setOffline(page, true);
    await plainGoto(page, KAPASIA);
    await expect(page.getByTestId('place-page')).toBeVisible();
    await plainGoto(page, href);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(headline);
    if (PRODUCTION) {
      await expect(page.locator('html[data-hydrated]')).toBeAttached({ timeout: 30_000 });
      await expect(page.getByTestId('offline-banner')).toHaveText(BANNER_SAVED);
      await page.screenshot({ path: `${SCREENSHOTS}/offline-work-${suffix(info.project.name)}.png` });
    }

    // A page never opened: the offline page, listing what this device has saved.
    await plainGoto(page, '/firm/1');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('এই পাতাটি এখনো সংরক্ষিত হয়নি');
    const list = page.getByTestId('saved-pages');
    await expect(list).toBeVisible();
    await expect(list.getByRole('link', { name: headline })).toHaveAttribute('href', href);
    await expect(list.locator(`a[href="${KAPASIA}"]`)).toBeVisible();
    // Plain text and links: nothing of the page's scripts is served with it.
    expect(await page.locator('script').count()).toBe(0);
    await page.screenshot({ path: `${SCREENSHOTS}/offline-saved-list-${suffix(info.project.name)}.png`, fullPage: true });
    await list.getByRole('link', { name: headline }).click();
    await page.waitForURL(`**${href}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(headline);
    await setOffline(page, false);
  });

  test('a page this device never saved says only "no internet" once the connection drops', async ({ page, allowProblems }) => {
    allowProblems.value = true;
    await page.goto('/about');
    await underServiceWorker(page);
    // A first visit is handed to the worker to save (production only, src/lib/offline/register.ts):
    // let that finish, then forget it, as for a page this device never kept.
    if (PRODUCTION) await expect.poll(() => savedAt(page, '/about'), { timeout: 30_000 }).not.toBeNull();
    await page.evaluate(async () => {
      const cache = await caches.open('dm-pages-v1');
      for (const key of await cache.keys()) if (new URL(key.url).pathname === '/about') await cache.delete(key);
    });
    await setOffline(page, true);
    await expect(page.getByTestId('offline-banner')).toHaveText('ইন্টারনেট নেই');
    await setOffline(page, false);
    await page.reload();
    await expect.poll(() => savedAt(page, '/about'), { timeout: 30_000 }).not.toBeNull();
    await setOffline(page, true);
    await expect(page.getByTestId('offline-banner')).toHaveText(BANNER_SAVED);
    await setOffline(page, false);
  });

  test('/following offline shows the last answer and says from when', async ({ page, allowProblems }, info) => {
    test.skip(!PRODUCTION, 'a page loaded offline runs its scripts only in a production build');
    allowProblems.value = true;
    await page.goto(KAPASIA);
    await underServiceWorker(page);
    await expect(page.getByTestId('follow-button')).toHaveAttribute('data-ready', '');
    await page.getByTestId('follow-button').click();
    await page.goto('/following');
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'ok');
    await expect.poll(() => savedAt(page, '/following'), { timeout: 30_000 }).not.toBeNull();

    await setOffline(page, true);
    await page.evaluate(() => window.location.reload());
    await expect(page.locator('html[data-hydrated]')).toBeAttached({ timeout: 30_000 });
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'error');
    await expect(page.getByTestId('following-status')).toContainText(/ইন্টারনেট নেই। (এইমাত্র|[০-৯]+ মিনিট আগে) আনা তথ্য দেখানো হচ্ছে।/);
    await expect(page.getByTestId('followed-place')).toContainText('এখন খোলা টেন্ডার');
    await expect(page.getByTestId('alerts-card')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOTS}/offline-following-${suffix(info.project.name)}.png`, fullPage: true });
    await setOffline(page, false);
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'ok');
  });
});
