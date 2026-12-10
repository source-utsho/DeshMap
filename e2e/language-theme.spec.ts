import { expect, mapReady, test } from './fixtures';

test.describe('language', () => {
  test('Bangla by default; the switch changes the words, the digits and the map labels', async ({ page }) => {
    await page.goto('/styleguide');
    await expect(page.locator('html')).toHaveAttribute('lang', 'bn-BD');
    const money = page.locator('#money');
    await expect(money).toContainText('৳ ২.৩ কোটি');
    await expect(page.locator('#dates')).toContainText('১২ জানুয়ারি ২০২৭ · আর ৩৪ দিন');
    await expect(page.locator('#numbers')).toContainText('৪২টি কাজ');
    await expect(page.locator('#numbers')).toContainText('২০২৬-২৭');

    await page.getByTestId('lang-en').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-BD');
    await expect(money).toContainText('Tk 2.3 crore');
    await expect(page.locator('#dates')).toContainText('12 January 2027 · in 34 days');
    await expect(page.locator('#numbers')).toContainText('42 works');
    await expect(page.locator('#numbers')).toContainText('2026-27');
    await expect(page.locator('#precision')).toContainText('Somewhere in this upazila');
    await expect(money).not.toContainText('৳');

    // The choice is remembered (the `lang` cookie): the map route is now English too.
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('See the work in your area');
    await expect(page.getByTestId('search-pill')).toContainText('Find a place or work');
    await mapReady(page);
    const field = await page.evaluate(() => window.__deshmap!.getMap().getLayoutProperty('places_locality', 'text-field'));
    expect(field).toEqual(['coalesce', ['get', 'name:en'], ['get', 'name'], '']);

    // And back, from the button in the sheet's header.
    await page.getByTestId('lang-switch').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('আপনার এলাকার কাজ দেখুন');
    await expect(page.locator('html')).toHaveAttribute('lang', 'bn-BD');
  });

  test('?lang=en works on the first request, with no cookie yet, and keeps other parameters', async ({ page }) => {
    await page.goto('/styleguide?lang=en&x=1');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Design reference');
    await page.getByTestId('lang-bn').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('নকশার নমুনা');
    expect(new URL(page.url()).searchParams.get('x')).toBe('1');
  });
});

// Review round 4 (10 Dec 2026): the switch is 36 px to the eye; its target must reach 44 px.
test.describe('touch targets', () => {
  test('the language switch answers 4 px above and below its pill; a work\'s source links are 44 px tall', async ({ page }) => {
    for (const path of ['/', '/place/gazipur-kapasia']) {
      await page.goto(path);
      const reach = await page.getByTestId('lang-switch').evaluate((a) => {
        const b = a.getBoundingClientRect();
        const at = (y: number) => a.contains(document.elementFromPoint(b.left + b.width / 2, y));
        return [at(b.top - 4), at(b.bottom + 4)];
      });
      expect(reach, path).toEqual([true, true]);
    }
    await page.goto('/w/C-852809');
    const heights = await page.locator('a[href^="#record-"]').evaluateAll((links) => links.slice(0, 3).map((a) => a.getBoundingClientRect().height));
    for (const h of heights) expect(h).toBeGreaterThanOrEqual(44);
  });

  // Review round 5: the record ids beside the published fields were 20 px tall, the year chart's
  // "টাকা | সংখ্যা" 36 px. Each answers 44 px high to the finger now (measured as a tap lands).
  test('record ids beside the fields and the year chart\'s measure switch reach 44 px', async ({ page }) => {
    const reach = (el: Element) => {
      const b = el.getBoundingClientRect();
      const x = b.left + b.width / 2;
      const mid = b.top + b.height / 2;
      return [mid - 21, mid + 21].every((y) => el.contains(document.elementFromPoint(x, y)));
    };
    await page.goto('/w/C-852809');
    const ids = page.locator('[data-testid=published-fields] a.font-mono');
    expect(await ids.count()).toBeGreaterThan(0);
    await ids.first().scrollIntoViewIfNeeded();
    expect(await ids.first().evaluate(reach)).toBe(true);
    await page.goto('/place/gazipur-kapasia');
    const toggle = page.locator('[data-measure-button]').first();
    await toggle.scrollIntoViewIfNeeded();
    expect(await toggle.evaluate(reach)).toBe(true);
  });

  // Review round 6: the firm and office links of a work (22 px, 4 px apart), the indicator's two
  // links, the record list's source link (its title covered the last 6 px), the year chart's
  // "see this year's works", the search page's tabs and the contribute page's work were under 44.
  test('the ways on from a work, the year link, the search tabs and the contribute card reach 44 px', async ({ page }) => {
    const reach = (el: Element) => {
      const b = el.getBoundingClientRect();
      const x = b.left + Math.min(b.width / 2, 20);
      const mid = b.top + b.height / 2;
      return [mid - 21, mid + 21].every((y) => el.contains(document.elementFromPoint(x, y)));
    };
    const check = async (locator: import('@playwright/test').Locator, what: string) => {
      expect(await locator.count(), what).toBeGreaterThan(0);
      for (const el of await locator.all()) {
        // (in the middle of the screen: a phone's bottom bar covers its last row)
        await el.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
        expect(await el.evaluate(reach), what).toBe(true);
      }
    };
    await page.goto('/w/C-852809');
    // (an indicator's links are in its "more" disclosure)
    await page.locator('details').evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)));
    await check(page.getByTestId('work-firm-link'), 'firm');
    await check(page.getByTestId('work-office-link'), 'office');
    await check(page.getByTestId('indicator-reply'), 'indicator reply');
    await check(page.locator('#records a[target=_blank]'), 'record source');
    await page.goto('/place/gazipur-kapasia');
    await check(page.getByTestId('year-link'), 'year link');
    await page.goto('/search?q=kapasia');
    await check(page.locator('[data-testid^=search-kind-]'), 'search tabs');
    await page.goto('/contribute/C-852809');
    await check(page.getByTestId('contribute-work-link'), 'contribute work');
  });
});

test.describe('theme', () => {
  const background = (page: import('@playwright/test').Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

  test('follows the device, on the page and on the map', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    expect(await background(page)).toBe('rgb(251, 250, 247)');
    await mapReady(page);
    const land = () => page.evaluate(() => window.__deshmap!.getMap().getPaintProperty('earth', 'fill-color'));
    expect(await land()).toBe('#f6f3ea');

    // Code that adds layers (the data layers) runs as soon as it is registered on a ready map, and
    // again after every restyle, because a restyle drops added layers.
    const runs = () => page.evaluate(() => (window as unknown as { __runs: number }).__runs);
    await page.evaluate(() => {
      const w = window as unknown as { __runs: number };
      w.__runs = 0;
      window.__deshmap!.onStyle((map) => {
        w.__runs += 1;
        if (!map.getSource('e2e-probe')) map.addSource('e2e-probe', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      });
    });
    expect(await runs()).toBe(1);

    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await background(page)).toBe('rgb(14, 21, 18)');
    await expect.poll(land).toBe('#121a16');
    await expect.poll(runs).toBe(2);
    expect(await page.evaluate(() => window.__deshmap!.getMap().getSource('e2e-probe') !== undefined)).toBe(true);
    // The map is still a map after the restyle.
    await expect.poll(() => page.evaluate(() => window.__deshmap!.getMap().getLayer('places_locality') !== undefined)).toBe(true);
  });

  test('can be pinned against the device, and the choice survives a reload', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/styleguide');
    expect(await background(page)).toBe('rgb(14, 21, 18)');
    await expect(page.getByTestId('theme-auto')).toHaveAttribute('aria-checked', 'true');

    await page.getByTestId('theme-light').click();
    expect(await background(page)).toBe('rgb(251, 250, 247)');
    await expect(page.getByTestId('theme-light')).toHaveAttribute('aria-checked', 'true');

    await page.reload();
    // Rendered by the server from the cookie: right on the first paint.
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await background(page)).toBe('rgb(251, 250, 247)');

    await page.getByTestId('theme-auto').click();
    expect(await background(page)).toBe('rgb(14, 21, 18)');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
  });
});
