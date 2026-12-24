import type { Page } from '@playwright/test';
import { TYPING_PAUSE_MS } from '../src/components/search/useInstantSearch';
import { expect, OWN_PAGE, PRODUCTION, SCREENSHOTS, setOffline, test } from './fixtures';

// The instant search overlay on the map (docs/SPEC.md §6): open from the pill, type, choose with
// the keyboard or a tap, recent searches kept on the device, Bangla from phonetic keyboards, the
// phone's back button, offline. Real data from `pub`: U-166 is Kapasia upazila (gazipur-kapasia).

const nfc = (s: string | null) => (s ?? '').normalize('NFC');

async function openSearch(page: Page, path = '/') {
  await page.goto(path);
  await page.getByTestId('search-pill').click();
  const input = page.getByTestId('search-input');
  await expect(input).toBeFocused();
  return input;
}

/** The overlay's results for a query, once they have arrived. */
async function typeAndWait(page: Page, text: string) {
  const input = page.getByTestId('search-input');
  await input.fill(text);
  await expect(page.getByTestId('search-panel')).toHaveAttribute('data-status', 'done', { timeout: 30_000 });
  return input;
}

test.describe('search overlay', () => {
  test('finds a place as it is typed, in Bangla, and selects it on the map', async ({ page }) => {
    await openSearch(page);
    await typeAndWait(page, 'কাপা');
    const first = page.locator('[data-kind=place]').first();
    await expect(first).toHaveAttribute('href', '/place/gazipur-kapasia');
    expect(nfc(await first.textContent())).toContain(nfc('কাপাসিয়া উপজেলা'));
    // The typed letters are marked.
    expect(nfc(await first.locator('mark').first().textContent())).toBe(nfc('কাপা'));
    // On the map a place is selected there (HomeShell passes onPlaceSelect); the link stays the
    // place page for a new tab or no script.
    await first.click();
    await expect(page).toHaveURL(/\/\?place=U-166$/);
    // য় is written both ways in the data (one code point or two).
    await expect(page.getByTestId('place-title')).toHaveText(/^কাপাসি(?:\u09DF|\u09AF\u09BC)া উপজেলা$/);
    await expect(page.getByTestId('search-overlay')).toBeHidden();
    // Back returns to the map as it was, not to a dead overlay entry.
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('search-overlay')).toBeHidden();
  });

  test('reads Bangla as phonetic keyboards write it: joiners, either য়, composing keys', async ({ page }) => {
    const input = await openSearch(page);
    // Avro writes a zero-width joiner in some words; the place is still found.
    await input.focus();
    await page.keyboard.insertText('কাপা\u200Dসি\u09DFা');
    await expect(page.getByTestId('search-panel')).toHaveAttribute('data-status', 'done', { timeout: 30_000 });
    await expect(page.locator('[data-kind=place]').first()).toHaveAttribute('href', '/place/gazipur-kapasia');
    // Enter while the keyboard is still composing a word belongs to the keyboard.
    await input.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })));
    await page.waitForTimeout(300);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('search-overlay')).toBeVisible();
  });

  test('the keyboard moves through results; Enter opens the active one', async ({ page }) => {
    const input = await openSearch(page, '/?lang=en');
    await typeAndWait(page, 'comilla');
    const first = page.locator('[role=option]').first();
    await expect(first).toContainText('Cumilla');
    await expect(first).toContainText('Also written “Comilla”');
    await expect(input).not.toHaveAttribute('aria-activedescendant');
    await page.keyboard.press('ArrowDown');
    const id = await first.getAttribute('id');
    await expect(input).toHaveAttribute('aria-activedescendant', id!);
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown');
    await expect(input).not.toHaveAttribute('aria-activedescendant', id!);
    await page.keyboard.press('ArrowUp');
    await expect(input).toHaveAttribute('aria-activedescendant', id!);
    await page.keyboard.press('Enter');
    // A place: selected on the map (its link, /place/cumilla, is for a new tab).
    await expect(page).toHaveURL(/\/\?place=D-\d+$/);
    await expect(page.getByTestId('place-title')).toContainText('Cumilla');
  });

  test('a type word with a place offers that place’s list, filtered', async ({ page }) => {
    await openSearch(page);
    await typeAndWait(page, 'কাপাসিয়া রাস্তা');
    const intent = page.locator('[data-kind=top]').first();
    await expect(intent).toHaveAttribute('href', '/place/gazipur-kapasia?type=road');
    expect(nfc(await intent.textContent())).toContain(nfc('কাপাসিয়া উপজেলায় রাস্তার কাজ'));
    await expect(page.locator('[data-kind=work]').first()).toBeVisible();
  });

  test('a tender number goes straight to its work', async ({ page }) => {
    const feed = await (await page.request.get('/api/feed?place=BD&section=tender_open&limit=1', { headers: OWN_PAGE })).json();
    const recordId: string = feed.items[0].recordId;
    test.skip(!recordId.startsWith('T-'), 'the first open tender has no tender record id');
    const input = await openSearch(page);
    await typeAndWait(page, recordId.slice(2));
    await expect(page.locator('[data-kind=top]').first()).toHaveAttribute('href', `/w/${recordId}`);
    await input.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/w/${recordId}$`));
    await expect(page.getByTestId('work-page')).toBeVisible();
  });

  test('keeps recent searches on the device, and forgets them on request', async ({ page }) => {
    const input = await openSearch(page);
    await expect(page.getByTestId('search-hint')).toBeVisible();
    await typeAndWait(page, 'gazipur');
    await input.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=gazipur/);
    await page.goto('/');
    await page.getByTestId('search-pill').click();
    const recent = page.getByTestId('search-recent');
    await expect(recent).toContainText('gazipur');
    // Nothing of it went to the server: it is in this browser's storage.
    expect(await page.evaluate(() => localStorage.getItem('deshmap.search.recent.v1'))).toContain('gazipur');
    // A recent search fills the box and searches again.
    await recent.getByRole('button', { name: 'gazipur', exact: true }).click();
    await expect(page.getByTestId('search-input')).toHaveValue('gazipur');
    await expect(page.getByTestId('search-panel')).toHaveAttribute('data-status', 'done', { timeout: 30_000 });
    await page.getByTestId('search-clear').click();
    await page.getByTestId('search-recent-clear').click();
    await expect(page.getByTestId('search-hint')).toBeVisible();
  });

  test('the phone’s back button closes the overlay and stays on the map', async ({ page }) => {
    await openSearch(page);
    await page.goBack();
    await expect(page.getByTestId('search-overlay')).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('shell')).toBeVisible();
  });

  test('says when it cannot search, and searches again once the connection is back', async ({ page, allowProblems }) => {
    // The browser logs the failed request.
    allowProblems.value = true;
    await openSearch(page);
    await setOffline(page, true);
    await page.getByTestId('search-input').fill('savar');
    await expect(page.getByTestId('search-error')).toBeVisible({ timeout: 30_000 });
    await setOffline(page, false);
    await page.getByTestId('search-error').getByRole('button').click();
    await expect(page.getByTestId('search-panel')).toHaveAttribute('data-status', 'done', { timeout: 30_000 });
    await expect(page.locator('[data-kind=place]').first()).toBeVisible();
  });

  test('answers a keystroke at once on a fast connection (budget 150 ms; printed)', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'the phone runs on a throttled connection (150 ms per round trip by itself)');
    await openSearch(page);
    const input = page.getByTestId('search-input');
    // Warm the server's statistics and the route, as a running server is.
    await typeAndWait(page, 'gazipur');
    const timings: number[] = [];
    const requests: number[] = [];
    const parts: string[] = [];
    for (const text of ['kapas', 'kapasi', 'kapasia', 'kapasia r', 'kapasia ro', 'kapasia roa', 'kapasia road', 'savar', 'savar sc', 'savar school']) {
      const ms = await page.evaluate(async (value) => {
        const el = document.querySelector<HTMLInputElement>('[data-testid=search-input]')!;
        const panel = document.querySelector('[data-testid=search-panel]')!;
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        const t0 = performance.now();
        setter.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise<void>((resolve) => {
          const done = () => panel.getAttribute('data-status') === 'done' && document.querySelector('[data-testid=search-results], [data-testid=search-none]');
          const check = () => (done() ? resolve() : requestAnimationFrame(check));
          requestAnimationFrame(check);
        });
        const end = performance.now();
        // Where the time went (Resource Timing): before the request (the typing pause), the request, after it (rendering).
        const entries = performance.getEntriesByType('resource').filter((e) => e.name.includes(`/api/search?q=${encodeURIComponent(value)}`)) as PerformanceResourceTiming[];
        const e = entries[entries.length - 1];
        return { total: end - t0, before: e ? e.startTime - t0 : NaN, request: e ? e.responseEnd - e.startTime : NaN, after: e ? end - e.responseEnd : NaN };
      }, text);
      timings.push(ms.total);
      requests.push(ms.request);
      parts.push(`${ms.before.toFixed(0)}+${ms.request.toFixed(0)}+${ms.after.toFixed(0)}`);
    }
    await expect(input).toHaveValue('savar school');
    const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const median = mid(timings);
    console.log(
      `search overlay, keystroke to results painted (bursts wait ${TYPING_PAUSE_MS} ms): median ${median.toFixed(0)} ms, max ${Math.max(...timings).toFixed(0)} ms; ` +
        `the request itself: median ${mid(requests).toFixed(0)} ms${PRODUCTION ? ' (production)' : ' (dev server)'}; before + request + after: ${parts.join(' ')}`,
    );
    // The budget is 150 ms; the server's share is held to it by src/lib/search/search.int.test.ts
    // (about 10-25 ms). Here the browser is measured as well, and on a test machine shared with other
    // work it is the browser that is starved (9 Dec 2026, load average 120 on 16 cores: request
    // 30-140 ms in the browser for 18-34 ms by curl). So the numbers are printed, and the test only
    // fails on a regression far beyond any load (a long debounce, a slow plan): production 300 ms.
    // The development server and its React are several times slower again: printed only.
    if (PRODUCTION) expect(median).toBeLessThan(300);
  });
});

test.describe('search overlay screenshots', () => {
  test('empty, recent and results, both languages and themes', async ({ page }, testInfo) => {
    test.slow();
    const device = testInfo.project.name;
    for (const lang of ['bn', 'en'] as const) {
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(`/?lang=${lang}`);
        await page.evaluate(() => localStorage.removeItem('deshmap.search.recent.v1'));
        await page.getByTestId('search-pill').click();
        await expect(page.getByTestId('search-hint')).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${SCREENSHOTS}/search-overlay-empty-${lang}-${scheme}-${device}.png` });

        await typeAndWait(page, lang === 'bn' ? 'কাপাসিয়া রাস্তা' : 'kapasia road');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${SCREENSHOTS}/search-overlay-results-${lang}-${scheme}-${device}.png` });

        await typeAndWait(page, lang === 'bn' ? 'সাভার' : 'Comilla');
        await page.screenshot({ path: `${SCREENSHOTS}/search-overlay-place-${lang}-${scheme}-${device}.png` });

        await typeAndWait(page, 'zzqx');
        await page.screenshot({ path: `${SCREENSHOTS}/search-overlay-none-${lang}-${scheme}-${device}.png` });

        // A pick and a query make the recent list.
        await typeAndWait(page, lang === 'bn' ? 'গাজীপুর' : 'Gazipur');
        await page.locator('[data-kind=place]').first().click();
        await expect(page.getByTestId('place-title')).toBeVisible();
        await page.goto(`/?lang=${lang}`);
        await page.getByTestId('search-pill').click();
        await expect(page.getByTestId('search-recent')).toBeVisible();
        await page.screenshot({ path: `${SCREENSHOTS}/search-overlay-recent-${lang}-${scheme}-${device}.png` });
      }
    }
  });
});
