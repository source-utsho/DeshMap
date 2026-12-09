import { ABROAD_LABELS, drawnPlaceNames, expect, mapIdle, mapReady, SCREENSHOTS, test } from './fixtures';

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

    // Layers open the layers and filters panel (e2e/map-journeys.spec.ts has the rest).
    await page.getByTestId('layers').click();
    await expect(page.getByRole('dialog', { name: 'মানচিত্রে কী দেখবেন' })).toBeVisible();
  });

  test('near me moves the map to the visitor and says the position stays on the device', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 24.02, longitude: 90.62 }); // Kaliganj, Gazipur
    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    await expect(page.getByText('আপনার অবস্থান এই ফোনেই থাকে')).toBeVisible();
    // The map frames the upazila the visitor is in (e2e/nearme-journey.spec.ts has the rest).
    await expect
      .poll(async () => page.evaluate(() => window.__deshmap!.getMap().getZoom()), { timeout: 15_000 })
      .toBeGreaterThan(8.5);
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

  test('at the first view Bangladesh is the subject: its eight division capitals named, places abroad few and quiet', async ({ page }, testInfo) => {
    await page.goto('/');
    await mapReady(page);
    await mapIdle(page);
    await page.waitForTimeout(600);
    const home = await drawnPlaceNames(page);
    for (const name of ['ঢাকা', 'চট্টগ্রাম', 'খুলনা', 'রাজশাহী', 'বরিশাল', 'রংপুর', 'সিলেট', 'ময়মনসিংহ']) expect(home, name).toContain(name);
    if (testInfo.project.name === 'phone') {
      // The whole country on a 360px screen: of all the places abroad, only Kolkata is named.
      expect(await drawnPlaceNames(page, ABROAD_LABELS)).toEqual(['Kolkata']);
    }
  });

  test('the keyboard reaches search, near-me, filters and the sheet before the map and its credits', async ({ page }) => {
    await page.goto('/');
    await mapReady(page);
    const order: string[] = [];
    for (let i = 0; i < 60 && !order.includes('osm'); i++) {
      await page.keyboard.press('Tab');
      order.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el) return 'none';
          if (el.tagName === 'CANVAS') return 'map';
          if (el.getAttribute('href')?.includes('openstreetmap')) return 'osm';
          return el.dataset.testid ?? el.tagName.toLowerCase();
        }),
      );
    }
    const at = (id: string) => order.indexOf(id);
    expect(order.slice(0, 4)).toEqual(['search-pill', 'near-me', 'layers', 'skip-map']);
    expect(at('lang-switch'), order.join(' ')).toBeGreaterThan(at('layers'));
    // The sheet's feed never ends (it loads more as focus moves down), so the way to the map past it
    // is the skip link; after the map come its credits.
    await page.getByTestId('skip-map').focus();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('CANVAS');
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('href') ?? '')).toContain('openstreetmap');
  });

  test('every control on the map page is at least 44px to the finger', async ({ page }, testInfo) => {
    await page.goto('/');
    const controls = [page.getByTestId('search-pill'), page.getByTestId('near-me'), page.getByTestId('layers'), page.getByTestId('lang-switch')];
    if (testInfo.project.name === 'phone') controls.push(page.getByTestId('sheet-handle'));
    for (const control of controls) {
      const box = (await control.boundingBox())!;
      const name = (await control.getAttribute('data-testid')) ?? '';
      expect(box.height, name).toBeGreaterThanOrEqual(36);
      // The language link is 36px to the eye; its ::after makes it 44.
      const target = await control.evaluate((el) => {
        const after = getComputedStyle(el, '::after');
        const inset = after.content !== 'none' && after.position === 'absolute' ? -parseFloat(after.top) - parseFloat(after.bottom) : 0;
        return el.getBoundingClientRect().height + inset;
      });
      expect(target, name).toBeGreaterThanOrEqual(44);
    }
    for (const link of await page.getByTestId('map-attribution').getByRole('link').all()) {
      expect((await link.boundingBox())!.height, (await link.textContent()) ?? '').toBeGreaterThanOrEqual(44);
    }
    await page.getByTestId('layers').click();
    const dismiss = page.getByRole('dialog').getByTestId('dialog-close');
    // Sub-pixel layout can make 44px read as 43.99999.
    const box = (await dismiss.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(43.5);
    expect(box.height).toBeGreaterThanOrEqual(43.5);
  });

  test('the search pill opens the search overlay; Escape closes it and focus returns to the pill', async ({ page }) => {
    await page.goto('/');
    const pill = page.getByTestId('search-pill');
    await pill.click();
    const overlay = page.getByRole('dialog', { name: 'খুঁজুন' });
    await expect(overlay).toBeVisible();
    await expect(page.getByTestId('search-input')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(overlay).toBeHidden();
    await expect(pill).toBeFocused();
    // Enter goes to the results page.
    await pill.click();
    await page.getByTestId('search-input').fill('kapasia');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=kapasia/);
    await expect(page.locator('a[href="/place/gazipur-kapasia"]')).toBeVisible();
  });

  test('a change of address on the same page keeps the map and its camera', async ({ page }) => {
    await page.goto('/');
    await mapReady(page);
    await page.evaluate(() => {
      const map = window.__deshmap!.getMap();
      map.jumpTo({ center: [90.41, 23.81], zoom: 11 });
      const w = window as unknown as Record<string, unknown>;
      w.__firstMap = window.__deshmap;
      w.__firstCanvas = map.getCanvas();
    });
    // What a filter or a place change will do (docs/SPEC.md §1: filters live in the URL).
    await page.evaluate(() => (window as unknown as { next: { router: { replace: (href: string) => void } } }).next.router.replace('/?stage=tender_open'));
    await expect(page).toHaveURL(/stage=tender_open/);
    // Long enough for a torn-down map to have been built again.
    await page.waitForTimeout(2500);
    const after = await page.evaluate(() => {
      const w = window as unknown as Record<string, unknown>;
      return {
        same: w.__firstMap === window.__deshmap,
        canvasKept: document.contains(w.__firstCanvas as Node),
        zoom: window.__deshmap!.getMap().getZoom(),
      };
    });
    expect(after).toEqual({ same: true, canvasKept: true, zoom: 11 });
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
