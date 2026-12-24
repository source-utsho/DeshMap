import { expect, mapReady, OWN_PAGE, test } from './fixtures';

// Card ND1 (owner, 24 Dec 2026): nobody collects the data from DeshMap. The site's JSON and tiles
// answer its own pages only; a call from another site, or a bare call from a script, is refused.
// The pages, the map and the share card still work. The visitor here holds the preview key, so what
// is refused is refused for the header check, not for the gate.

const DATA_ROUTES = ['/api/feed?firm=1&section=under_way', '/api/tiles/places/6/47/27?lang=bn', '/api/tiles/works/12/3064/1753', '/api/search?q=gazipur', '/api/near/14/12226/7013', '/api/findit?lat=23.9&lng=90.7'];

test.describe('no data giveaway', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'no layout involved: once is enough');

  test('the data routes refuse a call from another site and a call with no page behind it', async ({ page, baseURL }) => {
    for (const path of DATA_ROUTES) {
      for (const [how, headers] of [
        ['cross-site', { 'sec-fetch-site': 'cross-site' }],
        ['same-site', { 'sec-fetch-site': 'same-site' }],
        ['typed address', { 'sec-fetch-site': 'none' }],
        ['another origin', { origin: 'https://scraper.example' }],
        ['another referer', { referer: 'https://scraper.example/page' }],
        ['no header', {}],
      ] as const) {
        const response = await page.request.get(path, { headers });
        expect(response.status(), `${path} ${how}`).toBe(403);
        expect(response.headers()['content-type'], `${path} ${how}`).toContain('application/problem+json');
        expect(response.headers()['access-control-allow-origin'], `${path} ${how}`).toBeUndefined();
      }
    }
    // A HEAD is refused the same way.
    expect((await page.request.head('/api/tiles/works/12/3064/1753')).status()).toBe(403);
    // What a page of the site sends is answered: Sec-Fetch-Site, or (from an older browser) its Referer.
    const own = await page.request.get('/api/feed?place=U-166&section=under_way&limit=1', { headers: OWN_PAGE });
    expect(own.status()).toBe(200);
    expect(own.headers()['access-control-allow-origin']).toBeUndefined();
    const older = await page.request.get('/api/feed?place=U-166&section=under_way&limit=1', { headers: { referer: `${baseURL}/place/U-166` } });
    expect(older.status()).toBe(200);
  });

  // Review of ND1: the lock must not be stepped round by spelling /api/ another way. A full URL,
  // because "//api/feed" alone is read as the host "api".
  test('another spelling of an /api/ address is refused too', async ({ page, baseURL }) => {
    for (const path of ['/%61pi/feed', '/api/%66eed', '//api/feed', '/API/feed', '/api%2ffeed', '/api/feed%2F..%2fsearch']) {
      const response = await page.request.get(`${baseURL}${path}?place=U-166&section=under_way`);
      expect(response.status(), path).toBe(403);
      expect(response.headers()['content-type'], path).toContain('application/problem+json');
      expect((await response.json()).type, path).toBe('forbidden');
    }
    // An escaped slash is refused even from the site's own page: nothing of ours sends one.
    const own = await page.request.get(`${baseURL}/api%2ffeed?place=U-166&section=under_way`, { headers: OWN_PAGE });
    expect(own.status()).toBe(403);
  });

  test('the health check and the share card stay open; crawlers are kept off /api/', async ({ page }) => {
    expect((await page.request.get('/api/health')).status()).toBe(200);
    // The share card is a picture chat apps fetch with no page behind them.
    const card = await page.request.get('/api/card/place/U-166');
    expect(card.status()).toBe(200);
    expect(card.headers()['content-type']).toBe('image/png');

    const robots = await page.request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    const text = await robots.text();
    expect(text).toMatch(/^Disallow: \/api\/$/m);
    expect(text).toMatch(/^Allow: \/api\/card\/$/m);
    expect(text).not.toMatch(/^Disallow: \/$/m);
  });

  test('the old open API and download are gone', async ({ page }) => {
    for (const path of ['/api/v1/works', '/api/v1/works/C-596316', '/data/download']) {
      expect((await page.request.get(path, { headers: OWN_PAGE })).status(), path).toBe(404);
    }
  });

  test('the map still loads its tiles from its own page', async ({ page }) => {
    const refused: string[] = [];
    page.context().on('response', (response) => {
      if (new URL(response.url()).pathname.startsWith('/api/') && response.status() === 403) refused.push(response.url());
    });
    await page.goto('/');
    await mapReady(page);
    // A fetch made by the page itself carries the browser's own Sec-Fetch-Site.
    const status = await page.evaluate(async () => (await fetch('/api/tiles/places/6/47/27?lang=bn')).status);
    expect(status).toBe(200);
    expect(refused).toEqual([]);
  });
});
