import { expect, test as base, type Page } from '@playwright/test';
import { PREVIEW_KEY } from '../playwright.config';

export { expect, PREVIEW_KEY };
export const SCREENSHOTS = 'e2e/screenshots';

/** Chrome DevTools' "Slow 4G": 1.6 Mbit/s down, 750 kbit/s up, 150 ms latency. */
const SLOW_4G = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };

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
    }

    await provide(page);

    // The whole product must work from its own origin, and quietly.
    expect(thirdParty, 'requests to other hosts').toEqual([]);
    if (!allowProblems.value) expect(problems, 'console errors').toEqual([]);
  },
});

/** Waits until the map has drawn its first tiles. */
export async function mapReady(page: Page): Promise<void> {
  await expect(page.getByTestId('map')).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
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

/** The names on the place labels currently drawn. */
export async function drawnPlaceNames(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    window
      .__deshmap!.getMap()
      .queryRenderedFeatures({ layers: ['places_locality', 'places_country'] })
      .map((feature) => String(feature.properties.name)),
  );
}
