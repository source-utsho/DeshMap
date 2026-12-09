import { expect, fullPageScreenshot, SCREENSHOTS, test } from './fixtures';

const SECTIONS = ['colour', 'type', 'buttons', 'stage', 'precision', 'work-types', 'money', 'dates', 'numbers', 'breadcrumb', 'stats', 'compare', 'cards', 'feed', 'skeleton', 'timeline', 'indicator', 'slots', 'empty', 'toast', 'offline', 'sheet', 'mark'];

test.describe('styleguide', () => {
  test('shows every component', async ({ page }) => {
    await page.goto('/styleguide');
    for (const id of SECTIONS) await expect(page.locator(`#${id}`), id).toBeVisible();

    await expect(page.locator('#stage [data-stage]')).toHaveCount(16);
    await expect(page.locator('#precision [data-precision]')).toHaveCount(6);
    await expect(page.locator('#precision')).toContainText('এই ইউনিয়নের কোথাও');
    await expect(page.locator('#work-types li')).toHaveCount(17);
    await expect(page.locator('#cards article')).toHaveCount(5);
    await expect(page.locator('#timeline li[data-missing]')).toContainText('প্রকাশিত নয়');
    await expect(page.locator('#indicator [data-indicator]')).toHaveCount(4);
    await expect(page.locator('#money')).toContainText('টাকার অঙ্ক প্রকাশিত নয়');
    await expect(page.locator('#feed [data-section]')).toHaveCount(3);
    await expect(page.locator('#feed [data-section=also_district]')).toContainText('এ ছাড়া গাজীপুর জেলার কোথাও');
    await expect(page.locator('#slots [data-testid=indicator-list] [data-indicator]')).toHaveCount(2);
    await expect(page.locator('#slots')).toContainText('চুক্তির মূল্য ৳ ২.৯ কোটি, আনুমানিক খরচ ছিল ৳ ২.৩ কোটি — ২৬% বেশি।');
  });

  test('indicator notes open to the rule and the reminder that they are not accusations', async ({ page }) => {
    await page.goto('/styleguide');
    const note = page.locator('#indicator [data-indicator=single_bidder]');
    await expect(note.getByText('কোনো অনিয়মের প্রমাণ নয়')).toBeHidden();
    await note.getByText('এটি কীভাবে হিসাব করা হয়').click();
    await expect(note.getByText('এটি প্রকাশিত তথ্য থেকে পাওয়া একটি তথ্য, কোনো অনিয়মের প্রমাণ নয়।')).toBeVisible();
    await expect(note.getByRole('link', { name: 'সরকারি পাতায় দেখুন' })).toBeVisible();
  });

  test('toast appears, is announced, and can be dismissed', async ({ page }) => {
    await page.goto('/styleguide');
    await page.getByTestId('toast-demo').click();
    const live = page.locator('[aria-live=polite]');
    await expect(live).toContainText('স্তর ও বাছাইয়ের সুবিধা শিগগিরই চালু হবে।');
    await live.getByRole('button', { name: 'বার্তা সরান' }).click();
    await expect(live).toBeEmpty();
  });

  test('the framed sheet works as a sheet at any width', async ({ page }) => {
    await page.goto('/styleguide');
    const sheet = page.locator('#sheet [data-testid=sheet]');
    await sheet.scrollIntoViewIfNeeded();
    await expect(sheet).toHaveAttribute('data-stop', 'half');
    await page.locator('#sheet').getByRole('slider').focus();
    await page.keyboard.press('ArrowUp');
    await expect(sheet).toHaveAttribute('data-stop', 'full');
    await page.keyboard.press('Home');
    await expect(sheet).toHaveAttribute('data-stop', 'peek');
    await page.locator('#sheet').getByRole('button', { name: 'অর্ধেক' }).click();
    await expect(sheet).toHaveAttribute('data-stop', 'half');
  });

  test('shows the offline notice in both its forms', async ({ page }) => {
    await page.goto('/styleguide');
    const notices = page.locator('#offline [data-testid=offline-banner]');
    await expect(notices).toHaveCount(2);
    await expect(notices.first()).toHaveText('ইন্টারনেট নেই — সংরক্ষিত তথ্য দেখানো হচ্ছে');
    await expect(notices.last()).toHaveText('ইন্টারনেট নেই');
  });
});

test.describe('styleguide screenshots', () => {
  test('screenshots in both languages and themes', async ({ page }, testInfo) => {
    test.slow();
    const suffix = testInfo.project.name === 'phone' ? 'phone' : 'desktop';
    for (const lang of ['bn', 'en'] as const) {
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(`/styleguide?lang=${lang}`);
        await page.evaluate(() => document.fonts.ready);
        await fullPageScreenshot(page, `${SCREENSHOTS}/styleguide-${lang}-${scheme}-${suffix}.png`);
      }
    }
  });
});
