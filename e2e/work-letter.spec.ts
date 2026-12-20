import { readFile } from 'node:fs/promises';
import { expect, SCREENSHOTS, test } from './fixtures';

// The letter on the work page (docs/SPEC.md §3 "the letter"): made on the phone from the page's own
// facts, copied, printed or downloaded. What the visitor types never leaves the browser.

const WORK = 'C-520801';
const NAME = 'Letter Tester Ninety';
const ADDRESS = 'House 7, Road 3';

test.describe('letter', () => {
  test('is made on the phone and nothing typed is sent anywhere', async ({ page, context }, testInfo) => {
    test.slow();
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      (window as unknown as { printed: number }).printed = 0;
      window.print = () => {
        (window as unknown as { printed: number }).printed += 1;
      };
    });
    await page.goto(`/w/${WORK}?lang=en`);
    const section = page.getByTestId('letter');
    await expect(section).toBeVisible();
    await expect(page.getByTestId('letter-panel')).toBeHidden();
    await page.getByTestId('letter-open').click();
    await expect(page.getByTestId('letter-private')).toContainText('stays on this phone');

    const sent: string[] = [];
    page.on('request', (request) => sent.push(`${request.url()}\n${request.postData() ?? ''}`));

    const letter = page.getByTestId('letter-text');
    await expect(letter).toContainText('Subject: A question about the government work');
    await expect(letter).toContainText('Contract number: e-Tender/PEDP4/GZP/KAP/2019-20/W2.00996');
    await expect(letter).toContainText(`/w/${WORK}?lang=en`);
    await expect(letter).toContainText('Name: ..............................');

    await page.getByTestId('letter-name').fill(NAME);
    await page.getByTestId('letter-address').fill(ADDRESS);
    await page.getByTestId('letter-more').fill('When will the classroom open?');
    await expect(letter).toContainText(`Name: ${NAME}`);
    await expect(letter).toContainText(`Address: ${ADDRESS}`);
    await expect(letter).toContainText('My question:\nWhen will the classroom open?');

    await page.getByTestId('letter-kind-rti').click();
    await expect(letter).toContainText('Form "Ka"');
    await expect(letter).toContainText(`1. Applicant’s name: ${NAME}`);
    await page.getByTestId('letter-way-email').click();
    await expect(letter).toContainText('fax / CD or another way): E-mail');
    await expect(letter).toContainText('(1) A copy of the contract and its bill of quantities');

    // The page is no wider than the phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    if (testInfo.project.name === 'phone') await section.screenshot({ path: `${SCREENSHOTS}/letter-rti-phone.png` });

    await page.getByTestId('letter-copy').click();
    await expect(page.getByRole('status').filter({ hasText: 'Letter copied' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(`1. Applicant’s name: ${NAME}`);

    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('letter-download').click()]);
    expect(download.suggestedFilename()).toBe(`deshmap-rti-${WORK}.txt`);
    const file = await readFile((await download.path())!, 'utf8');
    expect(file.startsWith('Form "Ka"')).toBe(true);
    expect(file).toContain(NAME);

    await page.getByTestId('letter-print').click();
    expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByTestId('work-page')).toBeHidden();
    await expect(page.locator('[data-letter-print]')).toBeVisible();
    await expect(page.locator('[data-letter-print]')).toContainText(NAME);
    await page.emulateMedia({ media: 'screen' });

    const leaked = sent.filter((r) => r.includes(NAME) || r.includes(encodeURIComponent(NAME)) || r.includes(ADDRESS) || r.includes(encodeURIComponent(ADDRESS)));
    expect(leaked, 'requests carrying what the visitor typed').toEqual([]);
  });

  test('is Bangla by default', async ({ page }) => {
    await page.goto(`/w/${WORK}`);
    await page.getByTestId('letter-open').click();
    const letter = page.getByTestId('letter-text');
    await expect(letter).toContainText('বিষয়: সরকারি কাজ');
    await expect(letter).toContainText('মূল্য: ৳ ৬২.৮ লাখ');
    await page.getByTestId('letter-kind-rti').click();
    await expect(letter).toContainText('ফরম "ক"');
    await expect(letter).toContainText('১। আবেদনকারীর নাম');
    await expect(letter).not.toContainText('?lang=en');
  });
});
