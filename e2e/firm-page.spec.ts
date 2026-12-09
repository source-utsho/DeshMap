import type { Locator } from '@playwright/test';
import { expect, fullPageScreenshot, PRODUCTION, SCREENSHOTS, test } from './fixtures';

// The firm page (docs/SPEC.md §5) on real data. Firm ids are e-GP tenderer ids, stable across
// rebuilds: 1000505 is a firm of a name on the e-GP debarment list (matched by name and district,
// in force until 2030) with a dominant-firm note; 1024107 is a busy firm not on the list.

const LISTED = '/firm/1000505';
const NOT_LISTED = '/firm/1024107';

function readNumber(text: string | null): number {
  return Number((text ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[^0-9]/g, ''));
}

async function contractsStat(page: import('@playwright/test').Page): Promise<number> {
  return readNumber(await page.getByTestId('firm-key-numbers').locator('.num').first().textContent());
}

async function sum(rows: Locator, cell: string): Promise<number> {
  return (await rows.locator(cell).allTextContents()).map(readNumber).reduce((a, b) => a + b, 0);
}

test.describe('firm page', () => {
  test('says how a firm of this name stands on the debarment list, with its source', async ({ page }) => {
    await page.goto(LISTED);
    const debar = page.getByTestId('debarment');
    await expect(debar).toHaveAttribute('data-status', 'debarred');
    await expect(debar).toContainText('এই নামের একটি প্রতিষ্ঠান');
    await expect(debar).toContainText('ঠিকানার জেলাও মিলেছে');
    await expect(debar.getByRole('link', { name: /নিষিদ্ধ তালিকা দেখুন/ })).toHaveAttribute('href', /^https:\/\/www\.eprocure\.gov\.bd\/.*DebarmentRpt/);
    await debar.getByText(/তালিকার সব উল্লেখ/).click();
    expect(await debar.locator('ol > li').count()).toBeGreaterThanOrEqual(1);
    await expect(debar.locator('ol > li').first()).toContainText('এখন বলবৎ');

    await page.goto(NOT_LISTED);
    await expect(page.getByTestId('debarment')).toHaveAttribute('data-status', 'none');
  });

  test('its contracts add up: by stage, by district, by year', async ({ page }) => {
    await page.goto(NOT_LISTED);
    const total = await contractsStat(page);
    expect(total).toBeGreaterThan(100);
    expect(await sum(page.locator('[data-testid=stage-breakdown] li'), '.num:not(.text-muted)')).toBe(total);

    const chart = page.getByTestId('year-chart');
    await chart.getByText('সংখ্যাগুলো সারণিতে দেখুন').click();
    expect(await sum(chart.locator('table tbody tr'), 'td:first-of-type')).toBe(total);

    // The map shades the districts it works in; the list leads to their pages.
    const map = page.getByTestId('district-map');
    await expect(map.locator('path[data-place]')).toHaveCount(64);
    expect(await map.locator('path[data-place][fill^="color-mix"], path[data-place][fill="var(--accent)"]').count()).toBeGreaterThan(0);
    const firstDistrict = page.getByTestId('district-list').locator('li').first().getByRole('link');
    await firstDistrict.click();
    await expect(page.getByTestId('place-page')).toHaveAttribute('data-tier', 'district');
  });

  test('offices it works for, the dominant-firm note in context, and its works', async ({ page }) => {
    await page.goto(LISTED);
    const notes = page.getByTestId('dominant-notes');
    await expect(notes.locator('[data-indicator=dominant_firm]').first()).toBeVisible();
    await notes.getByText('এটি কীভাবে হিসাব করা হয়').first().click();
    await expect(notes.getByText('কোনো অনিয়মের প্রমাণ নয়').first()).toBeVisible();
    const source = notes.locator('a[href^="/w/C-"]').first();
    await expect(source).toBeVisible();

    const works = page.locator('#works [data-testid=work-card]');
    await expect(works.first()).toBeVisible();
    await expect(works.first()).toContainText('Rupali');

    await page.getByTestId('firm-offices').locator('li').first().getByRole('link').click();
    await expect(page.getByTestId('office-page')).toBeVisible();
  });

  test('English, Open Graph tags, and a 404 for an unknown firm', async ({ page, allowProblems }) => {
    await page.goto(`${NOT_LISTED}?lang=en`);
    await expect(page.getByText('Contractor', { exact: true })).toBeVisible();
    await expect(page.getByTestId('debarment')).toContainText('This name was not found on the e-GP debarment list.');
    await expect(page.locator('#stages')).toContainText('Where its contracts stand');
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'profile');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/api\/card\/firm\/\d+\?lang=en$/);
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', /government contracts worth Tk/);
    allowProblems.value = true;
    expect((await page.goto('/firm/999999999999'))?.status()).toBe(404);
  });

  test('a phone page does not scroll sideways', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'phone only');
    for (const path of [LISTED, NOT_LISTED]) {
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), path).toBe(true);
    }
  });
});

test.describe('screenshots', () => {
  test('firm pages, both languages and themes', async ({ page }, testInfo) => {
    test.slow();
    const device = testInfo.project.name;
    for (const lang of ['bn', 'en'] as const) {
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(`${LISTED}?lang=${lang}`);
        await page.evaluate(() => document.fonts.ready);
        const name = `firm-${lang}-${scheme}-${device}${PRODUCTION ? '-prod' : ''}`;
        await page.screenshot({ path: `${SCREENSHOTS}/${name}.png` });
        await page.locator('#works').evaluate((el) => el.remove());
        await fullPageScreenshot(page, `${SCREENSHOTS}/${name}-full.png`);
      }
    }
  });
});
