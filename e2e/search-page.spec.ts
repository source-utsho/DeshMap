import { expect, fullPageScreenshot, OWN_PAGE, SCREENSHOTS, test } from './fixtures';

// The /search page (docs/SPEC.md §6): rendered on the server, places first, then works (paged),
// firms and offices; one kind at a time; a tender number or record id goes straight to the work.

const nfc = (s: string | null) => (s ?? '').normalize('NFC');

test.describe('search page', () => {
  test('lists places first, then works with the words marked', async ({ page }) => {
    await page.goto('/search?q=কাপাসিয়া');
    const groups = await page.locator('[data-testid=search-page] section[data-group]').evaluateAll((els) => els.map((el) => el.getAttribute('data-group')));
    expect(groups[0]).toBe('place');
    expect(groups).toContain('work');
    const place = page.locator('section[data-group=place] a').first();
    await expect(place).toHaveAttribute('href', '/place/gazipur-kapasia');
    expect(nfc(await place.locator('mark').first().textContent())).toBe(nfc('কাপাসিয়া'));
    const card = page.locator('section[data-group=work] [data-testid=work-card]').first();
    await expect(card.getByRole('link')).toHaveAttribute('href', /^\/w\/[TCPLG]-/);
    await expect(card.locator('[data-precision]')).toBeVisible();
  });

  test('offers the place’s filtered list for a type word, and pages through works', async ({ page }) => {
    await page.goto('/search?q=kapasia+road');
    await expect(page.getByTestId('search-intent')).toHaveAttribute('href', '/place/gazipur-kapasia?type=road');
    await expect(page.getByTestId('search-works-count')).toBeVisible();
    // The overview shows a few works; their own view pages through all of them.
    expect(await page.locator('section[data-group=work] [data-testid=work-card]').count()).toBe(8);
    await page.getByTestId('search-works-more').click();
    await expect(page).toHaveURL(/kind=work$/);
    const firstPage = await page.locator('section[data-group=work] [data-testid=work-card]').evaluateAll((els) => els.map((el) => el.getAttribute('data-work-id')));
    expect(firstPage.length).toBe(20);
    await page.getByTestId('search-works-more').click();
    await expect(page).toHaveURL(/kind=work&page=2/);
    const secondPage = await page.locator('section[data-group=work] [data-testid=work-card]').evaluateAll((els) => els.map((el) => el.getAttribute('data-work-id')));
    expect(secondPage.length).toBeGreaterThan(0);
    expect(secondPage.some((id) => firstPage.includes(id))).toBe(false);
    // The intent link opens the place's feed with the filter applied.
    await page.goto('/search?q=kapasia+road');
    await page.getByTestId('search-intent').click();
    await expect(page).toHaveURL(/\/place\/gazipur-kapasia\?type=road$/);
  });

  test('shows one kind at a time', async ({ page }) => {
    await page.goto('/search?q=lged&kind=office');
    await expect(page.getByTestId('search-page')).toHaveAttribute('data-view', 'office');
    await expect(page.getByTestId('search-kind-office')).toHaveAttribute('aria-current', 'page');
    const groups = await page.locator('section[data-group]').evaluateAll((els) => els.map((el) => el.getAttribute('data-group')));
    expect(groups).toEqual(['office']);
    expect(await page.locator('section[data-group=office] li').count()).toBeGreaterThan(10);
  });

  test('a record id goes straight to its work; a short number is only offered', async ({ page }) => {
    const feed = await (await page.request.get('/api/feed?place=U-166&section=under_way&limit=1', { headers: OWN_PAGE })).json();
    const recordId: string = feed.items[0].recordId;
    await page.goto(`/search?q=${recordId.toLowerCase()}`);
    await expect(page).toHaveURL(new RegExp(`/w/${recordId}$`));
    await page.goto('/search?q=2024');
    await expect(page).toHaveURL(/\/search\?q=2024$/);
  });

  test('says when nothing matched, and suggests places spelled alike', async ({ page }) => {
    await page.goto('/search?q=zzqqxx');
    await expect(page.getByTestId('search-none')).toContainText('“zzqqxx” লিখে কিছু পাওয়া যায়নি।');
    await page.goto('/search?q=gazipor&lang=en');
    const none = page.getByTestId('search-none');
    if (await none.count()) await expect(none.locator('a[href="/place/gazipur"]')).toBeVisible();
  });

  test('the English page reads in English, with the spelling that matched', async ({ page }) => {
    await page.goto('/search?q=Comilla&lang=en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Search');
    const place = page.locator('section[data-group=place] a').first();
    await expect(place).toContainText('Cumilla');
    await expect(place).toContainText('Also written “Comilla”');
  });

  test('/api/search answers JSON and explains a bad query', async ({ page }) => {
    const ok = await page.request.get('/api/search?q=kapasia', { headers: OWN_PAGE });
    expect(ok.status()).toBe(200);
    expect(ok.headers()['cache-control']).toContain('private');
    expect(ok.headers()['server-timing']).toMatch(/search;dur=/);
    const body = await ok.json();
    expect(body.places[0].placeId).toBe('U-166');
    const bad = await page.request.get('/api/search?q=x&page=999', { headers: OWN_PAGE });
    expect(bad.status()).toBe(400);
    expect(bad.headers()['content-type']).toContain('application/problem+json');
  });
});

test.describe('search page screenshots', () => {
  test('results, empty and nothing found, both languages and themes', async ({ page }, testInfo) => {
    test.slow();
    const device = testInfo.project.name;
    for (const lang of ['bn', 'en'] as const) {
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(`/search?q=${encodeURIComponent(lang === 'bn' ? 'কাপাসিয়া রাস্তা' : 'kapasia road')}&lang=${lang}`);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${SCREENSHOTS}/search-page-${lang}-${scheme}-${device}.png` });
        if (scheme === 'light') await fullPageScreenshot(page, `${SCREENSHOTS}/search-page-full-${lang}-${device}.png`);
        await page.goto(`/search?lang=${lang}`);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${SCREENSHOTS}/search-page-empty-${lang}-${scheme}-${device}.png` });
        await page.goto(`/search?q=zzqqxx&lang=${lang}`);
        await page.screenshot({ path: `${SCREENSHOTS}/search-page-none-${lang}-${scheme}-${device}.png` });
        await page.goto(`/search?q=${encodeURIComponent('rahman')}&lang=${lang}`);
        await page.screenshot({ path: `${SCREENSHOTS}/search-page-firms-${lang}-${scheme}-${device}.png` });
      }
    }
  });
});
