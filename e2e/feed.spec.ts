import { expect, OWN_PAGE, PRODUCTION, SCREENSHOTS, test } from './fixtures';

// The shared foundation: a place's feed with infinite scroll, a work page reached from a card,
// firm and office lists, basic search, the route stubs and /api/feed. Real data from `pub`; ids are
// stable warehouse place ids (U-166 is Kapasia upazila) or are read off the pages themselves.

const KAPASIA = '/place/gazipur-kapasia';

test.describe('place feed', () => {
  test('shows the sections in order, with cards that say where, how sure and how much', async ({ page }) => {
    await page.goto(KAPASIA);
    // The data writes য় as one code point or two; compare the text as people read it.
    expect((await page.getByRole('heading', { level: 1 }).textContent())?.normalize('NFC')).toBe('কাপাসিয়া উপজেলা'.normalize('NFC'));
    const sections = await page.locator('[data-testid=feed] [data-section]').evaluateAll((els) => els.map((el) => el.getAttribute('data-section')));
    expect(sections[0]).toBe('tender_open');
    const order = ['tender_open', 'under_way', 'overdue', 'planned_this_year', 'finished_recently', 'also_district'];
    const seen = sections.filter((s) => order.includes(s!));
    expect(seen).toEqual(order.filter((s) => seen.includes(s)));
    expect(sections).toContain('also_district');

    const card = page.getByTestId('work-card').first();
    await expect(card.getByRole('link')).toHaveAttribute('href', /^\/w\/[TCPLG]-/);
    await expect(card.locator('[data-precision]')).toBeVisible();
    // Works known only at district level are never in the upazila's own sections.
    for (const precision of await page.locator('[data-section=under_way] [data-testid=work-card]').evaluateAll((els) => els.map((el) => Number(el.getAttribute('data-precision'))))) {
      expect(precision).toBeLessThanOrEqual(4);
    }
    for (const precision of await page.locator('[data-section=also_district] [data-testid=work-card]').evaluateAll((els) => els.map((el) => Number(el.getAttribute('data-precision'))))) {
      expect(precision).toBe(5);
    }
  });

  // Review round 2 (9 Dec 2026): two repairs by one office had the same link name, the headline only.
  test('each card’s link is named by its headline and official title, so no two stops sound alike', async ({ page }) => {
    await page.goto('/?place=U-166');
    const names = await page.locator('[data-testid=feed] [data-testid=work-card] h3 a').evaluateAll((els) => els.map((el) => (el.textContent ?? '').trim()));
    expect(names.length).toBeGreaterThan(5);
    const titled = await page.locator('[data-testid=feed] [data-testid=work-card-title]').count();
    // Cards whose official title is shown carry it in the link's name: those names differ.
    const withTitle = names.filter((n) => n.includes(': '));
    expect(withTitle.length).toBe(titled);
    expect(new Set(withTitle).size).toBe(withTitle.length);
  });

  // Review round 2: an empty "open tenders" said what is true but not what to do next.
  test('an empty open-tenders section leads to the open tenders of the place above', async ({ page }) => {
    await page.goto('/?place=UN-3483');
    const link = page.locator('[data-section=tender_open]').getByTestId('empty-see-parent');
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', /[?&]place=U-166\b/);
    await page.goto('/place/UN-3483');
    await expect(page.locator('[data-section=tender_open]').getByTestId('empty-see-parent')).toHaveAttribute('href', /^\/place\/[^#]+#feed-tender_open$/);
  });

  test('loads more cards as the list is scrolled, without repeats', async ({ page }) => {
    await page.goto(KAPASIA);
    const section = page.locator('[data-section=finished_recently]');
    const cards = section.getByTestId('work-card');
    const before = await cards.count();
    expect(before).toBe(5);
    await section.getByTestId('work-list-more').scrollIntoViewIfNeeded();
    await expect.poll(() => cards.count(), { timeout: 30_000 }).toBeGreaterThan(before);
    const ids = await cards.evaluateAll((els) => els.map((el) => el.getAttribute('data-work-id')));
    expect(new Set(ids).size).toBe(ids.length);
  });

  // Review round 4 (10 Dec 2026): the button went away while the page loaded and focus fell to <body>.
  test('"show more" keeps the keyboard’s place while the next page loads', async ({ page }) => {
    await page.goto(KAPASIA);
    const section = page.locator('[data-section=finished_recently]');
    const cards = section.getByTestId('work-card');
    const before = await cards.count();
    const more = section.getByTestId('work-list-more');
    // Focusing it scrolls it into view, which starts the next page by itself; Enter if it did not.
    await more.focus();
    await page.waitForTimeout(300);
    if ((await cards.count()) === before && (await more.evaluate((el) => el === document.activeElement))) await page.keyboard.press('Enter');
    await expect.poll(() => cards.count(), { timeout: 30_000 }).toBeGreaterThan(before);
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe('work-list-more');
    // and Tab goes on from there, not from the top of the page
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('[data-section=finished_recently]') !== null)).toBe(true);
  });

  // Review round 5: when the page that arrived was the last (or failed), the button went away and
  // focus fell to <body> again. It now moves to the first new card, or to "try again".
  test.describe(() => {
    // (the service worker would fetch the page itself, past page.route)
    test.use({ serviceWorkers: 'block' });
    for (const ending of ['last page', 'failed page'] as const) {
      test(`"show more" hands the keyboard on when it goes: ${ending}`, async ({ page, allowProblems }) => {
        allowProblems.value = ending === 'failed page';
        await page.route('**/api/feed?*', async (route) => {
          if (ending === 'failed page') return route.fulfill({ status: 503, body: 'busy' });
          const response = await route.fetch();
          await route.fulfill({ response, json: { ...(await response.json()), nextCursor: null } });
        });
        await page.goto(KAPASIA);
        const section = page.locator('[data-section=finished_recently]');
        const cards = section.getByTestId('work-card');
        const before = await cards.count();
        const more = section.getByTestId('work-list-more');
        await more.focus();
        await page.waitForTimeout(300);
        if ((await more.count()) > 0 && (await more.evaluate((el) => el === document.activeElement)) && (await cards.count()) === before) {
          await page.keyboard.press('Enter');
        }
        await expect(more).toHaveCount(0, { timeout: 30_000 });
        if (ending === 'last page') {
          await expect.poll(() => cards.count()).toBeGreaterThan(before);
          expect(await cards.nth(before).evaluate((card) => card.contains(document.activeElement) && document.activeElement?.tagName === 'A')).toBe(true);
        } else {
          await expect(section.getByRole('alert').getByRole('button')).toBeFocused();
          await expect(section.getByRole('alert')).not.toContainText('ইন্টারনেট');
        }
      });
    }

    // Review round 6: "try again" goes while its page loads, and focus stayed on <body>.
    test('"try again" hands the keyboard to the first new card', async ({ page, allowProblems }) => {
      allowProblems.value = true;
      let fail = true;
      await page.route('**/api/feed?*', async (route) => {
        await new Promise((r) => setTimeout(r, 300));
        if (fail) return route.fulfill({ status: 503, body: 'busy' });
        return route.continue();
      });
      await page.goto(KAPASIA);
      const section = page.locator('[data-section=finished_recently]');
      const cards = section.getByTestId('work-card');
      const more = section.getByTestId('work-list-more');
      await more.focus();
      await page.waitForTimeout(300);
      if ((await more.count()) > 0 && (await more.evaluate((el) => el === document.activeElement))) await page.keyboard.press('Enter');
      const retry = section.getByRole('alert').getByRole('button');
      await expect(retry).toBeFocused({ timeout: 30_000 });
      const before = await cards.count();
      fail = false;
      await page.keyboard.press('Enter');
      await expect.poll(() => cards.count(), { timeout: 30_000 }).toBeGreaterThan(before);
      await expect.poll(() => cards.nth(before).evaluate((card) => card.contains(document.activeElement) && document.activeElement?.tagName === 'A')).toBe(true);
    });
  });

  // Review round 6: in Kapasia's "এ ছাড়া গাজীপুর জেলার কোথাও" the national works still read
  // "চট্টগ্রাম ও আরও ১১টি জেলায় …": a section of a larger place names that place.
  test('a work of several districts names the district in an upazila\'s district section', async ({ page }) => {
    await page.goto(KAPASIA);
    const headings = page.locator('[data-section=also_district] [data-testid=work-card] :is(h2, h3)');
    await expect(page.locator('[data-section=also_district]').first()).toBeAttached();
    const many = (await headings.allTextContents()).filter((t) => /টি জেলায়/.test(t));
    for (const t of many) expect(t).toMatch(/^গাজীপুরসহ /);
  });

  // Review round 5: in Gazipur's own feed the first open tender read "চট্টগ্রাম ও আরও ১১টি জেলায় …".
  test('a work of several districts names this district in its own feed', async ({ page }) => {
    await page.goto('/?place=D-20');
    const headings = page.locator('[data-testid=work-card] :is(h2, h3)');
    await expect(headings.first()).toBeVisible();
    const many = (await headings.allTextContents()).filter((t) => /টি জেলায়/.test(t));
    // Its headline may name Gazipur first by itself: "গাজীপুর ও আরও ১টি জেলায় …" (a tender of 25 Dec 2026).
    for (const t of many) expect(t).toMatch(/^গাজীপুর(সহ| ও) /);
  });

  test('a card opens the work; a member record id opens the same work', async ({ page }) => {
    await page.goto(KAPASIA);
    const link = page.locator('[data-section=finished_recently] [data-testid=work-card] a').first();
    const href = (await link.getAttribute('href'))!;
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    const work = page.getByTestId('work-page');
    await expect(work).toBeVisible();
    const workId = await work.getAttribute('data-work-id');
    const records = await page.locator('#records li .font-mono').allTextContents();
    expect(records.length).toBeGreaterThan(0);
    for (const id of records) {
      await page.goto(`/w/${id}`);
      await expect(page.getByTestId('work-page')).toHaveAttribute('data-work-id', workId!);
    }
  });

  test('unknown places and records are a 404', async ({ page, allowProblems }) => {
    // The browser logs each 404 document as a failed load.
    allowProblems.value = true;
    for (const path of ['/place/no-such-place', '/place/U-999999', '/w/T-1', '/w/nonsense', '/firm/1', '/office/1']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      // Its own title, and a way on (review round 1, 9 Dec 2026): a search box for a mistyped number.
      await expect(page, path).toHaveTitle('পাতাটি পাওয়া যায়নি · দেশম্যাপ');
    }
    await page.getByTestId('not-found-search').getByRole('searchbox').fill('কাপাসিয়া');
    await page.getByTestId('not-found-search').getByRole('searchbox').press('Enter');
    await expect(page).toHaveURL(/\/search\?q=/);
  });
});

test.describe('lists and search', () => {
  test('a firm’s and an office’s works page on', async ({ page }) => {
    await page.goto(KAPASIA);
    await page.locator('[data-section=finished_recently] [data-testid=work-card] a').first().click();
    const firm = page.getByTestId('work-page').locator('a[href^="/firm/"]');
    if (await firm.count()) {
      await firm.click();
      await expect(page.getByTestId('firm-page')).toBeVisible();
      await expect(page.getByTestId('work-card').first()).toBeVisible();
      await page.goBack();
    }
    await page.getByTestId('work-page').locator('a[href^="/office/"]').click();
    await expect(page.getByTestId('office-page')).toBeVisible();
    const cards = page.getByTestId('work-card');
    await expect(cards.first()).toBeVisible();
    const before = await cards.count();
    expect(before).toBeLessThanOrEqual(20);
    const more = page.getByTestId('work-list-more');
    if (before === 20 && (await more.count())) {
      await more.click();
      await expect.poll(() => cards.count()).toBeGreaterThan(20);
    }
  });

  test('search finds places in both scripts and a tender number goes straight to its work', async ({ page }) => {
    await page.goto('/search?q=কাপাসিয়া');
    await expect(page.locator('a[href="/place/gazipur-kapasia"]')).toBeVisible();
    await page.goto('/search?q=Kapasia');
    await expect(page.locator('a[href="/place/gazipur-kapasia"]')).toBeVisible();
    await page.goto(KAPASIA);
    await page.locator('[data-section=tender_open] [data-testid=work-card] a').first().click();
    const tender = (await page.locator('#records li .font-mono').allTextContents()).find((id) => id.startsWith('T-'));
    test.skip(!tender, 'this work has no tender record');
    const url = page.url();
    await page.goto(`/search?q=${tender!.slice(2)}`);
    await expect(page).toHaveURL(url);
  });
});

test.describe('route stubs', () => {
  test('every route answers with its page', async ({ page }) => {
    const routes: [string, string][] = [
      ['/search', 'খুঁজুন'],
      ['/following', 'যা অনুসরণ করছেন'],
      ['/me', 'আমার পাতা'],
      ['/admin', 'পর্যালোচনা'],
      ['/data', 'তথ্য কোথা থেকে আসে'],
      ['/about', 'দেশম্যাপ সম্পর্কে'],
      ['/corrections', 'ভুল জানান বা জবাব দিন'],
      ['/place/BD', 'বাংলাদেশ'],
      ['/place/DIV-3', 'ঢাকা বিভাগ'],
    ];
    for (const [path, title] of routes) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      await expect(page.getByRole('heading', { level: 1 }), path).toHaveText(title);
    }
  });

  test('/api/feed pages a section and explains a bad query', async ({ page }) => {
    // The page's own request context carries the preview cookie.
    const request = page.request;
    const ok = await request.get('/api/feed?place=U-166&section=under_way&limit=3', { headers: OWN_PAGE });
    expect(ok.status()).toBe(200);
    const first = await ok.json();
    expect(first.items).toHaveLength(3);
    expect(first.items[0].recordId).toMatch(/^[TCPLG]-/);
    expect(typeof first.nextCursor).toBe('string');
    const next = await (await request.get(`/api/feed?place=U-166&section=under_way&limit=3&cursor=${first.nextCursor}`, { headers: OWN_PAGE })).json();
    expect(next.items.map((w: { workId: string }) => w.workId)).not.toContain(first.items[0].workId);
    const bad = await request.get('/api/feed?place=U-166', { headers: OWN_PAGE });
    expect(bad.status()).toBe(400);
    expect(bad.headers()['content-type']).toContain('application/problem+json');
    expect((await request.get('/api/feed?place=U-999999&section=under_way', { headers: OWN_PAGE })).status()).toBe(404);
  });
});

test.describe('screenshots', () => {
  test('place and work pages, both languages and themes', async ({ page }, testInfo) => {
    test.slow();
    const device = testInfo.project.name;
    for (const lang of ['bn', 'en'] as const) {
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(`${KAPASIA}?lang=${lang}`);
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${SCREENSHOTS}/place-${lang}-${scheme}-${device}${PRODUCTION ? '-prod' : ''}.png` });
        await page.locator('[data-section=under_way]').scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SCREENSHOTS}/feed-${lang}-${scheme}-${device}.png` });
        await page.locator('[data-section=under_way] [data-testid=work-card] a').first().click();
        await expect(page.getByTestId('work-page')).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${SCREENSHOTS}/work-${lang}-${scheme}-${device}.png` });
      }
    }
  });
});
