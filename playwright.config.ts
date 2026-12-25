import { execFileSync } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// End-to-end tests run against the development server on port 3220 with the basemap tile server on
// 3221. Both are started here unless they are already running (then the running ones are used, and
// DESHMAP_PREVIEW_KEY in this shell must be the key that server was started with:
//   set -a; . ~/services/deshmap/deshmap.env; set +a; pnpm test:e2e ).
// With posts on (E2E_NET3, E2E_POSTS below) a site that is already running stops the run instead.
//
// E2E_PROD=1 runs them against a production build instead (`next build && next start`, same port):
// what only a production build does — offline loading through the service worker, for one — is
// then tested fully. Stop a running `pnpm dev` first, or it is the one that gets tested.
// E2E_BUILT=1 beside it starts the build that is there already: the switches below are read when the
// site starts, so one build serves every set of them.
const PRODUCTION = process.env.E2E_PROD === '1';
const BUILT = process.env.E2E_BUILT === '1';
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

// E2E_NET2=1 runs the network step 2 tests (e2e/net2-*.spec.ts but net2-off) against a server with
// both network switches on, and only those (docs/specs/network-2-sign-up/PLAN.md §5). Email codes
// go to an outbox folder under the test output, text codes come back on the screen (the server
// always has a preview key here), and the contact key is made at random once per run, so no mark a
// test makes can equal a real person's. It is kept in this process's settings so the workers, which
// load this file again, use the same key as the server (src/lib/auth/testing/e2e.ts reads it).
const NET2 = process.env.E2E_NET2 === '1';
const NET2_TESTS = /net2-(?!off)[^/]*\.spec\.ts$/;

// E2E_NET3=1 runs the network step 3 tests (e2e/net3-*.spec.ts but net3-off) against a server with
// all three network switches on, step 2's settings and Chromium's fake camera, and only those
// (docs/specs/network-3-posts/PLAN.md §5). Every other run forces DESHMAP_NET_POSTS off; net3-off
// runs in the normal suite and with E2E_NET2=1, and checks that nothing of the step is there.
//
// E2E_POSTS=on, beside E2E_NET1=1 or E2E_NET2=1, runs the tests of steps 1 and 2 with posts on (and
// sign-up, without which posts do nothing). Alone it runs the normal suite: steps 1 and 2 are off
// there, so net3-off checks that the switch does nothing by itself.
const NET3 = postsFlag('E2E_NET3', '1');
const NET3_TESTS = /net3-(?!off)[^/]*\.spec\.ts$/;
const NET3_OFF = /net3-off\.spec\.ts$/;
const POSTS = postsFlag('E2E_POSTS', 'on') || NET3;

/** These two count as written here or are left out. With any other value (E2E_POSTS=1) a run would leave posts off, pass, and prove nothing. */
function postsFlag(name: 'E2E_NET3' | 'E2E_POSTS', on: string): boolean {
  const value = process.env[name];
  if (value && value !== on) throw new Error(`${name}="${value}" switches nothing on: write ${name}=${on}, or leave it out.`);
  return value === on;
}

// These tests post, report and remove: never in the live database (`deshmap`), and never in one
// this file cannot name. Without a name postgres takes the user's, which is the same word; and
// postgres.js opens the database of a `database` parameter (…?database=…), whatever the path says.
if (POSTS) {
  const url = process.env.DATABASE_URL;
  const address = url && URL.canParse(url) ? new URL(url) : undefined;
  const database = address ? decodeURIComponent(address.pathname.slice(1)) : '';
  const parameter = address?.searchParams.has('database');
  if (parameter || !database || database === 'deshmap') {
    const named = parameter ? 'one in a `database` parameter, which counts before the path' : database ? `"${database}"` : 'none';
    throw new Error(`With posts on, DATABASE_URL must name a scratch database in its path (scripts/x4-scratch-db.sh), never the live one; it names ${named}.`);
  }
}

// Sign-up, with step 2's settings: for steps 2 and 3, and for step 1 when it is run with posts on.
const SIGNUP = NET2 || NET3 || (NET1 && POSTS);
// Facebook is a fake (e2e/fake-facebook.mjs) on 127.0.0.1, port E2E_FB_PORT or E2E_PORT + 500, with
// an app id and secret made at random for the run: no test reaches facebook.com.
if (SIGNUP) {
  process.env.E2E_CONTACT_KEY ||= randomBytes(32).toString('hex');
  process.env.E2E_OUTBOX_DIR ||= join(process.cwd(), 'test-results', 'net2-outbox');
  process.env.E2E_FB_PORT ||= String(PORT + 500);
  process.env.E2E_FB_APP_ID ||= `9${randomInt(1e13, 1e14)}`;
  process.env.E2E_FB_APP_SECRET ||= randomBytes(16).toString('hex');
}
const FAKE_FB = `http://127.0.0.1:${process.env.E2E_FB_PORT}`;
const NET2_ENV: Record<string, string> = SIGNUP
  ? {
      DESHMAP_NET_SIGNUP: 'on',
      DESHMAP_CONTACT_KEY: process.env.E2E_CONTACT_KEY!,
      DESHMAP_EMAIL_TRANSPORT: 'file',
      DESHMAP_OUTBOX_DIR: process.env.E2E_OUTBOX_DIR!,
      // The file sender works in a production build (E2E_PROD=1) only with this marker.
      DESHMAP_E2E: '1',
      DESHMAP_SMS_TRANSPORT: 'screen',
      DESHMAP_FB_APP_ID: process.env.E2E_FB_APP_ID!,
      DESHMAP_FB_APP_SECRET: process.env.E2E_FB_APP_SECRET!,
      DESHMAP_FB_DIALOG_URL: FAKE_FB,
      DESHMAP_FB_GRAPH_URL: FAKE_FB,
    }
  : { DESHMAP_NET_SIGNUP: 'off' };

// E2E_ABOUT=1 runs the "about here" tests (e2e/about-*.spec.ts but about-off) against a server with
// DESHMAP_ABOUT_HERE=on, and only those (docs/specs/about-here/PLAN.md §5). Without it the switch is
// forced off and about-off checks that nothing a visitor sees has changed. Either way the server is
// given the same made-up markers: the tests write the file named here (e2e/fixtures.ts
// writeAboutFixture), as `pub` has none until their gate opens. The path is kept in this process's
// settings so the workers, which load this file again, write where the server reads.
const ABOUT = process.env.E2E_ABOUT === '1';
const ABOUT_TESTS = /about-(?!off)[^/]*\.spec\.ts$/;
process.env.E2E_ABOUT_FIXTURE ||= join(process.cwd(), 'test-results', 'about-fixture.json');
const ABOUT_ENV: Record<string, string> = {
  DESHMAP_ABOUT_HERE: ABOUT ? 'on' : 'off',
  ...(NET1 || NET2 || NET3 ? {} : { DESHMAP_E2E: '1', E2E_ABOUT_FIXTURE: process.env.E2E_ABOUT_FIXTURE }),
};

// Browser tests must not write to the live database (docs/ARCHITECTURE.md "Browser tests never write
// to the live database"): with E2E_DB=read-only, the default for E2E_ABOUT, the database in
// DATABASE_URL is opened read-only (for the server this file starts and for the tests' own reads)
// and rate limits are counted in the server's memory. E2E_DB=live is left for the suites that must
// write (contributions, accounts, moderation, network step 2): they write to DATABASE_URL's database.
// With posts on that is never the live one (above).
// A server already running on E2E_PORT is reused as it was started: this file cannot check it.
const E2E_DB = process.env.E2E_DB?.trim() || (ABOUT ? 'read-only' : 'live');
// a misspelt value must not quietly mean the live database
if (E2E_DB !== 'read-only' && E2E_DB !== 'live') throw new Error(`E2E_DB must be "read-only" or "live", not "${E2E_DB}"`);
const READ_ONLY = E2E_DB === 'read-only';
const RO_OPTION = 'default_transaction_read_only=on';
if (READ_ONLY && process.env.DATABASE_URL && !process.env.DATABASE_URL.includes(RO_OPTION)) {
  // postgres (src/lib/db) sends an unknown URL parameter as a setting of the session
  process.env.DATABASE_URL += `${process.env.DATABASE_URL.includes('?') ? '&' : '?'}${RO_OPTION}`;
}
const READ_ONLY_ENV: Record<string, string> = READ_ONLY ? { DESHMAP_E2E: '1', DESHMAP_RATE_LIMIT: 'memory' } : {};

// The gate is always on in these tests, so that it is tested. Without settings, a throwaway key is used.
export const PREVIEW_KEY = process.env.DESHMAP_PREVIEW_KEY || 'e2e-preview-key';

// The map needs WebGL. Headless Chromium has no GPU, so it is told to use its software renderer.
const WEBGL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
// Chromium's made-up camera picture, allowed without asking (as e2e/camera.spec.ts): posts take photos.
const FAKE_CAMERA_ARGS = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];

// The map's budget is kept with sign-up on and with posts on too: e2e/map-budget.spec.ts is in both sets.
const BUDGET = /map-budget\.spec\.ts$/;

// One step's tests, or all that belong to no step's switched-on set.
const SELECTED = NET3
  ? { testMatch: [NET3_TESTS, BUDGET] }
  : NET2
    ? { testMatch: [NET2_TESTS, BUDGET, ...(POSTS ? [] : [NET3_OFF])] }
    : NET1
      ? { testMatch: NET1_TESTS }
      : ABOUT
        ? { testMatch: ABOUT_TESTS }
        : { testIgnore: [NET1_TESTS, NET2_TESTS, NET3_TESTS, ABOUT_TESTS] };

export default defineConfig({
  testDir: './e2e',
  ...SELECTED,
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
    launchOptions: { args: NET3 ? [...WEBGL_ARGS, ...FAKE_CAMERA_ARGS] : WEBGL_ARGS },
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
      command: PRODUCTION ? `${BUILT ? '' : 'pnpm build && '}pnpm start --hostname 127.0.0.1 --port ${PORT}` : `pnpm exec next dev --hostname 127.0.0.1 --port ${PORT}`,
      url: `${BASE_URL}/api/health`,
      // With posts on, this run's own: one that is already there may be on any database, the live one too.
      reuseExistingServer: !POSTS,
      timeout: PRODUCTION ? 400_000 : 120_000,
      // DESHMAP_ORIGIN blank ("none configured"): the server takes the host each request came to.
      // With the settings loaded it was the deployed site's, and every POST from a test page was
      // refused 403 (25 Dec 2026). Not BASE_URL: auth-passkey runs on localhost, not 127.0.0.1.
      env: {
        DESHMAP_PREVIEW_KEY: PREVIEW_KEY,
        DESHMAP_NET_PAGES_FEED: NET1 || NET2 || NET3 ? 'on' : 'off',
        DESHMAP_NET_POSTS: POSTS ? 'on' : 'off',
        DESHMAP_ORIGIN: '',
        ...ABOUT_ENV,
        ...NET2_ENV,
        ...READ_ONLY_ENV,
      },
    },
    // Started fresh each run (never reused): it must hold this run's app secret.
    ...(SIGNUP
      ? [
          {
            command: 'node e2e/fake-facebook.mjs',
            url: `${FAKE_FB}/health`,
            reuseExistingServer: false,
            timeout: 15_000,
            env: { FAKE_FB_PORT: process.env.E2E_FB_PORT!, FAKE_FB_APP_ID: process.env.E2E_FB_APP_ID!, FAKE_FB_APP_SECRET: process.env.E2E_FB_APP_SECRET! },
          },
        ]
      : []),
  ],
});
