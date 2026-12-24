import { expect, PREVIEW_KEY, test } from './fixtures';

// The preview gate (docs/SPEC.md "Routes"). These tests use a visitor without the key cookie.
test.describe('preview gate', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'no browser layout involved: once is enough');

  test('answers 404 to everything without the key, except the health check', async ({ playwright, baseURL }) => {
    const stranger = await playwright.request.newContext({ baseURL });
    for (const path of ['/', '/styleguide', '/manifest.webmanifest', '/icons/icon.svg', '/_next/static/chunks/main.js', '/basemap/bd-20261208/0/0/0.mvt', '/api/feed?firm=1']) {
      const response = await stranger.get(path, { maxRedirects: 0 });
      expect(response.status(), path).toBe(404);
      expect(await response.text(), path).toBe('Not found');
      expect(response.headers()['x-robots-tag'], path).toContain('noindex');
    }

    const health = await stranger.get('/api/health');
    expect(health.status()).toBe(200);
    // It answers for the database too (deploy/deploy.sh relies on it).
    expect(await health.json()).toEqual({ ok: true, db: true });
    await stranger.dispose();
  });

  test('a wrong key gets 404; the right key sets an httpOnly cookie and redirects without the key', async ({ playwright, baseURL }) => {
    const visitor = await playwright.request.newContext({ baseURL });

    const wrong = await visitor.get('/?key=not-the-key', { maxRedirects: 0 });
    expect(wrong.status()).toBe(404);
    expect(wrong.headers()['set-cookie']).toBeUndefined();

    const granted = await visitor.get(`/styleguide?lang=en&key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
    expect(granted.status()).toBe(303);
    expect(new URL(granted.headers().location, baseURL).pathname + new URL(granted.headers().location, baseURL).search).toBe('/styleguide?lang=en');
    const cookie = granted.headers()['set-cookie'];
    expect(cookie).toMatch(/^dm_preview=[0-9a-f]{64};/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    // The cookie is a digest: the key itself is never stored in the browser.
    expect(cookie).not.toContain(PREVIEW_KEY);

    const home = await visitor.get('/');
    expect(home.status()).toBe(200);
    expect(await home.text()).toContain('আপনার এলাকার কাজ দেখুন');
    await visitor.dispose();
  });

  test('pages carry the security headers', async ({ page }) => {
    const response = await page.goto('/');
    const headers = response!.headers();
    const csp = headers['content-security-policy'];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(csp).toContain("worker-src 'self' blob:");
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/https?:/);
    expect(headers['x-robots-tag']).toContain('noindex');
    expect(headers['permissions-policy']).toContain('geolocation=(self)');
    expect(headers['permissions-policy']).toContain('camera=(self)');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['x-powered-by']).toBeUndefined();

    // A different nonce for every response.
    const again = await page.request.get('/');
    expect(again.headers()['content-security-policy']).not.toBe(csp);
  });

  // Review round 4 (10 Dec 2026): an escape that is not UTF-8 (a Bangla link cut short in an SMS)
  // gave a bare 500 "Internal Server Error" in English, without the site's headers.
  test('an address with a broken escape gets the site’s own not-found page, or a 403 problem from the API', async ({ page, allowProblems }) => {
    allowProblems.value = true; // the browser logs the 404 it was given
    for (const path of ['/place/%E0%A4', '/w/%C0%AF', '/firm/%ED%A0%80']) {
      const response = await page.goto(path);
      expect(response!.status(), path).toBe(404);
      expect(response!.headers()['x-content-type-options'], path).toBe('nosniff');
      await expect(page.locator('html'), path).toHaveAttribute('lang', /^bn/);
      await expect(page.getByTestId('not-found-search'), path).toBeVisible();
    }
    for (const path of ['/api/near/%ED%A0%80/1/2', '/api/tiles/%C0%AF/6/46/27', '/api/card/work/%C0%AF']) {
      const response = await page.request.get(path);
      // Refused, not merely bad (card ND1): no page of ours sends it, and it must not slip past the own-page lock.
      expect(response.status(), path).toBe(403);
      expect(response.headers()['content-type'], path).toContain('application/problem+json');
      expect((await response.json()).type, path).toBe('forbidden');
    }
  });

  // Review round 4: tiles of the basemap had none of the site's headers and no freshness time.
  test('basemap tiles carry the site’s headers and are kept a year, privately while the site is', async ({ page }) => {
    const response = await page.request.get('/basemap/bd-20261208/7/95/56.mvt');
    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers['cache-control']).toBe('private, max-age=31536000, immutable');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-robots-tag']).toContain('noindex');
    expect(headers['content-type']).toBe('application/x-protobuf');
    expect((await response.body()).byteLength).toBeGreaterThan(1000);
    const etag = headers.etag;
    expect(etag).toBeTruthy();
    expect((await page.request.get('/basemap/bd-20261208/7/95/56.mvt', { headers: { 'if-none-match': etag } })).status()).toBe(304);
    expect((await page.request.get('/basemap/../../etc/passwd')).status()).toBe(404);
  });

  // Review round 5: Next refused a server action posted from another site with a bare 500 and a
  // stack trace in the log, on any page path.
  test('a page POST from another site is refused with 403', async ({ page }) => {
    for (const path of ['/corrections', '/w/C-520801']) {
      const r = await page.request.post(path, {
        headers: { origin: 'https://evil.example', 'next-action': '403c62a5950f7ebfee1d00396987bfd674d97ad2ab', 'content-type': 'text/plain;charset=UTF-8' },
        data: '["x"]',
      });
      expect(r.status(), path).toBe(403);
    }
    const form = await page.request.post('/corrections', { headers: { origin: 'https://evil.example' }, multipart: { $ACTION_ID_403c62a5950f7ebfee1d00396987bfd674d97ad2ab: '', message: 'short' } });
    expect(form.status()).toBe(403);
  });

  // Review round 6: a path with a file-like ending still runs a server action, and a body Next
  // cannot decode got its bare 500 even with the site's own Origin.
  test('a page POST is refused on any path, and a body Next cannot decode gets 400 or 413', async ({ page, baseURL }) => {
    const action = { 'next-action': '403c62a5950f7ebfee1d00396987bfd674d97ad2ab' };
    for (const path of ['/w/x.html', '/place/D-20.json', '/corrections.xyz', '/x.js', '/search.css']) {
      const r = await page.request.post(path, { headers: { origin: 'https://evil.example', ...action, 'content-type': 'text/plain;charset=UTF-8' }, data: '["x"]' });
      expect(r.status(), path).toBe(403);
    }
    const own = { origin: new URL(baseURL!).origin };
    const bad = await page.request.post('/corrections', { headers: { ...own, ...action, 'content-type': 'text/plain' }, data: '{{{{' });
    expect(bad.status()).toBe(400);
    const cut = await page.request.post('/corrections', {
      headers: { ...own, 'content-type': 'multipart/form-data; boundary=zz' },
      data: '--zz\r\nContent-Disposition: form-data; name="$ACTION_ID_403c62a5950f7ebfee1d00396987bfd674d97ad2ab"\r\n\r\n\r\n--zz',
    });
    expect(cut.status()).toBe(400);
    const big = await page.request.post('/corrections', { headers: { ...own, ...action, 'content-type': 'text/plain' }, data: `["${'x'.repeat(1_100_000)}"]` });
    expect(big.status()).toBe(413);
  });
});
