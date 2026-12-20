import { expect, fullPageScreenshot, PRODUCTION, SCREENSHOTS, test } from './fixtures';

// /data (the open-data guide) and /about, as a visitor reads them: on a 360 px phone on slow 4G and
// on a desktop, in Bangla and English, light and dark.

const SECTIONS = ['download', 'api', 'ocds', 'locations', 'limits', 'licences'];

test.describe('/data', () => {
  test('explains the open data in Bangla, section by section, with live numbers', async ({ page }) => {
    const response = await page.goto('/data');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('খোলা তথ্য');
    const sections = await page.locator('[data-section]').evaluateAll((els) => els.map((el) => el.getAttribute('data-section')));
    expect(sections).toEqual(SECTIONS);

    // Every endpoint of the API is listed.
    await expect(page.getByTestId('endpoints').locator('li')).toHaveCount(10);
    // How precisely works are placed: six levels, shares that add up to the whole.
    const chart = page.getByTestId('precision-chart');
    await expect(chart.locator('[data-precision-row]')).toHaveCount(6);
    const shares = await chart.locator('[data-precision-row] .num.font-bold').allTextContents();
    const toAscii = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
    const total = shares.map((s) => Number(toAscii(s).replace('%', ''))).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(99.6);
    expect(total).toBeLessThan(100.4);
    // The ocid prefix is said to be provisional.
    await expect(page.getByTestId('ocid-note')).toContainText('নিবন্ধিত নয়');
    // Every source is credited with its terms.
    await expect(page.getByTestId('sources').locator('li')).toHaveCount(14);
    await expect(page.getByTestId('sources')).toContainText('CC BY-IGO');
    await expect(page.getByTestId('sources')).toContainText('ODbL');
  });

  test('the sample answer is the API’s real answer', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'the same page on every device');
    await page.goto('/data');
    const details = page.locator('#api details');
    await details.locator('summary').click();
    const text = await details.locator('pre').textContent();
    const sample = JSON.parse(text!) as { items: { id: string }[]; next: string | null };
    expect(Array.isArray(sample.items)).toBe(true);
    if (sample.next) {
      const next = await page.request.get(sample.next.slice(sample.next.indexOf('/api/')));
      expect(next.status()).toBe(200);
    }
  });

  test('the bulk file can be downloaded from the page', async ({ page }) => {
    await page.goto('/data');
    const card = page.getByTestId('bulk-file');
    test.skip((await card.count()) === 0, 'no bulk file has been written on this machine (pnpm export:ocds)');
    const link = page.getByTestId('bulk-download');
    await expect(link).toHaveAttribute('href', '/data/download');
    await expect(link).toContainText('MB');
    await expect(page.getByTestId('bulk-sha256')).toHaveText(/^[0-9a-f]{64}$/);
    // The link leads to the file (followed by request: a real download would be half a gigabyte).
    const head = await page.request.head('/data/download');
    expect(head.status()).toBe(200);
    expect(head.headers()['content-type']).toBe('application/gzip');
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

  test('copies the base address', async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name === 'phone', 'clipboard permissions are a desktop browser feature here');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/data?lang=en');
    const block = page.locator('#api figure').first();
    await block.getByTestId('copy-button').click();
    await expect(block.getByTestId('copy-button')).toContainText('Copied');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/api\/v1$/);
  });

  test('reads fully in English', async ({ page }) => {
    await page.goto('/data?lang=en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open data');
    await expect(page.locator('#ocds-h')).toHaveText('OCDS: the same data in the international standard');
    await expect(page.getByTestId('ocid-note')).toContainText('not registered');
    await expect(page.getByTestId('precision-chart')).toContainText('Somewhere in this upazila');
    // No Bangla left in an English page.
    const bangla = await page.locator('main').evaluate((el) => {
      // The live sample answer is data, in both scripts: only the page's own words are checked.
      const copy = el.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('pre').forEach((pre) => pre.remove());
      return (copy.textContent ?? '').match(/[\u0980-\u09FF]+/g) ?? [];
    });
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

  test('leads on to the open data and to corrections', async ({ page }) => {
    await page.goto('/about');
    await page.getByTestId('about-page').getByRole('link', { name: /খোলা তথ্য/ }).first().click();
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
