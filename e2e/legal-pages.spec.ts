import { expect, fullPageScreenshot, PRODUCTION, SCREENSHOTS, test } from './fixtures';

// /privacy and /terms as a citizen reads them, in Bangla and English, on a 360 px phone and a
// desktop; the links that lead to them (every page's footer, the home sheet, the line under each
// photo and report send button); and the map credit on the pin picker's map.

const WORK = 'C-2721867'; // a work with no place yet: the capture and contribute forms open for it
const PRIVACY_PARTS = ['reading', 'position', 'photos', 'sending', 'device', 'limits', 'follow', 'corrections', 'kept', 'cookies', 'others', 'remove'];
const TERMS_PARTS = ['what', 'check', 'warranty', 'notes', 'data', 'sending', 'licence', 'takedown', 'changes'];

async function banglaIn(page: import('@playwright/test').Page): Promise<string[]> {
  return page.locator('main').evaluate((el) => (el.textContent ?? '').match(/[ঀ-৿]+/g) ?? []);
}

test.describe('/privacy', () => {
  test('says what is kept and for how long, in both languages', async ({ page }) => {
    const response = await page.goto('/privacy');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('গোপনীয়তা');
    await expect(page).toHaveTitle(/গোপনীয়তা/);
    const parts = await page.locator('[data-testid="privacy-page"] section').evaluateAll((els) => els.map((el) => el.id));
    expect(parts).toEqual(PRIVACY_PARTS);
    // Every cookie the site sets, with how long it is kept, in Bangla digits.
    const cookies = page.getByTestId('privacy-cookies');
    await expect(cookies.locator('dt')).toHaveCount(7);
    await expect(cookies).toContainText('dm_id');
    await expect(cookies).toContainText('৪০০ দিন');
    await expect(page.locator('#kept')).toContainText('১৪ দিন');
    await expect(page.getByTestId('legal-checked')).toContainText('২০২৬');

    await page.goto('/privacy?lang=en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy');
    await expect(page.getByTestId('privacy-cookies')).toContainText('180 days');
    await expect(page.locator('#limits')).toContainText('40 a day');
    await expect(page.locator('#position')).toContainText('Also send my exact position');
    expect(await banglaIn(page)).toEqual([]);
  });

  test('leads to the corrections page to ask for something to be deleted', async ({ page }) => {
    await page.goto('/privacy?lang=en');
    await page.locator('#remove').getByRole('link', { name: 'corrections page' }).click();
    await expect(page).toHaveURL(/\/corrections$/);
  });
});

test.describe('/terms', () => {
  test('gives the rules in both languages, with the OpenStreetMap licence', async ({ page }) => {
    const response = await page.goto('/terms');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('ব্যবহারের শর্ত');
    const parts = await page.locator('[data-testid="terms-page"] section').evaluateAll((els) => els.map((el) => el.id));
    expect(parts).toEqual(TERMS_PARTS);
    await expect(page.locator('#notes')).toContainText('অনিয়মের প্রমাণ নয়');

    await page.goto('/terms?lang=en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Terms of use');
    await expect(page.locator('#data')).toContainText('Open Database License (ODbL)');
    await expect(page.locator('#licence')).toContainText('You keep the copyright');
    expect(await banglaIn(page)).toEqual([]);
    await page.locator('#data').getByRole('link', { name: /Where this information comes from/ }).click();
    await expect(page).toHaveURL(/\/data#sources$/);
    await expect(page.getByTestId('odbl-notice')).toContainText('© OpenStreetMap contributors');
  });
});

test.describe('links to them', () => {
  test('every page’s footer and the home sheet', async ({ page }) => {
    await page.goto('/about');
    await page.getByTestId('footer-privacy').click();
    await expect(page).toHaveURL(/\/privacy$/);
    await page.getByTestId('footer-terms').click();
    await expect(page).toHaveURL(/\/terms$/);
    await page.goto('/about');
    await expect(page.getByTestId('about-credits')).toContainText('OpenStreetMap');
    await page.getByTestId('about-privacy').click();
    await expect(page).toHaveURL(/\/privacy$/);
    await page.goto('/');
    await expect(page.getByTestId('home-privacy')).toHaveAttribute('href', '/privacy');
  });

  test('under the send button, before the first photo or report is sent', async ({ page }) => {
    await page.goto(`/capture?work=${WORK}`);
    const note = page.getByTestId('legal-note');
    await expect(note).toBeVisible();
    await expect(page.getByTestId('capture-send')).toBeDisabled();
    await expect(note.getByTestId('legal-terms')).toHaveAttribute('href', '/terms');
    await expect(note.getByTestId('legal-privacy')).toHaveAttribute('href', '/privacy');

    await page.goto(`/contribute/${WORK}?add=report&lang=en`);
    await expect(page.getByTestId('legal-note')).toContainText('By sending, you accept these rules: Terms of use · Privacy');
  });

  test('the pin picker’s map credits OpenStreetMap', async ({ page }) => {
    test.slow();
    await page.goto(`/contribute/${WORK}?add=pin`);
    const map = page.getByTestId('pin-map');
    await expect(map).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
    const credit = map.getByTestId('map-attribution');
    await expect(credit.getByRole('link', { name: '© OpenStreetMap' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
    await expect(credit.getByRole('link', { name: 'অন্য উৎস' })).toHaveAttribute('href', '/data#sources');
    // Inside the map's box, not under it.
    const [box, inner] = await Promise.all([map.boundingBox(), credit.boundingBox()]);
    expect(inner!.y + inner!.height).toBeLessThanOrEqual(box!.y + box!.height);
  });
});

test.describe('layout', () => {
  test('nothing is wider than a phone', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'the 360 px phone');
    for (const path of ['/privacy', '/privacy?lang=en', '/terms', '/terms?lang=en']) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, path).toBe(0);
    }
  });

  test('screenshots: both pages, both languages', async ({ page }, testInfo) => {
    test.slow();
    const device = testInfo.project.name;
    for (const path of ['/privacy', '/terms']) {
      for (const lang of ['bn', 'en'] as const) {
        await page.goto(`${path}?lang=${lang}`);
        await page.evaluate(() => document.fonts.ready);
        const name = `${path.slice(1)}-${lang}-${device}${PRODUCTION ? '-prod' : ''}`;
        await page.screenshot({ path: `${SCREENSHOTS}/${name}.png` });
        await fullPageScreenshot(page, `${SCREENSHOTS}/${name}-full.png`);
      }
    }
  });
});
