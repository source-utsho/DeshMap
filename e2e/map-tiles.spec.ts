import { expect, OWN_PAGE, test } from './fixtures';

// DeshMap's own tiles (/api/tiles/[layer]/[z]/[x]/[y]) and the selected place's outline. No layout
// involved: run once, on the desktop project.

test.describe('map tiles', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'no layout involved: once is enough');

  test('cut places and works as vector tiles, privately cached, quickly once cut', async ({ page }) => {
    const places = await page.request.get('/api/tiles/places/6/47/27?lang=bn', { headers: OWN_PAGE });
    expect(places.status()).toBe(200);
    // The type Cloudflare compresses by default (review round 2)
    expect(places.headers()['content-type']).toBe('application/x-protobuf');
    // The preview gate is on in the tests: a shared cache must not keep the tiles.
    expect(places.headers()['cache-control']).toContain('private');
    expect((await places.body()).byteLength).toBeGreaterThan(1000);

    // Asked again, the tile comes from memory.
    const again = await page.request.get('/api/tiles/places/6/47/27?lang=bn', { headers: OWN_PAGE });
    expect(again.headers()['server-timing']).toContain('desc="hit"');
    const ms = Number(/dur=([\d.]+)/.exec(again.headers()['server-timing'])![1]);
    expect(ms).toBeLessThan(50);

    // A filter is part of the tile's address.
    const filtered = await page.request.get('/api/tiles/places/6/47/27?lang=bn&stage=completed', { headers: OWN_PAGE });
    expect(filtered.status()).toBe(200);
    expect(Buffer.compare(await filtered.body(), await places.body())).not.toBe(0);

    // Works: an empty tile is "no content", one with pins and roads is a tile.
    const sea = await page.request.get('/api/tiles/works/12/3050/1840', { headers: OWN_PAGE });
    expect(sea.status()).toBe(204);
    const shibganj = await page.request.get('/api/tiles/works/12/3064/1753', { headers: OWN_PAGE });
    expect(shibganj.status()).toBe(200);
  });

  test('refuse what is not a tile', async ({ page }) => {
    for (const path of ['/api/tiles/votes/6/47/27', '/api/tiles/places/6/99/27', '/api/tiles/places/a/b/c', '/api/tiles/places/30/0/0']) {
      const response = await page.request.get(path, { headers: OWN_PAGE });
      expect(response.status(), path).toBe(404);
    }
  });

  test('give the outline of a place, and 404 for no place', async ({ page }) => {
    const outline = await page.request.get('/api/tiles/outline/U-166', { headers: OWN_PAGE });
    expect(outline.status()).toBe(200);
    const feature = await outline.json();
    expect(feature.type).toBe('Feature');
    expect(['Polygon', 'MultiPolygon']).toContain(feature.geometry.type);
    expect((await page.request.get('/api/tiles/outline/U-999999', { headers: OWN_PAGE })).status()).toBe(404);
    expect((await page.request.get('/api/tiles/outline/not%20a%20place', { headers: OWN_PAGE })).status()).toBe(404);
  });
});
