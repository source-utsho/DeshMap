import { gzipSync } from 'node:zlib';
import { expect, PRODUCTION, test } from './fixtures';

// docs/DESIGN.md "Performance budget": first load on the map route ≤ 170 KB of JS (gzip) before the
// map library, which loads after first paint. Measured like the shell and foundation sessions did:
// every <script src> of the page's HTML, gzip -9, without the noModule polyfill.

test.describe('map route budget', () => {
  test.skip(!PRODUCTION, 'only a production build has its real bundles');
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'no layout involved: once is enough');

  test('first-load JavaScript of / stays within 170 KB gzipped', async ({ page }) => {
    const html = await (await page.request.get('/')).text();
    const scripts = [...new Set([...html.matchAll(/<script([^>]*)src="([^"]+)"([^>]*)>/g)].filter((m) => !/nomodule/i.test(m[1] + m[3])).map((m) => m[2]))];
    let total = 0;
    let mapLibrary = false;
    for (const src of scripts) {
      const body = await (await page.request.get(src)).body();
      total += gzipSync(body, { level: 9 }).length;
      // MapLibre's own code (its WebGL painter) is not among them: it comes after first paint.
      if (body.includes('setMissingStyleImageResolver')) mapLibrary = true;
    }
    console.log(`JS on /: ${(total / 1024).toFixed(1)} KB gzip in ${scripts.length} files`);
    expect(total / 1024).toBeLessThanOrEqual(170);
    expect(mapLibrary).toBe(false);
  });
});
