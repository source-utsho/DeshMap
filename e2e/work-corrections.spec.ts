import postgres from 'postgres';
import { testIp } from '../src/lib/contrib/testing/e2e';
import { expect, PREVIEW_KEY, PRODUCTION, SCREENSHOTS, test } from './fixtures';

// /corrections: how to ask for a correction or reply to an indicator, and the form that stores the
// request for the moderators (app.correction_request). Requests these tests send carry a marker
// and are deleted afterwards, so the moderation queue never sees them.

const WORK = 'C-520801';
const MARK = '[e2e test — delete]';

test.afterAll(async () => {
  if (!process.env.DATABASE_URL) return;
  const db = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    await db`delete from app.correction_request where message like ${`%${MARK}%`}`;
  } finally {
    await db.end({ timeout: 5 });
  }
});

test.describe('corrections', () => {
  // A made-up address per test: the form allows 10 requests an hour per address
  // (corrections:ip), and repeated runs from 127.0.0.1 would reach it.
  test.beforeEach(async ({ context }) => {
    await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
  });

  test('explains both kinds of mistake and how to reply to an indicator', async ({ page }) => {
    const response = await page.goto('/corrections');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('ভুল জানান বা জবাব দিন');
    for (const name of ['সরকারি রেকর্ডেই ভুল থাকলে', 'দেশম্যাপের ভুল হলে', 'লক্ষ করার মতো তথ্য নিয়ে জবাব', 'ভুল জানানোর ফর্ম']) {
      await expect(page.getByRole('heading', { name })).toBeVisible();
    }
    // Without a work in the address, the record box is offered.
    await expect(page.locator('#correction-record')).toBeVisible();
    await page.goto('/corrections?lang=en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Report a mistake or reply');
    await expect(page.getByRole('heading', { name: 'Replying to a fact worth noticing' })).toBeVisible();
  });

  test('a work page leads to the form about that work, and the request is stored and shown back', async ({ page }) => {
    await page.goto(`/w/${WORK}`);
    await page.getByTestId('correction-entry').getByRole('link').click();
    await expect(page).toHaveURL(new RegExp(`/corrections\\?record=${WORK}$`));
    await expect(page.getByTestId('correction-about').getByTestId('work-card')).toBeVisible();
    await page.getByRole('radio', { name: 'কাজের জায়গা' }).check();
    await page.getByRole('radio', { name: 'এলাকার বাসিন্দা' }).check();
    await page.getByLabel('কী ভুল, আর ঠিকটা কী').fill(`স্কুলটি আসলে পাশের ইউনিয়নে। ${MARK}`);
    await page.getByTestId('correction-submit').click();
    await expect(page.getByTestId('correction-sent')).toBeVisible();
    await expect(page).toHaveURL(/sent=1/);
    // Its author sees it; nobody else is shown it anywhere.
    await expect(page.getByTestId('correction-mine')).toContainText(WORK);
    await expect(page.getByTestId('correction-mine')).toContainText('পড়ার অপেক্ষায়');
  });

  test('an indicator’s reply link arrives with the work and the indicator chosen', async ({ page }) => {
    // C-121956 carries indicators (over the estimate, overdue, one firm's share) on 9 Dec 2026.
    await page.goto('/w/C-121956');
    test.skip((await page.getByTestId('indicator-list').count()) === 0, 'this work has no indicator any more');
    const note = page.getByTestId('indicator-list').locator('[data-indicator]').first();
    const code = (await note.getAttribute('data-indicator'))!;
    const name = (await note.locator('h3').textContent())!;
    await note.locator('summary').click();
    await note.getByTestId('indicator-reply').click();
    await expect(page).toHaveURL(new RegExp(`/corrections\\?record=C-121956&indicator=${code}$`));
    await expect(page.getByTestId('correction-about')).toContainText(name);
    await expect(page.getByRole('radio', { name: 'লক্ষ করার মতো তথ্য' })).toBeChecked();
    await expect(page.locator('input[type=hidden][name=indicator]')).toHaveValue(code);
    // An indicator the work does not have is not named, whatever the link says.
    await page.goto(`/corrections?record=${WORK}&indicator=single_bidder`);
    await expect(page.locator('input[type=hidden][name=indicator]')).toHaveCount(0);
  });

  test('says what is wrong with a request instead of storing it', async ({ page }) => {
    await page.goto('/corrections');
    await page.locator('#correction-record').fill('not-a-record');
    await page.getByLabel('কী ভুল, আর ঠিকটা কী').fill(`এই রেকর্ডটি ভুল জায়গায় দেখানো হয়েছে। ${MARK}`);
    await page.getByTestId('correction-submit').click();
    await expect(page.getByTestId('correction-error')).toContainText('রেকর্ড নম্বরটি চেনা গেল না');
    await expect(page.getByTestId('correction-sent')).toHaveCount(0);
  });

  test('works without JavaScript', async ({ browser, baseURL }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'one browser is enough');
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL, extraHTTPHeaders: { 'x-real-ip': testIp() } });
    try {
      await context.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`);
      const page = await context.newPage();
      await page.goto(`/corrections?record=${WORK}`);
      await page.getByLabel('কী ভুল, আর ঠিকটা কী').fill(`জাভাস্ক্রিপ্ট ছাড়া পাঠানো অনুরোধ। ${MARK}`);
      await page.getByTestId('correction-submit').click();
      await expect(page.getByTestId('correction-sent')).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test('screenshots, both languages and themes', async ({ page }, testInfo) => {
    const device = testInfo.project.name;
    for (const lang of ['bn', 'en'] as const) {
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(`/corrections?record=C-121956&indicator=far_from_estimate&lang=${lang}`);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${SCREENSHOTS}/corrections-${lang}-${scheme}-${device}${PRODUCTION ? '-prod' : ''}.png` });
        await page.locator('#form').scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENSHOTS}/corrections-form-${lang}-${scheme}-${device}.png` });
      }
    }
  });
});
