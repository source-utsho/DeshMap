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
