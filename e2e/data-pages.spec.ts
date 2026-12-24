import { expect, fullPageScreenshot, PRODUCTION, SCREENSHOTS, test } from './fixtures';

// /data ("where this information comes from") and /about, as a visitor reads them: on a 360 px phone
// on slow 4G and on a desktop, in Bangla and English, light and dark. Card ND1: no download, no API.

const SECTIONS = ['sources', 'refresh', 'locations', 'limits', 'reuse'];

test.describe('/data', () => {
  test('says where the information comes from, in Bangla, section by section, with live numbers', async ({ page }) => {
    const response = await page.goto('/data');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('তথ্য কোথা থেকে আসে');
    const sections = await page.locator('[data-section]').evaluateAll((els) => els.map((el) => el.getAttribute('data-section')));
    expect(sections).toEqual(SECTIONS);

    // How precisely works are placed: six levels, shares that add up to the whole.
    const chart = page.getByTestId('precision-chart');
    await expect(chart.locator('[data-precision-row]')).toHaveCount(6);
    const shares = await chart.locator('[data-precision-row] .num.font-bold').allTextContents();
    const toAscii = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
    const total = shares.map((s) => Number(toAscii(s).replace('%', ''))).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(99.6);
    expect(total).toBeLessThan(100.4);
    // Every source is credited with its terms, the ones that ask for a credit by name.
    await expect(page.getByTestId('sources').locator('li')).toHaveCount(21);
    await expect(page.getByTestId('sources')).toContainText('CC BY-IGO');
    await expect(page.getByTestId('sources')).toContainText('ODbL');
    await expect(page.getByTestId('odbl-notice')).toContainText('© OpenStreetMap');
    // Nothing to download, no API, no reuse licence.
    await expect(page.locator('a[href^="/data/download"], a[href*="/api/"]')).toHaveCount(0);
    await expect(page.getByTestId('data-page')).not.toContainText('CC BY 4.0');
    await expect(page.locator('#reuse')).toContainText('কোনো ফাইল বা এপিআই নেই');
  });

  test('the old download address is gone', async ({ page }) => {
    const r = await page.request.get('/data/download');
    expect(r.status()).toBe(404);
  });

  test('the contents lead to each section', async ({ page }, testInfo) => {
    await page.goto('/data');
    const phone = testInfo.project.name === 'phone';
    const nav = phone ? page.getByTestId('data-nav') : page.locator('aside nav');
    await expect(nav).toBeVisible();
    await nav.getByRole('link', { name: 'যা জানা নেই' }).click();
    await expect(page).toHaveURL(/#limits$/);
    await expect(page.locator('#limits-h')).toBeInViewport();
  });

  test('reads fully in English', async ({ page }) => {
    await page.goto('/data?lang=en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Where this information comes from');
    await expect(page.locator('#refresh-h')).toHaveText('How often it is refreshed');
    await expect(page.locator('#reuse')).toContainText('There is no file and no API');
    await expect(page.getByTestId('precision-chart')).toContainText('Somewhere in this upazila');
    // No Bangla left in an English page.
    const bangla = await page.locator('main').evaluate((el) => (el.textContent ?? '').match(/[ঀ-৿]+/g) ?? []);
    expect(bangla).toEqual([]);
  });
});

test.describe('/about', () => {
  test('says what DeshMap is and is not, in both languages', async ({ page }) => {
    await page.goto('/about');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('দেশম্যাপ সম্পর্কে');
    await expect(page.getByTestId('about-is').locator('li')).toHaveCount(4);
    await expect(page.getByTestId('about-is-not')).toContainText('সরকারি ওয়েবসাইট নয়');
    await expect(page.getByTestId('about-is-not')).toContainText('অনিয়মের প্রমাণ নয়');

    await page.goto('/about?lang=en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('About DeshMap');
    await expect(page.getByTestId('about-is-not')).toContainText('Not a government website');
    await expect(page.getByTestId('about-page')).toContainText('never sent to us');
    const bangla = await page.locator('main').evaluate((el) => {
      // The live sample answer is data, in both scripts: only the page's own words are checked.
      const copy = el.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('pre').forEach((pre) => pre.remove());
      return (copy.textContent ?? '').match(/[\u0980-\u09FF]+/g) ?? [];
    });
    expect(bangla).toEqual([]);
  });

  test('leads on to the sources and to corrections', async ({ page }) => {
    await page.goto('/about');
    await page.getByTestId('about-page').getByRole('link', { name: /তথ্য কোথা থেকে আসে/ }).first().click();
    await expect(page).toHaveURL(/\/data$/);
    await expect(page.getByTestId('data-page')).toBeVisible();
    await page.getByTestId('data-page').getByRole('link', { name: /দেশম্যাপ সম্পর্কে/ }).click();
    await expect(page).toHaveURL(/\/about$/);
    await page.getByRole('link', { name: /ভুল চোখে পড়েছে/ }).click();
    await expect(page).toHaveURL(/\/corrections$/);
  });
});

test.describe('layout', () => {
  test('nothing is wider than a phone', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'the 360 px phone');
    for (const path of ['/data', '/data?lang=en', '/about', '/about?lang=en']) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, path).toBe(0);
    }
  });

  test('screenshots: both pages, both languages, both themes', async ({ page }, testInfo) => {
    test.slow();
    const device = testInfo.project.name;
    for (const path of ['/data', '/about']) {
      for (const lang of ['bn', 'en'] as const) {
        for (const scheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          await page.goto(`${path}?lang=${lang}`);
          await page.evaluate(() => document.fonts.ready);
          const name = `${path.slice(1)}-${lang}-${scheme}-${device}${PRODUCTION ? '-prod' : ''}`;
          await page.screenshot({ path: `${SCREENSHOTS}/${name}.png` });
          await fullPageScreenshot(page, `${SCREENSHOTS}/${name}-full.png`);
        }
      }
    }
  });
});
