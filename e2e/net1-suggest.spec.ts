import type { Page } from '@playwright/test';
import { testIp } from '../src/lib/contrib/testing/e2e';
import { expect, mapReady, OWN_PAGE, test } from './fixtures';

// Pages to follow (docs/specs/network-1-pages-feed/SPEC.md A20–A22, card C6), with the switch on
// (E2E_NET1=1). Which pages and in what order is tested against the record in
// src/lib/data/suggest.int.test.ts; this file tests the row, the tap, "See all" and the address.

const PLACE = 'U-166'; // Kapasia upazila
const STORE = 'dm-follow-v1';
const nfc = (s: string) => s.normalize('NFC');

test.skip(({ viewport }) => (viewport?.width ?? 0) >= 1024, 'the phone screen is the one checked');

async function follow(page: Page, items: { kind: string; id: string }[]) {
  await page.goto('/');
  const since = new Date(Date.now() - 86_400_000).toISOString();
  await page.evaluate(
    ({ key, items, since }) => {
      localStorage.setItem(key, JSON.stringify({ v: 1, items: items.map((i) => ({ ...i, since })), seen: {}, sync: false, pending: [], lastVisit: since }));
    },
    { key: STORE, items, since },
  );
}

async function followedKeys(page: Page): Promise<string[]> {
  return page.evaluate((key) => {
    const raw = JSON.parse(localStorage.getItem(key) ?? '{"items":[]}') as { items: { kind: string; id: string }[] };
    return raw.items.map((i) => `${i.kind}:${i.id}`);
  }, STORE);
}

async function openFeed(page: Page, lang: 'bn' | 'en' = 'en') {
  await page.goto(`/?lang=${lang}&place=${PLACE}`);
  await mapReady(page);
  await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
  await page.getByTestId('rail-stories').click();
  await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await expect(page.getByTestId('suggest-card').first()).toBeVisible({ timeout: 30_000 });
}

const top = async (page: Page, testId: string, n = 0) => (await page.getByTestId(testId).nth(n).boundingBox())!.y;

test.describe('GET /api/now/suggest', () => {
  test('answers only what the row and See all show, privately, and only DeshMap’s pages', async ({ page }) => {
    const headers = { ...OWN_PAGE, 'x-real-ip': testIp() };
    const res = await page.request.get(`/api/now/suggest?place=${PLACE}`, { headers });
    expect(res.status()).toBe(200);
    expect(res.headers()['cache-control']).toBe('private, max-age=300');
    const body = (await res.json()) as Record<string, unknown> & { places: { nWorks: number }[]; offices: { nWorks: number }[]; firms: { nContracts: number }[]; works: { valueTaka: string }[] };
    expect(Object.keys(body).sort()).toEqual(['area', 'firms', 'offices', 'placeId', 'places', 'works']);
    expect(body.places.length).toBeLessThanOrEqual(2);
    for (const list of [body.offices, body.firms, body.works]) expect(list.length).toBeLessThanOrEqual(6);
    // Every reason is a number from the record; nothing counts people.
    expect(body.offices.every((o) => o.nWorks > 0) && body.firms.every((f) => f.nContracts > 0) && body.works.every((w) => Number(w.valueTaka) > 0)).toBe(true);
    expect(JSON.stringify(body)).not.toMatch(/follower|popular|trending/i);

    expect((await page.request.get(`/api/now/suggest?place=${PLACE}`, { headers: { 'x-real-ip': testIp() } })).status()).toBe(403);
    expect((await page.request.get('/api/now/suggest?place=DROP%20TABLE', { headers })).status()).toBe(400);
    expect((await page.request.get(`/api/now/suggest?place=${PLACE}&limit=500`, { headers })).status()).toBe(400);
    expect((await page.request.get('/api/now/suggest?place=U-0', { headers })).status()).toBe(404);
  });
});

test.describe('Pages to follow in the Now feed', () => {
  test('nothing followed: the row is at the top, six pages, each with a reason in numbers', async ({ page }) => {
    await openFeed(page);
    const row = page.getByTestId('suggest-row');
    await expect(row).toBeVisible();
    await expect(row.getByTestId('suggest-card')).toHaveCount(6);
    if ((await page.getByTestId('now-item').count()) > 0) expect(await top(page, 'suggest-row')).toBeLessThan(await top(page, 'now-item'));
    for (const why of await row.getByTestId('suggest-why').allTextContents()) expect(why).toMatch(/[0-9০-৯]/);
    await expect(row.getByText(/popular|trending|follower/i)).toHaveCount(0);
  });

  test('something followed: the row comes after the second item, without what is followed', async ({ page }) => {
    await follow(page, [{ kind: 'place', id: PLACE }]);
    await openFeed(page);
    const items = page.getByTestId('now-item');
    test.skip((await items.count()) < 2, 'Kapasia has fewer than two items today');
    const rowY = await top(page, 'suggest-row');
    expect(rowY).toBeGreaterThan(await top(page, 'now-item', 1));
    if ((await items.count()) > 2) expect(rowY).toBeLessThan(await top(page, 'now-item', 2));
    await expect(page.locator(`[data-testid=suggest-card][data-key="place:${PLACE}"]`)).toHaveCount(0);
  });

  test('one tap follows a page and the next suggestion takes its place', async ({ page }) => {
    await openFeed(page);
    const cards = page.getByTestId('suggest-row').getByTestId('suggest-card');
    await expect(cards).toHaveCount(6);
    const before = await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-key')));
    await cards.nth(1).getByTestId('follow-button').click();
    await expect(cards.nth(1)).not.toHaveAttribute('data-key', before[1]!);
    await expect(cards).toHaveCount(6);
    const after = await cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-key')));
    // The others keep their places; the followed page is gone and is in the device's list.
    expect(after.filter((_, i) => i !== 1)).toEqual(before.filter((_, i) => i !== 1));
    expect(after).not.toContain(before[1]);
    expect(await followedKeys(page)).toContain(before[1]);
  });

  for (const lang of ['bn', 'en'] as const) {
    test(`See all lists Places, Offices, Firms, Works (${lang})`, async ({ page }) => {
      await openFeed(page, lang);
      await page.getByTestId('suggest-all-open').click();
      const all = page.getByTestId('suggest-all');
      await expect(all).toBeVisible();
      const kinds = await all.getByTestId('suggest-group').evaluateAll((els) => els.map((e) => e.getAttribute('data-kind')));
      expect(kinds.length).toBeGreaterThanOrEqual(3);
      const ORDER = ['place', 'office', 'firm', 'work'];
      expect(kinds).toEqual(ORDER.filter((k) => kinds.includes(k)));
      const headings = (await all.getByTestId('suggest-group').locator('h3').allTextContents()).map(nfc);
      const WORDS = lang === 'bn' ? ['জায়গা', 'দপ্তর', 'ঠিকাদার', 'চলমান কাজ'] : ['Places', 'Offices', 'Firms', 'Works under way'];
      expect(headings).toEqual(kinds.map((k) => nfc(WORDS[ORDER.indexOf(k!)]!)));
      await all.getByTestId('suggest-all-close').click();
      await expect(all).toBeHidden();
    });
  }
});

// The row and "See all" stay where the finger is (A22; card C6's review, fixed on the step branch).
test.describe('Pages to follow stays put while it is used', () => {
  test('a Follow leaves the row where it is, also the first one', async ({ page }) => {
    await openFeed(page);
    const rowY = await top(page, 'suggest-row');
    const cards = page.getByTestId('suggest-row').getByTestId('suggest-card');
    const before = await cards.nth(0).getAttribute('data-key');
    await cards.nth(0).getByTestId('follow-button').click();
    await expect(cards.nth(0)).not.toHaveAttribute('data-key', before!);
    expect(await top(page, 'suggest-row')).toBe(rowY);
    await cards.nth(2).getByTestId('follow-button').click();
    await expect.poll(async () => (await followedKeys(page)).length).toBe(2);
    expect(await top(page, 'suggest-row')).toBe(rowY);
  });

  test('something followed: a Follow leaves the row under the second item', async ({ page }) => {
    await follow(page, [{ kind: 'place', id: PLACE }]);
    await openFeed(page);
    test.skip((await page.getByTestId('now-item').count()) < 3, 'Kapasia has fewer than three items today');
    const cards = page.getByTestId('suggest-row').getByTestId('suggest-card');
    await cards.first().scrollIntoViewIfNeeded();
    const place = async () => ({
      row: (await top(page, 'suggest-row')) + (await page.getByTestId('now-view').evaluate((el) => el.scrollTop)),
      above: await page.getByTestId('now-item').evaluateAll((els, y) => els.filter((el) => el.getBoundingClientRect().top < y).length, await top(page, 'suggest-row')),
    });
    const was = await place();
    expect(was.above).toBe(2);
    const before = await cards.nth(0).getAttribute('data-key');
    await cards.nth(0).getByTestId('follow-button').click();
    await expect(cards.nth(0)).not.toHaveAttribute('data-key', before!);
    expect(await place()).toEqual(was);
  });

  test('the list does not move when the row’s pages arrive', async ({ page }) => {
    await page.route('**/api/now/suggest?*', async (route) => {
      await new Promise((done) => setTimeout(done, 1500));
      await route.continue();
    });
    await page.goto(`/?lang=en&place=${PLACE}`);
    await mapReady(page);
    await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
    await page.getByTestId('rail-stories').click();
    await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
    test.skip((await page.getByTestId('now-item').count()) === 0, 'Kapasia has no items today');
    await expect(page.getByTestId('suggest-skeleton')).toBeVisible();
    const waiting = await top(page, 'now-item');
    await expect(page.getByTestId('suggest-card').first()).toBeVisible({ timeout: 30_000 });
    expect(await top(page, 'now-item')).toBe(waiting);
  });

  test('Escape in See all closes it and nothing else; the focus goes back to See all', async ({ page }) => {
    await openFeed(page);
    await page.getByTestId('suggest-all-open').click();
    const all = page.getByTestId('suggest-all');
    await expect(all).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(all).toBeHidden();
    await expect(page.getByTestId('now-view')).toBeVisible();
    await expect(page).toHaveURL(/pane=stories/);
    await expect(page.getByTestId('suggest-all-open')).toBeFocused();
    // The next Escape is the feed's own: back to the map.
    await page.keyboard.press('Escape');
    await expect(page).not.toHaveURL(/pane=stories/);
  });

  test('a Follow inside See all keeps it open, also the first one', async ({ page }) => {
    await openFeed(page);
    await page.getByTestId('suggest-all-open').click();
    const all = page.getByTestId('suggest-all');
    await expect(all).toBeVisible();
    const buttons = all.getByTestId('follow-button');
    const n = await buttons.count();
    await buttons.nth(0).click();
    await expect(buttons.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(all).toBeVisible();
    await buttons.nth(1).click();
    await expect(buttons.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(all).toBeVisible();
    // What was followed in here stays listed, pressed, so a tap can be undone.
    await expect(buttons).toHaveCount(n);
    expect(await followedKeys(page)).toHaveLength(2);
    await all.getByTestId('suggest-all-close').click();
    await expect(all).toBeHidden();
    await expect(page.getByTestId('suggest-all-open')).toBeFocused();
  });

  test('following the last page offered keeps See all open', async ({ page }) => {
    const res = await page.request.get(`/api/now/suggest?place=${PLACE}`, { headers: { ...OWN_PAGE, 'x-real-ip': testIp() } });
    const body = (await res.json()) as Record<'places' | 'offices' | 'firms' | 'works', { kind: string; id: string }[]>;
    const every = [...body.places, ...body.offices, ...body.firms, ...body.works].map((s) => ({ kind: s.kind, id: s.id }));
    test.skip(every.length < 2, 'Kapasia has fewer than two pages to offer today');
    await follow(page, every.slice(1));
    await openFeed(page);
    await expect(page.getByTestId('suggest-row').getByTestId('suggest-card')).toHaveCount(1);
    await page.getByTestId('suggest-all-open').click();
    const all = page.getByTestId('suggest-all');
    await expect(all.getByTestId('follow-button')).toHaveCount(1);
    await all.getByTestId('follow-button').click();
    await expect(all.getByTestId('follow-button')).toHaveAttribute('aria-pressed', 'true');
    await expect(all).toBeVisible();
    await all.getByTestId('suggest-all-close').click();
    await expect(all).toBeHidden();
    await expect(page.getByTestId('now-view')).toBeVisible();
    await expect(page).toHaveURL(/pane=stories/);
  });

  test('Following with nothing followed: the first Follow leaves the row in place and the list comes under it', async ({ page }) => {
    await openFeed(page);
    await page.getByTestId('now-following-chip').click();
    const box = page.getByTestId('now-following-empty');
    await expect(box).toBeVisible();
    const cards = box.getByTestId('suggest-card');
    await expect(cards.first()).toBeVisible();
    const rowY = await top(page, 'suggest-row');
    const before = await cards.nth(0).getAttribute('data-key');
    await cards.nth(0).getByTestId('follow-button').click();
    await expect(cards.nth(0)).not.toHaveAttribute('data-key', before!);
    await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
    await expect(box).toBeVisible();
    expect(await top(page, 'suggest-row')).toBe(rowY);
    await expect(page.getByTestId('now-following-empty-text')).toHaveCount(0);
  });

  test('Following with pages followed: a Follow in the row does not empty the list or jump to the top', async ({ page }) => {
    await follow(page, [{ kind: 'place', id: PLACE }]);
    await openFeed(page);
    await page.getByTestId('now-following-chip').click();
    await expect(page.getByTestId('now-view')).toHaveAttribute('data-mode', 'following');
    await expect(page.getByTestId('now-item').first()).toBeVisible({ timeout: 30_000 });
    const card = page.getByTestId('suggest-row').getByTestId('suggest-card').first();
    await card.scrollIntoViewIfNeeded();
    const scrolled = await page.getByTestId('now-view').evaluate((el) => el.scrollTop);
    test.skip(scrolled === 0, 'the row is on the first screen: nothing to scroll back from');
    const rowY = await top(page, 'suggest-row');
    // Every frame from the tap until the new list is in: the list is never taken away.
    await page.evaluate(() => {
      const w = window as unknown as { __least: number; __stop?: boolean };
      w.__least = Infinity;
      const sample = () => {
        w.__least = Math.min(w.__least, document.querySelectorAll('[data-testid="now-view"] [data-testid="now-item"], [data-testid="now-view"] [data-testid="now-fold"]').length);
        if (!w.__stop) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    const asked = page.waitForResponse((r) => r.url().includes('/api/now/following'));
    await card.getByTestId('follow-button').click();
    await asked;
    await page.waitForTimeout(300);
    const least = await page.evaluate(() => {
      const w = window as unknown as { __least: number; __stop?: boolean };
      w.__stop = true;
      return w.__least;
    });
    expect(least).toBeGreaterThan(0);
    // The new list may be longer or shorter above the row; the row itself stays under the finger.
    expect(Math.abs((await top(page, 'suggest-row')) - rowY)).toBeLessThanOrEqual(1);
    expect(await page.getByTestId('now-view').evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  });
});
