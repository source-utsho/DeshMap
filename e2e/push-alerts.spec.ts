import { createServer, type Server } from 'node:http';
import type { Page } from '@playwright/test';
import postgres from 'postgres';
import { decryptPush, makeTestSubscription, type TestSubscription } from '../src/lib/push/testing';
import { expect, OWN_PAGE, SCREENSHOTS, test } from './fixtures';

// docs/SPEC.md §9: Web Push for followed items. The browser's push service is played by this test:
// the page's PushManager hands out a subscription whose endpoint is a small server here, and that
// server opens what DeshMap sends with the subscription's keys.
//
// Needs a server with VAPID keys and that accepts this test's push service:
//   VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=…  DESHMAP_PUSH_TEST_HOSTS=127.0.0.1:3258,127.0.0.1:3259
// and E2E_PUSH_HOSTS=127.0.0.1:3258,127.0.0.1:3259 for the tests (phone takes the first, desktop
// the second). Without them the tests are skipped, and say why.

const HOSTS = (process.env.E2E_PUSH_HOSTS ?? '').split(',').filter(Boolean);
const KAPASIA = '/place/gazipur-kapasia';

/**
 * The browser's side of push: PushManager answering with the test's subscription, kept across
 * reloads like a real one, and the person saying yes when asked. (Headless Chromium has no push
 * service and reports notifications as blocked.)
 */
async function fakePushManager(page: Page, sub: TestSubscription['subscription']) {
  await page.addInitScript((json) => {
    const KEY = 'e2e-push-subscription';
    const PERMISSION = 'e2e-notification-permission';
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => localStorage.getItem(PERMISSION) ?? 'default' });
    Notification.requestPermission = async () => {
      localStorage.setItem(PERMISSION, 'granted');
      return 'granted';
    };
    const make = () => ({
      endpoint: json.endpoint,
      expirationTime: null,
      options: { applicationServerKey: null, userVisibleOnly: true },
      toJSON: () => json,
      unsubscribe: async () => {
        localStorage.removeItem(KEY);
        return true;
      },
    });
    PushManager.prototype.subscribe = async function () {
      localStorage.setItem(KEY, '1');
      return make() as unknown as PushSubscription;
    };
    PushManager.prototype.getSubscription = async function () {
      return (localStorage.getItem(KEY) ? make() : null) as unknown as PushSubscription | null;
    };
  }, sub);
}

test.describe('alerts', () => {
  let server: Server | null = null;
  const received: Buffer[] = [];
  let browser: TestSubscription;
  const identities: string[] = [];

  /** This test's push service, on the address the server accepts for this project. */
  async function startPushService(page: Page, project: string) {
    const config = await (await page.request.get('/api/push', { headers: OWN_PAGE })).json();
    test.skip(!config.enabled, 'the server has no VAPID keys (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)');
    const host = HOSTS[project === 'phone' ? 0 : 1];
    test.skip(!host, 'E2E_PUSH_HOSTS is not set (and the server’s DESHMAP_PUSH_TEST_HOSTS must name the same)');
    received.length = 0;
    const [hostname, port] = host.split(':');
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        received.push(Buffer.concat(chunks));
        res.writeHead(201).end();
      });
    });
    await new Promise<void>((resolve) => server!.listen(Number(port), hostname, resolve));
    browser = makeTestSubscription(`http://${host}/push/${project}-${Date.now()}`);
    await fakePushManager(page, browser.subscription);
  }

  test.afterEach(async ({ page }) => {
    server?.close();
    server = null;
    const cookie = (await page.context().cookies()).find((c) => c.name === 'dm_id');
    if (cookie) identities.push(cookie.value.split('.')[0]);
  });

  test.afterAll(async () => {
    // The identities these tests made, and with them their follows and subscriptions.
    if (!identities.length || !process.env.DATABASE_URL) return;
    const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
    await sql`delete from app.identity where identity_id = any(${identities}::text[])`;
    await sql.end();
  });

  test('turn on, get a test alert, follow more, turn off: the list leaves the server', async ({ page }, info) => {
    test.slow();
    const device = info.project.name === 'phone' ? 'phone' : 'desktop';
    await startPushService(page, info.project.name);
    await page.goto(KAPASIA);
    await expect(page.getByTestId('follow-button')).toHaveAttribute('data-ready', '');
    await page.getByTestId('follow-button').click();

    await page.goto('/following');
    const card = page.getByTestId('alerts-card');
    await expect(card).toHaveAttribute('data-phase', 'off');
    await expect(card).toContainText('বন্ধ');
    await expect(card).toContainText('নাম, ফোন নম্বর বা অবস্থান ছাড়া');
    await page.screenshot({ path: `${SCREENSHOTS}/alerts-off-bn-${device}.png` });
    await page.getByTestId('alerts-on').click();
    await expect(card).toHaveAttribute('data-phase', 'on');
    await expect(page.getByRole('status').filter({ hasText: 'নোটিফিকেশন চালু হলো।' })).toBeVisible();
    await expect(page.getByTestId('following-status')).not.toContainText('শুধু এই ডিভাইসে');

    // The server now keeps this device's list, and nothing else about it.
    const list = await (await page.request.get('/api/follow', { headers: OWN_PAGE })).json();
    expect(list).toMatchObject({ alerts: true, account: false });
    expect(list.items.map((i: { kind: string; id: string }) => `${i.kind}:${i.id}`)).toEqual(['place:U-166']);

    // "Send a test": DeshMap → push service → this phone, in Bangla.
    await page.getByTestId('alerts-test').click();
    await expect(page.getByRole('status').filter({ hasText: 'পরীক্ষামূলক নোটিফিকেশন পাঠানো হলো' })).toBeVisible();
    await expect.poll(() => received.length).toBe(1);
    const message = JSON.parse(decryptPush(received[0], browser));
    expect(message).toEqual({
      title: 'দেশম্যাপ: পরীক্ষামূলক নোটিফিকেশন',
      body: 'নোটিফিকেশন কাজ করছে। অনুসরণ করা কিছুতে নতুন কিছু হলে এভাবেই জানাব।',
      url: '/following',
      tag: 'test',
      lang: 'bn',
    });
    await page.screenshot({ path: `${SCREENSHOTS}/alerts-on-bn-${device}.png` });

    // Following more while alerts are on reaches the server too.
    await page.goto(KAPASIA);
    const firstWork = await page.locator('[data-section=tender_open] [data-testid=work-card] a, [data-section=under_way] [data-testid=work-card] a').first().getAttribute('href');
    await page.goto(firstWork!);
    await expect(page.getByTestId('follow-button')).toHaveAttribute('data-ready', '');
    await page.getByTestId('follow-button').click();
    await expect
      .poll(async () => ((await (await page.request.get('/api/follow', { headers: OWN_PAGE })).json()).items as unknown[]).length)
      .toBe(2);

    // A reload finds alerts still on; in English the card says so in English.
    await page.goto('/following?lang=en');
    await expect(card).toHaveAttribute('data-phase', 'on');
    await expect(card).toContainText('On');
    await page.emulateMedia({ colorScheme: 'dark' });
    // Colours ease over 150 ms: let them land.
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SCREENSHOTS}/alerts-on-en-dark-${device}.png` });
    await page.emulateMedia({ colorScheme: 'light' });

    await page.getByTestId('alerts-off').click();
    await expect(card).toHaveAttribute('data-phase', 'off');
    await expect(page.getByRole('status').filter({ hasText: 'Alerts are off.' })).toBeVisible();
    expect(await (await page.request.get('/api/follow', { headers: OWN_PAGE })).json()).toEqual({ items: [], alerts: false, account: false });
    expect((await (await page.request.get('/api/push', { headers: OWN_PAGE })).json()).subscribed).toBe(false);
    // The device keeps its list.
    await expect(page.getByTestId('followed-place')).toHaveCount(1);
    await expect(page.getByTestId('followed-work')).toHaveCount(1);
  });
});
