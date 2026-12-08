import { drawnPlaceNames, expect, mapIdle, mapReady, SCREENSHOTS, test } from './fixtures';

const BENGALI = /[ঀ-৿]/;

test.describe('home', () => {
  test('renders the map with Bangla labels from same-origin tiles', async ({ page }) => {
    const tiles: number[] = [];
    page.on('response', (response) => {
      if (/\/basemap\/.+\.mvt$/.test(new URL(response.url()).pathname)) tiles.push(response.status());
    });

    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'bn-BD');
    // The words are there before the map is.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('আপনার এলাকার কাজ দেখুন');

    await mapReady(page);
    await mapIdle(page);

    const canvas = page.locator('[data-testid=map] canvas');
    await expect(canvas).toBeVisible();
    await expect(canvas).toHaveAttribute('aria-label', 'বাংলাদেশের মানচিত্র');
    const box = await canvas.boundingBox();
    expect(box!.width).toBeGreaterThan(300);
    expect(box!.height).toBeGreaterThan(600);

    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.every((status) => status === 200 || status === 204)).toBe(true);

    const names = await drawnPlaceNames(page);
    expect(names).toContain('বাংলাদেশ');
    expect(names).toContain('ঢাকা');
    expect(names.filter((name) => BENGALI.test(name)).length).toBeGreaterThanOrEqual(4);
  });

  test('has the search pill, near-me, layers and a quiet attribution', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('search-pill')).toContainText('এলাকা বা কাজ খুঁজুন');
    await expect(page.getByRole('button', { name: 'আমার কাছে' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'স্তর ও বাছাই' })).toBeVisible();
    const attribution = page.getByTestId('map-attribution');
    await expect(attribution).toBeVisible();
    await expect(attribution.getByRole('link', { name: '© OpenStreetMap' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
    await expect(attribution.getByRole('link', { name: 'Protomaps' })).toBeVisible();

    // Not wired to data yet: they say so instead of doing nothing.
    await page.getByTestId('search-pill').click();
    await expect(page.getByRole('status').filter({ hasText: 'খোঁজার সুবিধা শিগগিরই চালু হবে।' })).toBeVisible();
  });

  test('near me moves the map to the visitor and says the position stays on the device', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 24.02, longitude: 90.62 }); // Kapasia
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect(page.getByText('আপনার অবস্থান এই ফোনেই থাকে')).toBeVisible();
    await expect
      .poll(async () => page.evaluate(() => window.__deshmap!.getMap().getZoom()), { timeout: 15_000 })
      .toBeGreaterThan(11.5);
    const centre = await page.evaluate(() => window.__deshmap!.getMap().getCenter().toArray());
    expect(centre[0]).toBeGreaterThan(90.3);
    expect(centre[0]).toBeLessThan(90.9);
  });

  test('near me explains itself when the visitor is outside Bangladesh or refuses', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 51.5, longitude: -0.12 });
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect(page.getByText('আপনি বাংলাদেশের বাইরে আছেন বলে মনে হচ্ছে')).toBeVisible();

    await context.clearPermissions();
    await page.reload();
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect(page.getByText('অবস্থান পাওয়া যায়নি')).toBeVisible();
  });

  test('is installable: manifest and icons are served and linked', async ({ page }) => {
    await page.goto('/');
    const manifestLink = page.locator('link[rel=manifest]');
    await expect(manifestLink).toHaveAttribute('href', '/manifest.webmanifest');
    // With credentials, or the browser could not read it behind the preview gate.
    await expect(manifestLink).toHaveAttribute('crossorigin', 'use-credentials');
    const manifest = await (await page.request.get('/manifest.webmanifest')).json();
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    const purposes = manifest.icons.map((icon: { purpose: string }) => icon.purpose);
    expect(purposes).toContain('maskable');
    for (const icon of manifest.icons as { src: string; type: string }[]) {
      const response = await page.request.get(icon.src);
      expect(response.status(), icon.src).toBe(200);
      expect(response.headers()['content-type'], icon.src).toContain(icon.type);
    }
  });
});

test.describe('home screenshots', () => {
  test('bn light, bn dark, en light (phone) and desktop', async ({ page }, testInfo) => {
    test.slow();
    const phone = testInfo.project.name === 'phone';
    const shoot = async (name: string) => {
      await mapReady(page);
      await mapIdle(page);
      // Labels fade in after the tiles arrive.
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SCREENSHOTS}/${name}.png` });
    };

    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await shoot(phone ? 'home-bn-light' : 'home-desktop');
    if (!phone) return;

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => page.evaluate(() => window.__deshmap!.getMap().getPaintProperty('earth', 'fill-color'))).toBe('#121a16');
    await shoot('home-bn-dark');

    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/?lang=en');
    await shoot('home-en-light');
  });
});
