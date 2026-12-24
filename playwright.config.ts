import { execFileSync } from 'node:child_process';
import { defineConfig } from '@playwright/test';

// End-to-end tests run against the development server on port 3220 with the basemap tile server on
// 3221. Both are started here unless they are already running (then the running ones are used, and
// DESHMAP_PREVIEW_KEY in this shell must be the key that server was started with:
//   set -a; . ~/services/deshmap/deshmap.env; set +a; pnpm test:e2e ).
//
// E2E_PROD=1 runs them against a production build instead (`next build && next start`, same port):
// what only a production build does — offline loading through the service worker, for one — is
// then tested fully. Stop a running `pnpm dev` first, or it is the one that gets tested.
const PRODUCTION = process.env.E2E_PROD === '1';
// E2E_PORT lets several working copies test side by side (each runs its own server).
const PORT = Number(process.env.E2E_PORT || 3220);
const BASE_URL = `http://127.0.0.1:${PORT}`;

// The deployed site (deshmap-web.service) listens on 3220 too. These tests sign in as a moderator
// and approve contributions: they must never run against it (review round 1, 9 Dec 2026). Refuse
// the port while that service runs; test on another one (E2E_PORT) or stop it.
function productionServiceRunning(): boolean {
  try {
    return execFileSync('systemctl', ['--user', 'is-active', 'deshmap-web'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() === 'active';
  } catch {
    return false;
  }
}
if (PORT === 3220 && productionServiceRunning()) {
  throw new Error('deshmap-web.service (the deployed site) is running on port 3220: run the e2e tests with E2E_PORT=<another port>.');
}

// E2E_NET1=1 runs the network step 1 tests (e2e/net1-*.spec.ts but net1-off) against a server with
// DESHMAP_NET_PAGES_FEED=on, and only those. Without it the switch is forced off, the net1 tests
// are skipped and net1-off checks that nothing a visitor sees has changed. A server already running
// is reused, so stop one started with the switch the other way first.
const NET1 = process.env.E2E_NET1 === '1';
const NET1_TESTS = /net1-(?!off)[^/]*\.spec\.ts$/;

// The gate is always on in these tests, so that it is tested. Without settings, a throwaway key is used.
export const PREVIEW_KEY = process.env.DESHMAP_PREVIEW_KEY || 'e2e-preview-key';

// The map needs WebGL. Headless Chromium has no GPU, so it is told to use its software renderer.
const WEBGL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export default defineConfig({
  testDir: './e2e',
  ...(NET1 ? { testMatch: NET1_TESTS } : { testIgnore: NET1_TESTS }),
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Every page draws a map in software; more than a few at once and they starve each other.
  workers: process.env.CI ? 2 : 3,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  // No HTML report by default: its bundled viewer scripts land in the working tree, where `pnpm lint`
  // reads them. Failures keep a trace in test-results/ (pnpm exec playwright show-trace …).
  // For the HTML report: pnpm test:e2e --reporter=html (then delete playwright-report/ before linting).
  reporter: [['list']],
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
      command: PRODUCTION ? `pnpm build && pnpm start --hostname 127.0.0.1 --port ${PORT}` : `pnpm exec next dev --hostname 127.0.0.1 --port ${PORT}`,
      url: `${BASE_URL}/api/health`,
      reuseExistingServer: true,
      timeout: PRODUCTION ? 400_000 : 120_000,
      // DESHMAP_ORIGIN: the test server's own. With the settings loaded it is the deployed site's,
      // and a browser's POST from the test server (Origin http://127.0.0.1:<port>) was refused 403
      // by requireSameOrigin: every photo upload in capture, photo-shows and contrib-api (25 Dec 2026).
      env: { DESHMAP_PREVIEW_KEY: PREVIEW_KEY, DESHMAP_NET_PAGES_FEED: NET1 ? 'on' : 'off', DESHMAP_ORIGIN: BASE_URL },
    },
  ],
});
