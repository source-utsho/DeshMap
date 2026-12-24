import { expect, test as base, type CDPSession, type Page } from '@playwright/test';
import { PREVIEW_KEY } from '../playwright.config';
import { testIp } from '../src/lib/contrib/testing/e2e';

export { expect, PREVIEW_KEY };
export const SCREENSHOTS = 'e2e/screenshots';

/**
 * What a browser adds to a request from one of the site's own pages. The site's JSON and tiles
 * answer only such requests (card ND1); a test that asks them directly says it comes from a page.
 */
export const OWN_PAGE = { 'sec-fetch-site': 'same-origin' } as const;

/** Chrome DevTools' "Slow 4G": 1.6 Mbit/s down, 750 kbit/s up, 150 ms latency. */
const SLOW_4G = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };

/** The DevTools session that slows the phone's network, per page, so going offline can go through it too. */
const throttles = new WeakMap<Page, CDPSession>();

/**
 * Cuts the connection (or restores it) for the page and its service worker. On the phone the
 * slow-4G setting lives in its own DevTools session, which would otherwise keep the page online.
 */
export async function setOffline(page: Page, offline: boolean): Promise<void> {
  await page.context().setOffline(offline);
  const throttle = throttles.get(page);
  if (throttle) await throttle.send('Network.emulateNetworkConditions', { ...SLOW_4G, offline });
}

/** True when the tests run against `next start` (E2E_PROD=1), false against `next dev`. */
export const PRODUCTION = process.env.E2E_PROD === '1';

interface Fixtures {
  /** Console errors and uncaught exceptions seen on the page. Checked after every test. */
  problems: string[];
  /** Requests that left the site's own origin. Checked after every test. */
  thirdParty: string[];
  /** Set to true in a test that expects a failing request to be logged by the browser. */
  allowProblems: { value: boolean };
}

// Playwright calls the second argument of a fixture "use"; it is named "provide" here because the
// React lint rule takes any function called "use" for a hook.
export const test = base.extend<Fixtures>({
  allowProblems: async ({}, provide) => {
    await provide({ value: false });
  },
  problems: async ({}, provide) => {
    await provide([]);
  },
  thirdParty: async ({}, provide) => {
    await provide([]);
  },

  // Every test starts inside the preview gate, like a visitor who was given the key.
  context: async ({ context, baseURL }, provide) => {
    const response = await context.request.get(`${baseURL}/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
    expect(response.status(), 'the preview key must be accepted (is DESHMAP_PREVIEW_KEY the running server’s key?)').toBe(303);
    // Each test is its own visitor: every run on this machine would otherwise share one address, and
    // the feed's limit (200 requests in ten minutes) is reached by one full run of the suite.
    await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
    await provide(context);
  },

  page: async ({ page, baseURL, problems, thirdParty, allowProblems }, provide, testInfo) => {
    const origin = new URL(baseURL as string).origin;
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console: ${message.text()}`);
    });
    page.on('pageerror', (error) => problems.push(`exception: ${error.message}`));
    page.on('request', (request) => {
      const url = request.url();
      if (url.startsWith('data:') || url.startsWith('blob:')) return;
      if (new URL(url).origin !== origin) thirdParty.push(url);
    });

    if (testInfo.project.metadata.slowNetwork) {
      // Playwright has no network throttling of its own; Chromium's DevTools protocol does.
      const devtools = await page.context().newCDPSession(page);
      await devtools.send('Network.enable');
      await devtools.send('Network.emulateNetworkConditions', SLOW_4G);
      throttles.set(page, devtools);
    }

    // A test acts like a visitor who waits until the page answers: on the throttled phone the HTML
    // arrives long before the script that makes the sheet and the buttons work.
    for (const method of ['goto', 'reload'] as const) {
      const original = page[method].bind(page) as (...args: unknown[]) => ReturnType<Page['goto']>;
      (page as unknown as Record<string, unknown>)[method] = async (...args: unknown[]) => {
        const response = await original(...args);
        await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 60_000 });
        return response;
      };
    }

    await provide(page);

    // The whole product must work from its own origin, and quietly.
    expect(thirdParty, 'requests to other hosts').toEqual([]);
    if (!allowProblems.value) expect(problems, 'console errors').toEqual([]);
  },
});

/**
 * A screenshot of the whole page, however tall. Chromium's software renderer (SwiftShader, used
 * here for WebGL) draws a capture into textures of at most 8,192 pixels; past that a plain
 * full-page capture repeats the top of the page. So the page is captured in slices and put
 * back together.
 */
export async function fullPageScreenshot(page: Page, path: string): Promise<void> {
  const { width, height, scale } = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    height: document.documentElement.scrollHeight,
    scale: window.devicePixelRatio,
  }));
  const slice = Math.floor(3000 / scale) * scale; // well under 8,192 device pixels
  const parts: { input: Buffer; top: number; left: number }[] = [];
  for (let y = 0; y < height; y += slice) {
    const input = await page.screenshot({ fullPage: true, clip: { x: 0, y, width, height: Math.min(slice, height - y) } });
    parts.push({ input, top: Math.round(y * scale), left: 0 });
  }
  const { default: sharp } = await import('sharp');
  await sharp({ create: { width: Math.round(width * scale), height: Math.round(height * scale), channels: 4, background: '#ffffff' } })
    .composite(parts)
    .png()
    .toFile(path);
}

/** Waits until the map has drawn its first tiles. */
export async function mapReady(page: Page): Promise<void> {
  await expect(page.getByTestId('map')).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
}

/**
 * Runs once the map has drawn its last frame: one more frame is asked for and its `idle` awaited.
 * `mapIdle` can answer while the labels of the last move are still fading in (`loaded()` is true
 * then), and those frames were counted as the map drawn again (live-map.spec.ts, 20 Dec 2026).
 */
export async function mapAtRest(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const map = window.__deshmap!.getMap();
        map.once('idle', () => resolve());
        map.triggerRepaint();
      }),
  );
}

/** Runs once the map has nothing left to load or draw. */
export async function mapIdle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const map = window.__deshmap!.getMap();
        if (map.loaded() && !map.isMoving()) resolve();
        else map.once('idle', () => resolve());
      }),
  );
}

/** Label layers of places in Bangladesh (src/lib/map/style.ts), and of places abroad. */
export const HOME_LABELS = ['places_locality_capitals', 'places_locality', 'places_country'];
export const ABROAD_LABELS = ['places_locality_abroad', 'places_region'];

/** The names on the place labels currently drawn (by default the country and Bangladesh's places). */
export async function drawnPlaceNames(page: Page, layers: string[] = HOME_LABELS): Promise<string[]> {
  return page.evaluate(
    (ids) =>
      window
        .__deshmap!.getMap()
        .queryRenderedFeatures({ layers: ids })
        .map((feature) => String(feature.properties.name)),
    layers,
  );
}
