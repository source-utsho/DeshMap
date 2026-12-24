import { gzipSync } from 'node:zlib';
import type { APIRequestContext, Browser, BrowserContext, Page } from '@playwright/test';
import { expect, mapReady, OWN_PAGE, PREVIEW_KEY, PRODUCTION, SCREENSHOTS, test } from './fixtures';
import { testIp } from '../src/lib/contrib/testing/e2e';

// Network step 1, card C5 (docs/specs/network-1-pages-feed/SPEC.md A14, A25): the feed's first
// page comes from the server. With scripts off, `/?place=…&pane=stories` already shows the first
// Now items as links to their works; when the scripts arrive the live list takes over in place,
// with no jump, no flash and no second copy. On a wide screen the sheet has a Feed button that
// opens the feed's dialog. Runs with E2E_NET1=1 (the switch on); off, e2e/net1-off.spec.ts.

const PLACE = 'U-166'; // Kapasia upazila: tenders and contracts most days
const FIRST = `/?place=${PLACE}&pane=stories`;
const SHOTS = process.env.E2E_SHOTS ?? SCREENSHOTS;

type Screen = { width: number } | null;
const phoneOnly = (viewport: Screen) => test.skip((viewport?.width ?? 0) >= 1024, 'checked at 360 px');
const wideOnly = (viewport: Screen) => test.skip((viewport?.width ?? 0) < 1024, 'checked at 1440 px');

interface Answer {
  items: { type: 'event' | 'fold'; card?: { recordId: string } }[];
  thin?: true;
  fallback?: Answer;
}

/** The record ids of the events /api/now answers for the place (its wider area's when it has none). */
async function apiOrder(request: APIRequestContext): Promise<string[]> {
  const res = await request.get(`/api/now?place=${PLACE}&reach=upazila`, { headers: { ...OWN_PAGE, 'x-real-ip': testIp() } });
  expect(res.status()).toBe(200);
  const answer = (await res.json()) as Answer;
  const shown = answer.thin && answer.items.length === 0 && answer.fallback ? answer.fallback : answer;
  return shown.items.flatMap((i) => (i.type === 'event' && i.card ? [i.card.recordId] : []));
}

/** A visitor without JavaScript, inside the preview gate, on the test's own screen size. */
async function noScripts(browser: Browser, baseURL: string | undefined, viewport: { width: number; height: number } | null): Promise<BrowserContext> {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    baseURL,
    viewport: viewport ?? undefined,
    locale: 'bn-BD',
    timezoneId: 'Asia/Dhaka',
    extraHTTPHeaders: { 'x-real-ip': testIp() },
  });
  await context.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`);
  return context;
}

async function firstTops(page: Page, scope: string): Promise<number[]> {
  return page.locator(`[data-testid="${scope}"] [data-testid="now-item"]`).evaluateAll((els) => els.slice(0, 3).map((el) => Math.round(el.getBoundingClientRect().top)));
}

test.describe('network step 1: the first page from the server', () => {
  for (const lang of ['bn', 'en'] as const) {
    test(`scripts off (${lang}): the first Now items are there, as links to their works`, async ({ browser, baseURL, viewport }) => {
      phoneOnly(viewport);
      const context = await noScripts(browser, baseURL, viewport);
      try {
        const order = await apiOrder(context.request);
        test.skip(order.length === 0, 'Kapasia has no Now events in the record today');
        const page = await context.newPage();
        await page.goto(`${FIRST}&lang=${lang}`);
        const first = page.getByTestId('now-first');
        await expect(first).toBeVisible();
        await expect(page.getByTestId('now-view')).toHaveCount(0);
        const items = first.getByTestId('now-item');
        // The same items in the same order as the live feed's first answer (A14).
        expect(await items.evaluateAll((els) => els.map((el) => el.getAttribute('data-record-id')))).toEqual(order);
        const link = items.first().getByTestId('now-item-link');
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute('href', `/s/${order[0]}`);
        await expect(items.first().getByTestId('now-item-kind')).toHaveText(lang === 'bn' ? /নতুন টেন্ডার|চুক্তি সই|শেষের তারিখ পার/ : /New tender|Contract signed|End date passed/);
        await expect(page.getByTestId('rail-stories')).toHaveAttribute('aria-selected', 'true');
        // What only scripts can work is not drawn: nothing here looks tappable and does nothing.
        const dead = first.locator('[data-needs-script]');
        expect(await dead.count()).toBeGreaterThan(0);
        expect(await dead.evaluateAll((els) => els.filter((el) => getComputedStyle(el).display !== 'none').length)).toBe(0);
        await expect(first.getByRole('button')).toHaveCount(0);
        await page.screenshot({ path: `${SHOTS}/net1-first-noscript-${lang}.png` });
        // A link opens the work's story, without any script.
        await link.click();
        await expect(page).toHaveURL(new RegExp(`/s/${order[0]}`));
      } finally {
        await context.close();
      }
    });
  }

  test('scripts on: the live list takes over in place, with no jump, flash or second copy', async ({ page, browser, baseURL, viewport }) => {
    phoneOnly(viewport);
    const context = await noScripts(browser, baseURL, viewport);
    try {
      test.skip((await apiOrder(context.request)).length === 0, 'Kapasia has no Now events in the record today');
    } finally {
      await context.close();
    }

    // Every frame from the first paint: is the server's copy up, does the live list have items, and
    // where are the first items on screen. The server's copy with scripts on is the reference: it
    // keeps the room of the controls and of "Pages to follow" that the live feed then fills (a
    // browser without scripts does not draw them, so its items sit higher: not this hand-over).
    await page.addInitScript(() => {
      const frames: { first: boolean; live: number; top: number | null; tops: number[]; fonts?: string }[] = [];
      (window as unknown as { __frames: typeof frames }).__frames = frames;
      const sample = () => {
        const slot = document.querySelector('[data-testid="now-first"]');
        const live = document.querySelectorAll('[data-testid="now-view"] [data-testid="now-item"]').length;
        const items = [...((slot ?? document.querySelector('[data-testid="now-view"]'))?.querySelectorAll('[data-testid="now-item"]') ?? [])].slice(0, 3);
        const tops = items.map((el) => Math.round(el.getBoundingClientRect().top));
        frames.push({ first: !!slot, live, top: tops.length ? tops[0] : null, tops, fonts: document.fonts.status });
        if (frames.length < 4000) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    const asked: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/now?')) asked.push(r.url());
    });

    await page.goto(FIRST);
    const early = await page.getByTestId('now-first').count();
    await page.screenshot({ path: `${SHOTS}/net1-first-js-early.png` });
    await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
    await expect(page.getByTestId('now-first')).toHaveCount(0);
    // "Pages to follow" arrives into the room kept for it: that must not move the list either.
    await expect(page.getByTestId('suggest-card').first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${SHOTS}/net1-first-js-late.png` });
    console.log(`server copy up at hydration: ${early ? 'yes' : 'no'}`);

    const frames = await page.evaluate(() => (window as unknown as { __frames: { first: boolean; live: number; top: number | null; tops: number[]; fonts?: string }[] }).__frames);
    const shown = frames.filter((f) => f.top !== null);
    console.log(`frames where something changed: ${JSON.stringify(shown.filter((f, i) => i === 0 || f.top !== shown[i - 1].top || f.first !== shown[i - 1].first))}`);
    expect(shown.length).toBeGreaterThan(0);
    // Never both copies at once, never nothing once something was shown, never anywhere else.
    expect(frames.filter((f) => f.first && f.live > 0)).toEqual([]);
    const from = frames.findIndex((f) => f.top !== null);
    expect(frames.slice(from).filter((f) => f.top === null)).toEqual([]);
    // Where the first item sits once the page's fonts are in (before, the fallback font's line
    // heights move every text on the map route alike, the sheet's too: not this card's hand-over).
    // One place only, in the server's copy and in the live list alike.
    const settled = shown.filter((f) => f.fonts === 'loaded');
    expect(settled.some((f) => f.first)).toBe(true);
    expect([...new Set(settled.map((f) => f.top))]).toHaveLength(1);
    // And the hand-over itself: the frame before it and the frame after it agree, item by item.
    const over = frames.findIndex((f) => !f.first && f.top !== null);
    expect(over).toBeGreaterThan(0);
    expect(frames[over].tops).toEqual(frames[over - 1].tops);
    expect(await firstTops(page, 'now-view')).toEqual(frames[over - 1].tops);
    // The live list took the server's page: it did not ask for it again.
    expect(asked).toEqual([]);
  });

  test('wide screen: the sheet’s Feed button opens the feed as a dialog', async ({ page, viewport }) => {
    wideOnly(viewport);
    await page.goto(`/?place=${PLACE}`);
    await mapReady(page);
    await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
    const button = page.getByTestId('sheet-feed-link');
    await expect(button).toBeVisible();
    await expect(button).toHaveText(/ফিড/);
    await expect(button).toHaveAttribute('href', FIRST);
    await page.screenshot({ path: `${SHOTS}/net1-first-feed-button.png` });
    await page.evaluate(() => void ((window as unknown as { __stay: number }).__stay = 1));
    await button.click();
    const dialog = page.getByTestId('pane-stories');
    await expect(dialog).toHaveAttribute('role', 'dialog');
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/pane=stories/);
    await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
    // Opened in place, not by loading the page again.
    expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);
    await page.screenshot({ path: `${SHOTS}/net1-first-feed-dialog.png` });
    await page.keyboard.press('Escape');
    await expect(page).not.toHaveURL(/pane=stories/);
  });

  test('wide screen, scripts off: the address opens the feed as a dialog with the first items', async ({ browser, baseURL, viewport }) => {
    wideOnly(viewport);
    const context = await noScripts(browser, baseURL, viewport);
    try {
      const page = await context.newPage();
      await page.goto(`${FIRST}&lang=en`);
      await expect(page.getByTestId('now-first').getByTestId('now-item').first()).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/net1-first-noscript-wide-en.png` });
    } finally {
      await context.close();
    }
  });

  test('phone: no Feed button in the sheet (the rail has it)', async ({ page, viewport }) => {
    phoneOnly(viewport);
    await page.goto(`/?place=${PLACE}`);
    // In the HTML for every screen, shown from 1024 px only.
    await expect(page.getByTestId('sheet-feed-link')).toBeAttached();
    await expect(page.getByTestId('sheet-feed-link')).toBeHidden();
    await expect(page.getByTestId('rail-stories')).toBeVisible();
  });

  test('first-load JavaScript of / and of the feed’s address stays within 170 KB gzipped', async ({ page }) => {
    test.skip(!PRODUCTION, 'only a production build has its real bundles');
    wideOnly(page.viewportSize());
    for (const path of ['/', FIRST]) {
      const html = await (await page.request.get(path)).text();
      const scripts = [...new Set([...html.matchAll(/<script([^>]*)src="([^"]+)"([^>]*)>/g)].filter((m) => !/nomodule/i.test(m[1] + m[3])).map((m) => m[2]))];
      let total = 0;
      for (const src of scripts) total += gzipSync(await (await page.request.get(src)).body(), { level: 9 }).length;
      console.log(`JS on ${path}: ${(total / 1024).toFixed(1)} KB gzip in ${scripts.length} files; HTML ${(gzipSync(html, { level: 9 }).length / 1024).toFixed(1)} KB gzip`);
      expect(total / 1024).toBeLessThanOrEqual(170);
    }
  });
});
