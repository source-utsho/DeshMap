import type { Page } from '@playwright/test';
import { expect, mapIdle, mapReady, PRODUCTION, SCREENSHOTS, setOffline, test } from './fixtures';

// docs/SPEC.md §11: installable, and offline the shell and what was seen stay readable, with a
// clear notice. The service worker is public/sw.js.
//
// Against `next dev` a page loaded offline never starts its scripts (the development client waits
// for its live-reload connection; the Next.js docs say dev is no guide to offline behaviour), so
// there these tests check what the saved HTML shows. With E2E_PROD=1 they also check that the page
// comes to life offline: the notice, and the map drawn from saved tiles.

async function underServiceWorker(page: Page) {
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), { timeout: 30_000 }).toBe(true);
}

/** A reload that does not wait for the page's scripts (the fixture's page.reload does). */
async function plainReload(page: Page) {
  await page.evaluate(() => window.location.reload());
  await page.waitForLoadState('domcontentloaded');
}

test.describe('offline', () => {
  test('losing the connection shows the notice, under which the controls move down', async ({ page, allowProblems }, testInfo) => {
    allowProblems.value = true; // the development server's live-reload connection complains offline
    const suffix = testInfo.project.name === 'phone' ? 'phone' : 'desktop';
    await page.goto('/');
    await mapReady(page);
    await underServiceWorker(page);

    await setOffline(page, true);
    const banner = page.getByTestId('offline-banner');
    // What it says depends on whether this first visit was saved yet (production hands it to the
    // worker, development does not): how old the saved copy is, or only that there is no internet.
    await expect(banner).toHaveText(/^ইন্টারনেট নেই( — (এইমাত্র|[০-৯]+ মিনিট আগে) সংরক্ষিত তথ্য দেখানো হচ্ছে)?$/);
    const strip = (await banner.boundingBox())!;
    expect(strip.y).toBe(0);
    for (const id of ['search-pill', 'near-me']) {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.y, id).toBeGreaterThanOrEqual(strip.y + strip.height);
    }
    if (suffix === 'desktop') {
      // Over the map only: the panel keeps its header.
      expect(strip.x).toBe(420);
    }
    await mapIdle(page);
    await page.screenshot({ path: `${SCREENSHOTS}/offline-banner-${suffix}.png` });

    await setOffline(page, false);
    await expect(banner).toHaveCount(0);
  });

  // Review round 2 (9 Dec 2026): closing a place offline went to '/', which had never been saved,
  // and the map on screen gave way to "this page is not saved yet".
  test('closing a place offline keeps a map: the bare map was saved with the place', async ({ page, allowProblems }) => {
    test.slow();
    allowProblems.value = true;
    await page.goto('/?place=D-20');
    await mapReady(page);
    await underServiceWorker(page);
    // Loaded under the worker: the place, and with it the bare map, are saved.
    await page.reload();
    await mapReady(page);
    await expect
      .poll(() => page.evaluate(async () => (await caches.keys()).length > 0 && !!(await caches.match('/', { ignoreVary: true }))), { timeout: 30_000 })
      .toBe(true);
    await setOffline(page, true);
    await page.getByTestId('place-close').click();
    await expect(page).toHaveURL(/\/(\?.*)?$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('আপনার এলাকার কাজ দেখুন', { timeout: 30_000 });
    await expect(page.getByText('এই পাতাটি এখনো সংরক্ষিত হয়নি')).toHaveCount(0);
    // Review round 3: two seconds later the remembered place came back over the closed one.
    await page.waitForTimeout(4000);
    await expect(page).toHaveURL(/\/(\?(?!.*place=).*)?$/);
    await expect(page.getByTestId('shell')).toHaveAttribute('data-place', 'BD');
    await setOffline(page, false);
  });

  test('a page seen before opens with no connection; a page never opened says it is not saved', async ({ page, allowProblems }, testInfo) => {
    test.slow();
    allowProblems.value = true; // offline, the browser logs every request it could not make
    const suffix = testInfo.project.name === 'phone' ? 'phone' : 'desktop';

    await page.goto('/');
    await mapReady(page);
    await underServiceWorker(page);
    // From now on everything the page loads passes through the worker and is saved.
    await page.reload();
    await mapReady(page);
    await mapIdle(page);

    await setOffline(page, true);
    await plainReload(page);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('আপনার এলাকার কাজ দেখুন');
    await expect(page.getByTestId('search-pill')).toContainText('এলাকা বা কাজ খুঁজুন');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(251, 250, 247)');
    if (PRODUCTION) {
      await expect(page.locator('html[data-hydrated]')).toBeAttached({ timeout: 30_000 });
      await expect(page.getByTestId('offline-banner')).toHaveText(/^ইন্টারনেট নেই — (এইমাত্র|[০-৯]+ মিনিট আগে) সংরক্ষিত তথ্য দেখানো হচ্ছে$/);
      // The map comes back from saved tiles.
      await mapReady(page);
      await mapIdle(page);
      const drawn = await page.evaluate(() => window.__deshmap!.getMap().queryRenderedFeatures({ layers: ['earth'] }).length);
      expect(drawn).toBeGreaterThan(0);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SCREENSHOTS}/offline-reload-${suffix}.png` });
    }

    // A page never opened: it says so, in both languages, styled, with a way back and a way to retry.
    await page.evaluate(() => {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a test acting as the browser
      window.location.href = '/w/never-opened-here';
    });
    await page.waitForURL('**/w/never-opened-here');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('এই পাতাটি এখনো সংরক্ষিত হয়নি');
    await expect(page.getByText('This page has not been saved yet')).toBeVisible();
    await expect(page.getByRole('link', { name: 'মানচিত্রে ফিরে যান' })).toHaveAttribute('href', '/');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(251, 250, 247)');
    await page.screenshot({ path: `${SCREENSHOTS}/offline-unsaved-${suffix}.png` });

    // Back online, the network comes first again: the same address is the real answer.
    await setOffline(page, false);
    await page.getByTestId('offline-retry-bn').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('পাতাটি পাওয়া যায়নি');
  });

  test('the worker sits behind the gate like everything else, saves the offline page, never the API', async ({ page, playwright, baseURL }) => {
    test.skip(test.info().project.name === 'phone', 'no layout involved: once is enough');
    await page.goto('/');
    await underServiceWorker(page);
    const stranger = await playwright.request.newContext({ baseURL });
    expect((await stranger.get('/sw.js')).status()).toBe(404);
    await stranger.dispose();
    const sw = await page.request.get('/sw.js');
    expect(sw.status()).toBe(200);
    expect(sw.headers()['cache-control']).toContain('no-cache');
    await page.evaluate(() => fetch('/api/health').then((r) => r.json()));
    const saved = await page.evaluate(async () => {
      const names = await caches.keys();
      const paths: string[] = [];
      for (const name of names) for (const request of await (await caches.open(name)).keys()) paths.push(new URL(request.url).pathname);
      return { names, paths };
    });
    expect(saved.names).toContain('dm-pages-v1');
    expect(saved.paths).toContain('/offline');
    // The one exception: more cards of a feed (/api/feed), so a list scrolled before scrolls again offline.
    expect(saved.paths.some((p) => p.startsWith('/api/') && p !== '/api/feed')).toBe(false);
  });
});

// Review round 3 (9 Dec 2026): code that loads on demand (the layers panel, the place picker, the
// search results) could not be fetched offline, and Next's English error page replaced the map.
// The service worker is kept out here so the refused requests really fail.
test.describe('a part whose code cannot be fetched', () => {
  test.use({ serviceWorkers: 'block' });
  test('says so in a toast, keeps the map, and opens once the code can be fetched', async ({ page, allowProblems }) => {
    test.slow();
    allowProblems.value = true; // the refused requests are logged
    // Everything fetched once the page has started (the panels' code) is refused, as offline with
    // nothing saved. The page fetches that code when idle: idle is put off here (the page then
    // waits two seconds), so the tap below is what asks for the panel first.
    await page.addInitScript(() => {
      (window as { requestIdleCallback?: unknown }).requestIdleCallback = undefined;
    });
    let refuse = false;
    await page.route('**/_next/static/**', (route) =>
      refuse && new URL(route.request().url()).pathname.endsWith('.js') ? route.abort() : route.continue(),
    );
    await page.goto('/');
    await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    refuse = true;
    await page.getByTestId('layers').click();
    await expect(page.getByRole('status').filter({ hasText: 'এটি খোলা যায়নি' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('filter-panel')).toHaveCount(0);
    await expect(page.getByTestId('shell')).toBeVisible();
    await expect(page.getByTestId('error-page')).toHaveCount(0);
    refuse = false;
    await page.getByTestId('layers').click();
    await expect(page.getByTestId('filter-panel')).toBeVisible({ timeout: 15_000 });
  });
});
