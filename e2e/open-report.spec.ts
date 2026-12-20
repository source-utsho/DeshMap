import type { Request } from '@playwright/test';
import { adminSignIn, cleanUp, closeE2eDb, e2eDb, identityOf, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { expect, PREVIEW_KEY, SCREENSHOTS, test } from './fixtures';

// The open report (docs/SPEC.md §8, docs/DESIGN.md "Capture and Find it"), on the phone at 360×740:
// a photo that is of none of the works listed goes with "None of these", the type tap and where it
// is — the road the phone is on and its union — worked out on the phone. What leaves the phone is
// said plainly, the exact position stays unless the switch is turned on. Pending, only its author
// sees it; approved, everyone does on its own page and on the union's page, as from a citizen.
//
// It needs migration 144 in the database the dev server writes to. Until the ship step applies it
// to `deshmap`, run it against a scratch database (scripts/x4-scratch-db.sh, docs/handoff/50-open-reports.md).

test.skip(({ isMobile }) => !isMobile, 'phone only (360×740)');

// On Patgram GC-Ververirhat Via Munshirhat (Lalmonirhat, LGED road 152703068), in Jagatber union, as
// in e2e/capture.spec.ts.
const ON_ROAD = { longitude: 89.068871, latitude: 26.370819, accuracy: 10 };
const ROAD = '152703068';
const UNION = 'UN-848';

const moderators: string[] = [];
const identities: (string | null)[] = [];
test.afterAll(async () => {
  await cleanUp({ identities, moderators });
  await closeE2eDb();
});

test('none of these sends an open report; approved, it shows on its page and its union', async ({ page, context, browser, baseURL }) => {
  test.slow();
  const [{ db }] = await e2eDb()<{ db: string }[]>`select current_database() as db`;
  const [{ has }] = await e2eDb()<{ has: boolean }[]>`select exists (select 1 from information_schema.columns where table_schema = 'app' and table_name = 'contribution' and column_name = 'place_id') as has`;
  test.skip(!has, `migration 144 is not in ${db}: run against a scratch database`);
  await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(ON_ROAD);
  const posts: string[] = [];
  page.on('request', (r: Request) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/contrib') posts.push(r.postData() ?? '');
  });

  await page.goto('/capture');
  // Offered once there is a photo.
  await expect(page.getByTestId('capture-none')).toHaveCount(0);
  await page.getByTestId('capture-input').setInputFiles({ name: 'drain.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(1200, 900) });
  await page.getByTestId('capture-locate').click();
  await expect(page.getByTestId('capture-road')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('capture-none').click();

  const open = page.getByTestId('open-report');
  await expect(open).toBeVisible();
  await expect(page.getByTestId('capture-chosen')).toHaveCount(0);
  // The one road the phone is on is kept, and the union is found on the phone.
  await expect(page.getByTestId('open-roads')).toHaveAttribute('data-road', ROAD);
  await expect(page.getByTestId('open-place')).toHaveAttribute('data-place', UNION, { timeout: 20_000 });
  // The type tap is required.
  await expect(page.getByTestId('capture-send')).toBeDisabled();
  await expect(page.getByTestId('capture-need')).toHaveText('ছবিতে কী আছে, ওপরে বাছুন।');
  await page.getByTestId('shows-drain').click();
  await expect(page.getByTestId('capture-send')).toBeEnabled();

  // What leaves the phone, said plainly: the exact position stays unless the switch is on.
  const leaves = page.getByTestId('open-leaves');
  await expect(leaves).toHaveAttribute('data-sent', 'photo shows road place');
  await expect(leaves).toHaveAttribute('data-kept', 'position');
  await expect(leaves).toContainText('যা পাঠানো হবে');
  await expect(leaves).toContainText('ছবিতে কী আছে: ড্রেন বা নালা');
  await expect(page.getByTestId('open-position-switch')).not.toBeChecked();
  await page.getByTestId('open-position-switch').check();
  await expect(leaves).toHaveAttribute('data-sent', 'photo shows road place position');
  await expect(page.getByText('আপনার সঠিক অবস্থানও যাবে, শুধু মডারেটরদের কাছে।')).toBeVisible();
  await page.getByTestId('open-position-switch').uncheck();
  await expect(leaves).toHaveAttribute('data-kept', 'position');
  // Fits the phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await open.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SCREENSHOTS}/c3a-open-report.png`, fullPage: true });

  await page.getByTestId('capture-send').click();
  await expect(page.getByTestId('capture-sent')).toBeVisible({ timeout: 30_000 });
  const sent = posts.map((p) => JSON.parse(p) as Record<string, unknown>).find((b) => b.kind === 'open');
  expect(sent).toMatchObject({ kind: 'open', shows: 'drain', placeId: UNION, roadCode: ROAD });
  expect(sent).not.toHaveProperty('position');
  expect(sent).not.toHaveProperty('recordId');
  const identity = await identityOf(context);
  identities.push(identity);
  const rows = await e2eDb()<{ id: string; status: string; place_id: string; road_code: string; record_id: string | null; at: boolean }[]>`
    select contribution_id::text as id, status, place_id, road_code, record_id, lng is not null as at
      from app.contribution where identity_id = ${identity}`;
  expect(rows).toEqual([{ id: rows[0].id, status: 'pending', place_id: UNION, road_code: ROAD, record_id: null, at: false }]);
  const id = rows[0].id;
  await expect(page.getByTestId('capture-sent-open')).toHaveAttribute('href', `/open-report/${id}`);

  // Pending: its author sees it, marked as waiting; nobody else does.
  await page.goto(`/open-report/${id}`);
  await expect(page.getByTestId('open-report-pending')).toBeVisible();
  const visitor = await browser.newContext({ baseURL, locale: 'bn-BD', viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, geolocation: ON_ROAD, permissions: ['geolocation'] });
  try {
    await visitor.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
    expect((await visitor.request.get(`/open-report/${id}`)).status()).toBe(404);

    // The moderator sees where it is and approves it.
    const mod = await browser.newContext({ baseURL, locale: 'bn-BD', viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    try {
      await mod.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
      await mod.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
      moderators.push(await adminSignIn(mod.request, baseURL!));
      const mp = await mod.newPage();
      await mp.goto('/admin');
      const item = mp.locator(`[data-testid="queue-item"][data-id="${id}"]`);
      await expect(item.getByTestId('review-open')).toHaveAttribute('data-place', UNION);
      await expect(item.getByTestId('review-open')).toHaveAttribute('data-road', ROAD);
      await expect(item.getByTestId('review-open-position')).toHaveAttribute('data-attached', 'false');
      await item.getByTestId('review-open').scrollIntoViewIfNeeded();
      await mp.screenshot({ path: `${SCREENSHOTS}/c3a-admin-open.png` });
      await item.getByTestId('approve').click();
      await expect(item).toHaveCount(0);
    } finally {
      await mod.close();
    }

    // Approved: everyone sees it on its own page, from a citizen, and on its union's page.
    const vp = await visitor.newPage();
    await vp.goto(`/open-report/${id}`);
    await expect(vp.getByTestId('open-report-page')).toHaveAttribute('data-status', 'approved');
    await expect(vp.getByTestId('open-report-pending')).toHaveCount(0);
    await expect(vp.getByTestId('open-report-from')).toContainText('একজন নাগরিকের পাঠানো');
    await expect(vp.getByTestId('open-report-shows')).toHaveAttribute('data-shows', 'drain');
    await expect(vp.getByTestId('open-report-road')).toHaveAttribute('data-road', ROAD);
    await expect(vp.locator('img').first()).toBeVisible();
    expect(await vp.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await vp.screenshot({ path: `${SCREENSHOTS}/c3a-report-page.png`, fullPage: true });
    await vp.getByTestId('open-report-place').click();
    await expect(vp.getByTestId('place-page')).toHaveAttribute('data-place', UNION);
    const listed = vp.locator(`[data-testid="place-open-report"][href="/open-report/${id}"]`);
    await expect(listed).toBeVisible();
    await listed.scrollIntoViewIfNeeded();
    await vp.screenshot({ path: `${SCREENSHOTS}/c3a-place.png` });

    // And on the road it is on, in the capture flow of whoever stands there (the road's tile carries it).
    await vp.goto('/capture');
    await vp.getByTestId('capture-input').setInputFiles({ name: 'road.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(800, 600) });
    await vp.getByTestId('capture-locate').click();
    await expect(vp.locator(`[data-testid="capture-road-report"][href="/open-report/${id}"]`)).toBeVisible({ timeout: 20_000 });
  } finally {
    await visitor.close();
  }
});
