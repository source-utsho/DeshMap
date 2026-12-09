import type { Browser, BrowserContext, Page } from '@playwright/test';
import { adminSignIn, cleanUp, closeE2eDb, e2eDb, identityOf, sameOrigin, sampleWork, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { expect, mapIdle, PREVIEW_KEY, SCREENSHOTS, test } from './fixtures';

// A citizen's three journeys (docs/SPEC.md §8), in both languages on the phone and the desktop:
// a report, a photo set, a pin. Each is sent, waits for a moderator where only its author sees it,
// and appears for everyone once approved. Bangla runs in the light theme, English in the dark one.

const LANGS = ['bn', 'en'] as const;
const opened: BrowserContext[] = [];
const moderators: string[] = [];

// The test's own browser context is closed before afterAll: note its device identity while it is open.
const ownIdentities: (string | null)[] = [];
test.afterEach(async ({ context }) => {
  ownIdentities.push(await identityOf(context).catch(() => null));
});

test.afterAll(async () => {
  const identities = [...ownIdentities];
  for (const c of opened) {
    identities.push(await identityOf(c).catch(() => null));
    await c.close().catch(() => {});
  }
  await cleanUp({ identities, moderators });
  await closeE2eDb();
});

async function setUp(context: BrowserContext, baseURL: string, lang: 'bn' | 'en') {
  opened.push(context);
  await context.addCookies([{ name: 'lang', value: lang, url: baseURL }, ...(lang === 'en' ? [{ name: 'theme', value: 'dark', url: baseURL }] : [])]);
  // Rate limits are per address: each test is its own "visitor".
  await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
}

async function stranger(browser: Browser, baseURL: string, lang: 'bn' | 'en'): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL, locale: 'bn-BD', timezoneId: 'Asia/Dhaka' });
  await context.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
  await setUp(context, baseURL, lang);
  return context;
}

async function approve(browser: Browser, baseURL: string, contributionId: string) {
  const context = await browser.newContext({ baseURL });
  await context.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
  moderators.push(await adminSignIn(context.request, baseURL));
  const response = await context.request.post('/api/admin/moderate', { data: { contributionId, action: 'approve' }, headers: sameOrigin(baseURL, testIp()) });
  expect(response.status()).toBe(200);
  await context.close();
}

async function latestOwn(context: BrowserContext): Promise<string> {
  const identity = await identityOf(context);
  const [row] = await e2eDb()<{ id: string }[]>`select contribution_id::text as id from app.contribution where identity_id = ${identity} order by contribution_id desc limit 1`;
  return row.id;
}

/** A different work for every test, language and project: they run side by side and must not see each other's items. */
const workFor = (test: number, lang: 'bn' | 'en', project: string) => sampleWork(10 + test * 2 + (lang === 'en' ? 1 : 0) + (project === 'phone' ? 20 : 0));

async function shot(page: Page, name: string, project: string, lang: string) {
  // From the top: a full-page capture taken further down draws the sticky bar where the scroll was.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${SCREENSHOTS}/contrib-${name}-${project}-${lang}.png`, fullPage: true });
}

for (const lang of LANGS) {
  test(`a report waits for the moderator, seen by its author only, then by everyone as plain text (${lang})`, async ({ page, context, browser, baseURL }, info) => {
    await setUp(context, baseURL!, lang);
    const { recordId } = await workFor(0, lang, info.project.name);
    const token = Math.random().toString(36).slice(2, 8);
    await page.goto(`/w/${recordId}`);
    await page.getByTestId('contribute-report').click();
    await expect(page).toHaveURL(/\/contribute\/[^?]+\?add=report$/);
    await expect(page.getByTestId('tab-report')).toHaveAttribute('aria-selected', 'true');

    // Nothing chosen yet: the page says what is missing instead of sending.
    await page.getByTestId('contrib-send').click();
    await expect(page.getByText(lang === 'bn' ? 'ওপরের একটি বেছে নিন।' : 'Choose one of the above.')).toBeVisible();
    await page.getByTestId('category-stopped').click();
    const text = `<img src=x onerror="window.__xss=1"> কাজ নভেম্বর থেকে বন্ধ। Work stopped in November. ${token}`;
    await page.getByTestId('report-text').fill(text);
    await expect(page.getByTestId('report-count')).toContainText(lang === 'bn' ? '/ ৫০০' : '/ 500');
    await shot(page, 'report-form', info.project.name, lang);
    await page.getByTestId('contrib-send').click();
    await expect(page.getByTestId('contrib-sent')).toBeVisible();
    await shot(page, 'report-sent', info.project.name, lang);

    // The author sees it waiting, on /me and on the work's page.
    await page.goto('/me');
    const mine = page.getByTestId('contribution').filter({ hasText: token });
    await expect(mine).toHaveAttribute('data-status', 'pending');
    await expect(mine).toContainText('<img src=x');
    await page.goto(`/w/${recordId}`);
    await expect(page.getByTestId('own-pending')).toContainText(token);

    // Nobody else does.
    const other = await stranger(browser, baseURL!, lang);
    const otherPage = await other.newPage();
    await otherPage.goto(`/w/${recordId}`);
    await expect(otherPage.getByTestId('work-page')).toBeVisible();
    await expect(otherPage.getByText(token)).toHaveCount(0);

    // Approved: everyone sees it, as text; the markup in it never became an element.
    await approve(browser, baseURL!, await latestOwn(context));
    await otherPage.reload();
    const report = otherPage.getByTestId('citizen-report').filter({ hasText: token });
    await expect(report).toBeVisible();
    await expect(report).toContainText('<img src=x onerror=');
    await expect(report.locator('img')).toHaveCount(0);
    expect(await otherPage.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    await report.scrollIntoViewIfNeeded();
    await shot(otherPage, 'report-published', info.project.name, lang);
  });

  test(`photos upload one by one with a tag each, wait for review, then show in the gallery (${lang})`, async ({ page, context, browser, baseURL }, info) => {
    await setUp(context, baseURL!, lang);
    const { recordId } = await workFor(1, lang, info.project.name);
    await page.goto(`/contribute/${recordId}?add=photos`);
    await expect(page.getByTestId('tab-photos')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('contrib-send')).toBeDisabled();

    const files = [
      { name: 'site-1.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(1800, 1350, { dateTimeOriginal: '2026:11:28 08:30:00', lat: 24.105, lng: 90.594 }) },
      { name: 'site-2.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(1200, 1600) },
      { name: 'notes.txt', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo at all') },
    ];
    await page.getByTestId('photo-input').setInputFiles(files);
    const picked = page.getByTestId('picked-photo');
    await expect(picked).toHaveCount(2);
    await expect(picked.nth(0)).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
    await expect(picked.nth(1)).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
    // The work is under way, so "during" is preset; the second photo is of the finished part.
    await expect(picked.nth(0).locator('input[value=during]')).toBeChecked();
    await picked.nth(1).locator('label').filter({ has: page.locator('input[value=after]') }).click();
    await expect(picked.nth(1).locator('input[value=after]')).toBeChecked();
    await shot(page, 'photos-form', info.project.name, lang);
    await page.getByTestId('contrib-send').click();
    await expect(page.getByTestId('contrib-sent')).toBeVisible();

    // Waiting: the author's own copies show on /me, served to them alone.
    await page.goto('/me');
    const set = page.getByTestId('contribution').filter({ has: page.locator('img') }).first();
    await expect(set).toHaveAttribute('data-status', 'pending');
    await set.locator('img').first().scrollIntoViewIfNeeded();
    await expect.poll(() => set.locator('img').first().evaluate((img: HTMLImageElement) => (img.complete ? img.naturalWidth : 0)), { timeout: 30_000 }).toBeGreaterThan(0);
    await shot(page, 'me-pending', info.project.name, lang);

    await approve(browser, baseURL!, await latestOwn(context));
    const other = await stranger(browser, baseURL!, lang);
    const otherPage = await other.newPage();
    await otherPage.goto(`/w/${recordId}`);
    const gallery = otherPage.getByTestId('citizen-photos');
    await gallery.scrollIntoViewIfNeeded();
    await expect(gallery.locator('button')).toHaveCount(2);
    // Before, during, after: in the order things happened.
    await expect(gallery.locator('button').first()).toContainText(lang === 'bn' ? 'চলাকালে' : 'During');
    await expect.poll(() => gallery.locator('img').first().evaluate((img: HTMLImageElement) => (img.complete ? img.naturalWidth : 0)), { timeout: 30_000 }).toBeGreaterThan(0);
    await shot(otherPage, 'photos-published', info.project.name, lang);
    await gallery.locator('button').first().click();
    const dialog = otherPage.getByTestId('photo-dialog');
    await expect(dialog).toBeVisible();
    await expect.poll(() => dialog.locator('img').evaluate((img: HTMLImageElement) => (img.complete ? img.naturalWidth : 0)), { timeout: 30_000 }).toBe(1600);
    await expect(dialog).toContainText(lang === 'bn' ? '২৮ নভেম্বর ২০২৬' : '28 November 2026');
    await otherPage.screenshot({ path: `${SCREENSHOTS}/contrib-photo-dialog-${info.project.name}-${lang}.png` });
    await otherPage.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test(`a pin is put down on the map, checked from close up, and becomes a P1 place once approved (${lang})`, async ({ page, context, browser, baseURL }, info) => {
    await setUp(context, baseURL!, lang);
    const { recordId } = await workFor(2, lang, info.project.name);
    await page.goto(`/contribute/${recordId}?add=pin`);
    const map = page.getByTestId('pin-map');
    await expect(map).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
    await mapIdle(page);
    await expect(page.getByTestId('contrib-send')).toBeDisabled();
    const status = page.getByTestId('pin-status');

    if ((page.viewportSize()?.width ?? 0) < 1024) {
      // Phone: tap where the work is (the upazila view is too far out to be exact), then come closer.
      // The send bar sticks to the bottom of the screen: bring the map to the middle first.
      await map.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const box = (await map.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.45);
      await expect(page.getByTestId('pin-marker')).toBeVisible();
      await expect(status).toHaveAttribute('data-exact', 'false');
      await shot(page, 'pin-far', info.project.name, lang);
      await status.getByRole('button').click();
    } else {
      // Desktop: from the device's own location.
      await context.grantPermissions(['geolocation']);
      await context.setGeolocation({ latitude: 24.1047, longitude: 90.5933 });
      await page.getByTestId('pin-locate').click();
    }
    await expect(status).toHaveAttribute('data-exact', 'true', { timeout: 20_000 });
    await mapIdle(page);
    await shot(page, 'pin-placed', info.project.name, lang);
    await page.getByTestId('contrib-send').click();
    await expect(page.getByTestId('contrib-sent')).toBeVisible();

    const id = await latestOwn(context);
    const [sent] = await e2eDb()<{ lng: number; lat: number; zoom: number }[]>`select lng, lat, zoom from app.contribution where contribution_id = ${id}`;
    expect(sent.zoom).toBeGreaterThanOrEqual(15);
    expect(sent.lng).toBeGreaterThan(90.3);
    expect(sent.lng).toBeLessThan(90.8);

    await approve(browser, baseURL!, id);
    const [place] = await e2eDb()<{ precision: number; source: string; upazila_id: string | null }[]>`select precision, source, upazila_id from app.citizen_place where contribution_id = ${id}`;
    expect(place).toMatchObject({ precision: 1, source: 'citizen', upazila_id: 'U-166' });
    await page.goto(`/w/${recordId}`);
    await expect(page.getByTestId('citizen-pin')).toBeVisible();
  });
}
