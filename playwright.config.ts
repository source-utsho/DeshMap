import { defineConfig } from '@playwright/test';

// End-to-end tests run against the development server on port 3220 with the basemap tile server on
// 3221. Both are started here unless they are already running (then the running ones are used, and
// DESHMAP_PREVIEW_KEY in this shell must be the key that server was started with:
//   set -a; . ~/services/deshmap/deshmap.env; set +a; pnpm test:e2e ).
const PORT = 3220;
const BASE_URL = `http://127.0.0.1:${PORT}`;

// The gate is always on in these tests, so that it is tested. Without settings, a throwaway key is used.
export const PREVIEW_KEY = process.env.DESHMAP_PREVIEW_KEY || 'e2e-preview-key';

// The map needs WebGL. Headless Chromium has no GPU, so it is told to use its software renderer.
const WEBGL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Every page draws a map in software; more than a few at once and they starve each other.
  workers: process.env.CI ? 2 : 3,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: BASE_URL,
    locale: 'bn-BD',
    timezoneId: 'Asia/Dhaka',
    trace: 'retain-on-failure',
    launchOptions: { args: WEBGL_ARGS },
  },
  projects: [
    {
      // The phone the product is designed for first: 360×740, touch, a slow-4G-like connection.
      name: 'phone',
      use: {
        browserName: 'chromium',
        viewport: { width: 360, height: 740 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
      },
      metadata: { slowNetwork: true },
    },
    {
      name: 'desktop',
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
      metadata: { slowNetwork: false },
    },
  ],
  webServer: [
    {
      command: 'scripts/dev-tiles.sh',
      url: 'http://127.0.0.1:3221/bd-20261208/0/0/0.mvt',
      reuseExistingServer: true,
      timeout: 30_000,
    },
    {
      command: 'pnpm dev',
      url: `${BASE_URL}/api/health`,
      reuseExistingServer: true,
      timeout: 120_000,
      env: { DESHMAP_PREVIEW_KEY: PREVIEW_KEY },
    },
  ],
});
