import { expect, OWN_PAGE, test } from './fixtures';

// Network step 1 with its switch (DESHMAP_NET_PAGES_FEED) off: nothing a visitor sees has changed
// (docs/specs/network-1-pages-feed, A24). Every card of the step keeps this file green; the tests of
// the switched-on step are e2e/net1-*.spec.ts, run with E2E_NET1=1 (playwright.config.ts).

const PLACE = 'U-166'; // Kapasia upazila
const PAGES = ['/w/C-852809', `/place/${PLACE}`, '/firm/1024107', '/office/3280778205441099'];

test.describe('network step 1, switched off', () => {
  test('the Now addresses do not exist', async ({ page }) => {
    const get = await page.request.get(`/api/now?place=${PLACE}`, { headers: OWN_PAGE });
    expect(get.status()).toBe(404);
    const fold = await page.request.get('/api/now?fold=AAAA', { headers: OWN_PAGE });
    expect(fold.status()).toBe(404);
    const post = await page.request.post('/api/now/following', { headers: OWN_PAGE, data: { items: [{ kind: 'place', id: PLACE }] } });
    expect(post.status()).toBe(404);
  });

  test('the rail still says গল্প and has no Now tab', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) >= 1024, 'the rail is a phone’s');
    await page.goto(`/?place=${PLACE}&pane=stories`);
    const rail = page.getByTestId('pane-rail');
    await expect(page.getByTestId('rail-stories')).toContainText('গল্প');
    await expect(rail.getByText('এখন')).toHaveCount(0);
  });

  test('the map has no Feed button and its feed address no first page from the server (C5)', async ({ page }) => {
    const html = await (await page.request.get(`/?place=${PLACE}&pane=stories`)).text();
    expect(html).not.toContain('data-now-first');
    expect(html).not.toContain('sheet-feed-link');
    await page.goto(`/?place=${PLACE}`);
    await expect(page.getByTestId('sheet-feed-link')).toHaveCount(0);
  });

  for (const path of PAGES) {
    test(`${path} has its old header and, for an office, no Follow button`, async ({ page }) => {
      await page.goto(path);
      await expect(page.locator('h1').first()).toBeVisible();
      await expect(page.getByTestId('page-header')).toHaveCount(0);
      if (path.startsWith('/office/')) {
        await page.waitForLoadState('load');
        await expect(page.getByTestId('follow-button')).toHaveCount(0);
      }
    });
  }
});
