import { testIp } from '../src/lib/contrib/testing/e2e';
import { expect, OWN_PAGE, test } from './fixtures';

// The Now feed's addresses with the switch on (card C1; run with E2E_NET1=1, playwright.config.ts).
// What is in the feed is tested against the record in src/lib/data/now.int.test.ts; this file tests
// the doors: limits, caching, cursors that end, same-origin, forged tokens.

const PLACE = 'U-166'; // Kapasia upazila

/**
 * A POST from one of the site's pages, by Sec-Fetch-Site (what a browser sends on every fetch),
 * so it holds whatever origin the test server is configured with.
 */
const fromPage = (ip: string) => ({ ...OWN_PAGE, 'x-real-ip': ip });

/** With posts on (E2E_POSTS=on) a member must find what they just posted, so no answer is kept: network step 3, card 12. */
const CACHE = process.env.E2E_POSTS === 'on' ? 'private, no-store' : 'private, max-age=60';

interface Page {
  items: { type: string; key: string }[];
  nextCursor: string | null;
  ended?: true;
}

// Nobody needs these on two screen sizes: one is enough.
test.skip(({ viewport }) => (viewport?.width ?? 0) >= 1024, 'API tests run once, on the phone project');

test.describe('GET /api/now', () => {
  test('a page holds at most 50 items, is private for a minute, and answers only DeshMap’s pages', async ({ page }) => {
    const ip = testIp();
    const answer = await page.request.get(`/api/now?place=${PLACE}`, { headers: { ...OWN_PAGE, 'x-real-ip': ip } });
    expect(answer.status()).toBe(200);
    expect(answer.headers()['cache-control']).toBe(CACHE);
    const body = (await answer.json()) as Page & { place: { placeId: string }; reach: string };
    expect(body.items.length).toBeLessThanOrEqual(50);
    expect(body.place.placeId).toBe(PLACE);
    expect(body.reach).toBe('upazila');

    const outside = await page.request.get(`/api/now?place=${PLACE}`, { headers: { 'x-real-ip': ip } });
    expect(outside.status()).toBe(403);
    const bad = await page.request.get('/api/now?place=DROP%20TABLE', { headers: { ...OWN_PAGE, 'x-real-ip': ip } });
    expect(bad.status()).toBe(400);
    const unknown = await page.request.get('/api/now?place=U-0', { headers: { ...OWN_PAGE, 'x-real-ip': ip } });
    expect(unknown.status()).toBe(404);
  });

  test('a list ends: the country walked to its depth limit says so', async ({ page }) => {
    test.setTimeout(180_000);
    const headers = { ...OWN_PAGE, 'x-real-ip': testIp() };
    let cursor: string | null = null;
    let last: Page | null = null;
    const keys = new Set<string>();
    let pages = 0;
    do {
      const query: string = `/api/now?place=BD&reach=country${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const answer = await page.request.get(query, { headers });
      expect(answer.status()).toBe(200);
      last = (await answer.json()) as Page;
      for (const item of last.items) {
        expect(keys.has(item.key), `repeated ${item.key}`).toBe(false);
        keys.add(item.key);
      }
      cursor = last.nextCursor;
      pages++;
    } while (cursor && pages < 20);
    expect(pages).toBeLessThanOrEqual(10);
    // The country has more than ten pages of events in 30 days, so the walk stops at the limit.
    expect(last!.ended).toBe(true);
  });

  test('a forged fold or cursor finds nothing', async ({ page }) => {
    const headers = { ...OWN_PAGE, 'x-real-ip': testIp() };
    expect((await page.request.get('/api/now?fold=AAAAAAAAAAAA', { headers })).status()).toBe(404);
    const forged = await page.request.get(`/api/now?place=${PLACE}&cursor=AAAAAAAAAAAA`, { headers });
    expect(forged.status()).toBe(200);
    expect(((await forged.json()) as Page).items).toEqual([]);
  });

  test('more than 200 in ten minutes from one address is refused', async ({ page }) => {
    test.setTimeout(180_000);
    const headers = { ...OWN_PAGE, 'x-real-ip': testIp() };
    const statuses: number[] = [];
    for (let i = 0; i < 201; i += 25) {
      const batch = Array.from({ length: Math.min(25, 201 - i) }, () => page.request.get('/api/now?place=U-0', { headers }).then((r) => r.status()));
      statuses.push(...(await Promise.all(batch)));
    }
    expect(statuses.filter((s) => s === 404)).toHaveLength(200);
    expect(statuses.filter((s) => s === 429)).toHaveLength(1);
  });
});

test.describe('POST /api/now/following', () => {
  test('reads the list it is sent, is never cached, and refuses other sites', async ({ page }) => {
    const ip = testIp();
    const answer = await page.request.post('/api/now/following', { headers: fromPage(ip), data: { items: [{ kind: 'place', id: PLACE }], older: true } });
    expect(answer.status()).toBe(200);
    expect(answer.headers()['cache-control']).toBe('private, no-store');
    const body = (await answer.json()) as Page & { older: boolean };
    expect(body.items.length).toBeLessThanOrEqual(50);
    expect(body.older).toBe(true);

    const foreign = await page.request.post('/api/now/following', { headers: { origin: 'https://evil.example', 'x-real-ip': ip }, data: { items: [] } });
    expect(foreign.status()).toBe(403);
    const bad = await page.request.post('/api/now/following', { headers: fromPage(ip), data: { items: [{ kind: 'place', id: 'DROP TABLE' }] } });
    expect(bad.status()).toBe(400);
    const forged = await page.request.post('/api/now/following', { headers: fromPage(ip), data: { items: [{ kind: 'place', id: PLACE }], fold: 'AAAAAAAAAAAA' } });
    expect(forged.status()).toBe(404);
  });

  test('more than 120 in ten minutes from one address is refused', async ({ page }) => {
    test.setTimeout(180_000);
    const headers = fromPage(testIp());
    const statuses: number[] = [];
    for (let i = 0; i < 121; i += 25) {
      const batch = Array.from({ length: Math.min(25, 121 - i) }, () => page.request.post('/api/now/following', { headers, data: { items: [] } }).then((r) => r.status()));
      statuses.push(...(await Promise.all(batch)));
    }
    expect(statuses.filter((s) => s === 200)).toHaveLength(120);
    expect(statuses.filter((s) => s === 429)).toHaveLength(1);
  });
});
