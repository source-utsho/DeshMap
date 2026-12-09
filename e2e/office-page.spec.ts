import { expect, fullPageScreenshot, PRODUCTION, SCREENSHOTS, test } from './fixtures';

// The office page (docs/SPEC.md §5) on real data. Office ids are a stable hash of organisation and
// office name: 3280778205441099 is Gazipur Road Division (RHD), whose biggest firm holds more than
// half of its contract value in some years.

const OFFICE = '/office/3280778205441099';

function readNumber(text: string | null): number {
  return Number((text ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[^0-9]/g, ''));
}

test.describe('office page', () => {
  test('says who the office is, what it buys and how its works stand', async ({ page }) => {
    await page.goto(OFFICE);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gazipur Road Division');
    await expect(page.getByText('সরকারি ক্রয়কারী অফিস')).toBeVisible();
    const district = page.getByRole('link', { name: 'গাজীপুর জেলা' }).first();
    await expect(district).toHaveAttribute('href', '/place/gazipur');

    const works = readNumber(await page.getByTestId('office-key-numbers').locator('.num').first().textContent());
    const stages = (await page.locator('[data-testid=stage-breakdown] li .num:not(.text-muted)').allTextContents()).map(readNumber);
    expect(stages.reduce((a, b) => a + b, 0)).toBe(works);
    const chart = page.getByTestId('year-chart');
    await chart.getByText('সংখ্যাগুলো সারণিতে দেখুন').click();
    const byYear = (await chart.locator('table tbody tr td:first-of-type').allTextContents()).map(readNumber);
    expect(byYear.reduce((a, b) => a + b, 0)).toBe(works);
  });

  test('the firms it uses most, with the dominant-firm notes beside them', async ({ page }) => {
    await page.goto(OFFICE);
    const firms = page.getByTestId('office-firms').locator('li');
    expect(await firms.count()).toBeGreaterThanOrEqual(5);
    const notes = page.getByTestId('dominant-notes').locator('[data-indicator=dominant_firm]');
    await expect(notes.first()).toContainText('অর্থবছরে এই অফিসের মোট চুক্তিমূল্যের');
    // The note names the firm and links to it; its numbers come from a named contract.
    const firmLink = notes.first().locator('a[href^="/firm/"]');
    await expect(firmLink).toBeVisible();
    await notes.first().getByText('এটি কীভাবে হিসাব করা হয়').click();
    await notes.first().locator('a[href^="/w/C-"]').click();
    await expect(page.getByTestId('work-page')).toBeVisible();
  });

  test('where its works are: the map, the list, the unplaced said apart', async ({ page }) => {
    await page.goto(OFFICE);
    const map = page.getByTestId('district-map');
    await expect(map.locator('path[data-place=D-20]')).toHaveAttribute('fill', 'var(--accent)');
    await expect(page.getByTestId('district-list').locator('li').first()).toContainText('গাজীপুর');
    await expect(page.locator('#works [data-testid=work-card]').first()).toBeVisible();
  });

  test('English and Open Graph tags', async ({ page, allowProblems }) => {
    await page.goto(`${OFFICE}?lang=en`);
    await expect(page.getByText('Government buying office')).toBeVisible();
    await expect(page.locator('#firms')).toContainText('Firms it uses most');
    await expect(page.getByTestId('dominant-notes')).toContainText('of this office’s contract value');
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Gazipur Road Division');
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', /\/office\/3280778205441099$/);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/api\/card\/office\/3280778205441099\?lang=en$/);
    allowProblems.value = true;
    expect((await page.goto('/office/12'))?.status()).toBe(404);
  });
});

test.describe('screenshots', () => {
  test('office page, both languages and themes', async ({ page }, testInfo) => {
    test.slow();
    const device = testInfo.project.name;
    for (const lang of ['bn', 'en'] as const) {
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(`${OFFICE}?lang=${lang}`);
        await page.evaluate(() => document.fonts.ready);
        const name = `office-${lang}-${scheme}-${device}${PRODUCTION ? '-prod' : ''}`;
        await page.screenshot({ path: `${SCREENSHOTS}/${name}.png` });
        await page.locator('#works').evaluate((el) => el.remove());
        await fullPageScreenshot(page, `${SCREENSHOTS}/${name}-full.png`);
      }
    }
  });
});
