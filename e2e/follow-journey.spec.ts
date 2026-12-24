import type { Page } from '@playwright/test';
import { expect, OWN_PAGE, SCREENSHOTS, test } from './fixtures';

// docs/SPEC.md §9: follow a place, a work and a firm from their pages; /following lists them with
// what is new since the last visit; the list lives on the device.

const KAPASIA = '/place/gazipur-kapasia';
const STORE = 'dm-follow-v1';

async function follow(page: Page) {
  const button = page.getByTestId('follow-button');
  await expect(button).toHaveAttribute('data-ready', '');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  return button;
}

/** A work under way in Kapasia (it has a firm), opened from the place's feed. */
async function openWorkWithFirm(page: Page): Promise<string> {
  await page.goto(KAPASIA);
  const cards = page.locator('[data-section=under_way] [data-testid=work-card] a');
  await expect(cards.first()).toBeVisible();
  const href = (await cards.first().getAttribute('href'))!;
  await page.goto(href);
  await expect(page.getByTestId('work-page')).toBeVisible();
  return href;
}

function suffix(name: string): string {
  return name === 'phone' ? 'phone' : 'desktop';
}

/** The data spells য় two ways (precomposed and with a nukta): compare normalised text. */
async function expectText(locator: import('@playwright/test').Locator, text: string) {
  await expect.poll(async () => ((await locator.textContent()) ?? '').normalize('NFC')).toContain(text.normalize('NFC'));
}

test.describe('following', () => {
  test('follow a place, a work and its firm; /following lists them; unfollow from there', async ({ page }, info) => {
    test.slow();
    await page.goto(KAPASIA);
    await expect(page.getByTestId('following-link')).toHaveCount(0);
    const button = await follow(page);
    await expect(button).toHaveText('অনুসরণ করছেন');
    await expect(page.getByRole('status').filter({ hasText: 'এই ডিভাইসে রাখা হলো' })).toBeVisible();
    // The way to /following appears with the first follow, with the count.
    await expect(page.getByTestId('following-link')).toHaveAttribute('aria-label', 'যা অনুসরণ করছেন: ১টি');

    await openWorkWithFirm(page);
    await follow(page);
    const firmHref = await page.locator('a[href^="/firm/"]').first().getAttribute('href');
    expect(firmHref).toBeTruthy();
    await page.goto(firmHref!);
    await follow(page);
    await expect(page.getByTestId('following-link')).toHaveAttribute('aria-label', 'যা অনুসরণ করছেন: ৩টি');

    // Kept on the device, nowhere else.
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), STORE);
    expect(stored.items.map((i: { kind: string }) => i.kind)).toEqual(['firm', 'work', 'place']);
    expect(stored.sync).toBe(false);

    await page.getByTestId('following-link').click();
    await expect(page).toHaveURL(/\/following$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('যা অনুসরণ করছেন');
    const view = page.getByTestId('following');
    await expect(view).toHaveAttribute('data-status', 'ok');
    await expectText(page.getByTestId('followed-place'), 'কাপাসিয়া উপজেলা');
    await expect(page.getByTestId('followed-place')).toContainText(/এখন খোলা টেন্ডার: [০-৯]+টি/);
    await expect(page.getByTestId('followed-work').getByTestId('work-card')).toBeVisible();
    await expect(page.getByTestId('followed-firm')).toContainText(/মোট চুক্তি: [০-৯,]+টি/);
    await expect(page.getByTestId('following-status')).toContainText('শেষবার দেখার পর নতুন কিছু হয়নি।');
    await expect(page.getByTestId('following-status')).toContainText('এই তালিকা শুধু এই ডিভাইসে রাখা আছে।');
    await expect(page.getByTestId('alerts-card')).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SCREENSHOTS}/following-bn-light-${suffix(info.project.name)}.png`, fullPage: true });

    // Unfollow from the list: gone at once, and still gone after a reload.
    await page.getByTestId('followed-work').getByTestId('unfollow').click();
    await expect(page.getByTestId('followed-work')).toHaveCount(0);
    await expect(page.locator('[data-section=work]')).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'ok');
    await expect(page.getByTestId('followed-place')).toHaveCount(1);
    await expect(page.getByTestId('followed-work')).toHaveCount(0);

    // And from the place's own page: the button is a toggle.
    await page.goto(KAPASIA);
    const again = page.getByTestId('follow-button');
    await expect(again).toHaveAttribute('aria-pressed', 'true');
    await again.click();
    await expect(again).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('following-link')).toHaveAttribute('aria-label', 'যা অনুসরণ করছেন: ১টি');
  });

  test('what is new since the last visit: new open tenders, a work that changed stage', async ({ page, baseURL }, info) => {
    test.slow();
    const work = await openWorkWithFirm(page);
    const recordId = decodeURIComponent(work.split('/w/')[1]);
    // Kapasia's open tenders now, as the server sees them.
    const answer = await page.request.post('/api/follow/updates', {
      headers: { origin: new URL(baseURL!).origin },
      data: { items: [{ kind: 'place', id: 'U-166', since: '2020-01-01T00:00:00Z', seen: [] }] },
    });
    expect(answer.status()).toBe(200);
    const open: string[] = (await answer.json()).items[0].ids;
    test.skip(open.length === 0, 'no open tender in Kapasia today');

    // A device that followed both a week ago and, at its last visit, had seen all but the newest
    // tender, and the work at another stage than it is now.
    const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
    await page.evaluate(
      ({ key, open, recordId, weekAgo }) => {
        localStorage.setItem(
          key,
          JSON.stringify({
            v: 1,
            items: [
              { kind: 'place', id: 'U-166', since: weekAgo },
              { kind: 'work', id: recordId, since: weekAgo },
            ],
            seen: {
              'place:U-166': { at: weekAgo, ids: open.slice(1) },
              [`work:${recordId}`]: { at: weekAgo, stage: 'tender_open' },
            },
            sync: false,
            pending: [],
            lastVisit: weekAgo,
          }),
        );
      },
      { key: STORE, open, recordId, weekAgo },
    );
    await page.goto('/following');
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'ok');
    const place = page.getByTestId('followed-place');
    await expect(place).toHaveAttribute('data-new', '');
    await expect(place.getByTestId('news-line')).toHaveText('নতুন১টি নতুন টেন্ডার');
    await expect(place.getByTestId('work-card')).toHaveCount(1);
    await expect(place.getByTestId('work-card').locator('a')).toHaveAttribute('href', `/w/${encodeURIComponent(open[0])}`);
    const workItem = page.getByTestId('followed-work');
    await expect(workItem.getByTestId('news-line')).toContainText('ধাপ বদলেছে: টেন্ডার খোলা থেকে');
    await expect(page.getByTestId('following-status')).toContainText('নতুন: ২টি');
    await expect(page.getByTestId('following-status')).toContainText('শেষবার দেখেছেন ৭ দিন আগে');
    // Items with news come first.
    await page.screenshot({ path: `${SCREENSHOTS}/following-news-bn-${suffix(info.project.name)}.png`, fullPage: true });

    // A reload a moment later still shows what was new; the device now counts it as seen.
    await page.reload();
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'ok');
    await expect(place.getByTestId('news-line')).toHaveText('নতুন১টি নতুন টেন্ডার');
    await expect(workItem.getByTestId('news-line')).toContainText('ধাপ বদলেছে');
    const seen = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).seen['place:U-166'], STORE);
    expect(seen.ids).toEqual(open);
    expect(seen.fresh).toEqual([open[0]]);

    // An hour later it is no longer new.
    await page.evaluate((key) => {
      const s = JSON.parse(localStorage.getItem(key)!);
      for (const v of Object.values(s.seen) as { freshUntil?: string }[]) v.freshUntil = new Date(Date.now() - 1000).toISOString();
      localStorage.setItem(key, JSON.stringify(s));
    }, STORE);
    await page.reload();
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'ok');
    await expect(page.getByTestId('news-line')).toHaveCount(0);
    await expect(page.getByTestId('following-status')).toContainText('শেষবার দেখার পর নতুন কিছু হয়নি।');
  });

  test('in English and in the dark, and empty', async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/following?lang=en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Following');
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'empty');
    await expect(page.getByText('You are not following anything yet.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Find your area on the map' })).toHaveAttribute('href', '/');
    await page.screenshot({ path: `${SCREENSHOTS}/following-empty-en-dark-${suffix(info.project.name)}.png`, fullPage: true });

    await page.goto(KAPASIA);
    const button = await follow(page);
    await expect(button).toHaveText('Following');
    await expect(page.getByTestId('following-link')).toHaveAttribute('aria-label', 'Following: 1 item');
    await page.screenshot({ path: `${SCREENSHOTS}/follow-button-en-dark-${suffix(info.project.name)}.png` });
    await page.goto('/following');
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'ok');
    await expect(page.getByTestId('followed-place')).toContainText('Kapasia Upazila');
    await expect(page.getByTestId('followed-place')).toContainText(/\d+ tenders? open now/);
    await expect(page.getByTestId('following-status')).toContainText('Nothing new since you last looked.');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SCREENSHOTS}/following-en-dark-${suffix(info.project.name)}.png`, fullPage: true });

    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/following?lang=en');
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'ok');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SCREENSHOTS}/following-en-light-${suffix(info.project.name)}.png`, fullPage: true });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/following?lang=bn');
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'ok');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SCREENSHOTS}/following-bn-dark-${suffix(info.project.name)}.png`, fullPage: true });
  });

  test('another tab sees a follow at once', async ({ page, context }) => {
    await page.goto('/following');
    await expect(page.getByTestId('following')).toHaveAttribute('data-status', 'empty');
    const other = await context.newPage();
    await other.goto(KAPASIA);
    await other.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await expect(other.getByTestId('follow-button')).toHaveAttribute('data-ready', '');
    await other.getByTestId('follow-button').click();
    await expectText(page.getByTestId('followed-place'), 'কাপাসিয়া উপজেলা');
    await other.close();
  });

  test('the server refuses what is not a follow, and requests from elsewhere', async ({ page, baseURL }) => {
    test.skip(test.info().project.name === 'phone', 'no layout involved: once is enough');
    await page.goto('/following');
    const origin = new URL(baseURL!).origin;
    const bad = await page.request.post('/api/follow/updates', { headers: { origin }, data: { items: [{ kind: 'place', id: 'DROP TABLE', since: '2026-01-01' }] } });
    expect(bad.status()).toBe(400);
    const foreign = await page.request.post('/api/follow/updates', { headers: { origin: 'https://evil.example' }, data: { items: [] } });
    expect(foreign.status()).toBe(403);
    const ops = await page.request.post('/api/follow', { headers: { origin: 'https://evil.example' }, data: { ops: [{ op: 'add', kind: 'place', id: 'U-166', at: '2026-12-01T00:00:00Z' }] } });
    expect(ops.status()).toBe(403);
    // Reading the server's list creates nothing: a visitor who never turned on alerts has none.
    const list = await page.request.get('/api/follow', { headers: OWN_PAGE });
    expect(await list.json()).toEqual({ items: [], alerts: false, account: false });
    const cookies = await page.context().cookies();
    expect(cookies.some((c) => c.name === 'dm_id')).toBe(false);
  });
});
