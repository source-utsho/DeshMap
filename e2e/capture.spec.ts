import type { Browser, BrowserContext, Page, Request } from '@playwright/test';
import { adminSignIn, cleanUp, closeE2eDb, e2eDb, identityOf, sameOrigin, testIp } from '../src/lib/contrib/testing/e2e';
import { jpegHasPlace } from '../src/lib/contrib/photo-place';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { expect, mapReady, PREVIEW_KEY, SCREENSHOTS, test } from './fixtures';

// Capture and Find it (docs/DESIGN.md "Capture and Find it", docs/LOCATE.md method 8), on the phone
// at 360×740: the live map's "Find it" list from a faked position, with no request carrying it;
// "Is this the site?" answered by two people, approved by a moderator, and the work page saying the
// site is confirmed; "Pin it here" off by default, the position sent only once it is turned on; a
// photo's stored place removed on the phone unless the person turns on sending it.
//
// They need migration 142 in the database the dev server writes to. Until the integration applies
// it to `deshmap`, run them against the capture session's scratch database (scripts/x4-scratch-db.sh,
// docs/handoff/41-x4-capture.md). The confirmed-badge test opens the gate citizen_confirm, so it runs
// only where the database is not `deshmap`, and puts the gate back as it found it.

test.skip(({ isMobile }) => !isMobile, 'phone only (360×740)');

// Tetuljhora union (Savar), where the live map's walk ends (e2e/live-map.spec.ts): 15 works now with
// no exact site, none a purchase.
const IN_TETULJHORA = { longitude: 90.2828, latitude: 23.7784, accuracy: 10 };
// A road work under way in Bhakurta, pinned by the coordinates in its record (90.2816, 23.766757).
const PINNED = 'C-410849';
const PIN = { lng: 90.2816, lat: 23.766757 };
// A road work under way in Tetuljhora with no exact site (it is on the Find it list).
const UNPLACED = 'C-2721867';

const opened: BrowserContext[] = [];
const moderators: string[] = [];
const ownIdentities: (string | null)[] = [];
test.afterEach(async ({ context }) => {
  ownIdentities.push(await identityOf(context).catch(() => null));
});
test.afterAll(async () => {
  const identities = [...ownIdentities];
  for (const c of opened) {
    identities.push(await identityOf(c).catch(() => null));
    await c.close().catch(() => {});
  }
  await cleanUp({ identities, moderators });
  await closeE2eDb();
});

/** Every request the page makes, with its body, to look for the position in. */
function recordRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (r: Request) => seen.push(`${r.method()} ${r.url()} ${r.postData() ?? ''}`));
  return seen;
}
const POSITION = /90\.2[78]\d|23\.7[67]\d|lat=|lng=|lon=|"lng"|"lat"/;

/**
 * The photo uploads the page makes (POST /api/media). Chromium does not hand a Blob sent by XHR to
 * Playwright, so what the upload carried is read where the server put it: app.media.gps_*, which the
 * server fills from the EXIF of the bytes it received (src/lib/contrib/image.ts).
 */
function recordUploads(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (r: Request) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/media') seen.push(r.headers()['content-type'] ?? '');
  });
  return seen;
}

async function ownMedia(context: BrowserContext): Promise<{ gps_lat: number | null }[]> {
  const identity = await identityOf(context);
  return e2eDb()<{ gps_lat: number | null }[]>`select gps_lat from app.media where identity_id = ${identity} order by created_at`;
}

async function visitor(browser: Browser, baseURL: string): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL, locale: 'bn-BD', timezoneId: 'Asia/Dhaka', viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await context.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
  await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
  opened.push(context);
  return context;
}

async function ownContributions(context: BrowserContext): Promise<{ id: string; kind: string; lng: number | null; accuracy_m: number | null }[]> {
  const identity = await identityOf(context);
  return e2eDb()<{ id: string; kind: string; lng: number | null; accuracy_m: number | null }[]>`
    select contribution_id::text as id, kind, lng, accuracy_m from app.contribution where identity_id = ${identity} order by contribution_id`;
}

test.describe('Find it', () => {
  test('the list of works with no exact site, chosen on the phone: no request carries the position', async ({ page, context }) => {
    test.slow();
    await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(IN_TETULJHORA);
    const asked = recordRequests(page);

    await page.goto('/');
    await mapReady(page);
    await page.getByTestId('near-me').click();
    const chip = page.getByTestId('live-find');
    await expect(chip).toHaveText(/^খুঁজে দিন · [০-৯]+$/, { timeout: 30_000 });
    await chip.click();

    const list = page.getByTestId('findit');
    await expect(list).toBeVisible();
    // The union the phone is in comes first, by id only.
    await expect(page.getByTestId('findit-place').first()).toHaveAttribute('data-place', 'UN-3369');
    await expect(page.getByTestId('findit-place').first().getByTestId('findit-item').first()).toBeVisible();
    const rids = await page.getByTestId('findit-place').first().getByTestId('findit-item').evaluateAll((els) => els.map((e) => e.getAttribute('data-rid')));
    expect(rids).toContain(UNPLACED);
    await expect(list.getByText('তালিকাটি ইউনিয়ন ধরে আনা হয়েছে; আপনার অবস্থান পাঠানো হয়নি।')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOTS}/x4-findit.png` });

    const findit = asked.filter((r) => r.includes('/api/findit'));
    // one request (React's development double run may start it twice, the first aborted)
    expect(new Set(findit).size).toBe(1);
    expect(findit[0]).toMatch(/\/api\/findit\?places=UN-3369(%2C|,|$)/);
    for (const r of asked) expect(r, r).not.toMatch(POSITION);

    // "I know where this is": the capture flow for that work, with "Pin it here" off.
    await page.getByTestId('findit-place').first().locator(`[data-rid="${UNPLACED}"]`).getByTestId('findit-know').click();
    await expect(page).toHaveURL(new RegExp(`/capture\\?work=${UNPLACED}&know=1`));
    await expect(page.getByTestId('capture-chosen')).toHaveAttribute('data-rid', UNPLACED);
    await expect(page.getByTestId('pin-here-switch')).not.toBeChecked();
    await page.getByTestId('pin-here').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}/x4-findit-know.png` });
    for (const r of asked) expect(r, r).not.toMatch(POSITION);
  });
});

test.describe('Pin it here', () => {
  test('is off by default; the position goes only with the switch on, shown first on the small drawing', async ({ page, context }) => {
    test.slow();
    await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ ...IN_TETULJHORA, accuracy: 12 });
    const asked = recordRequests(page);

    // 1. Sent with the switch left off: a photo, and no position anywhere.
    await page.goto(`/capture?work=${UNPLACED}`);
    await page.getByTestId('capture-input').setInputFiles({ name: 'site.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(1200, 900) });
    await expect(page.getByTestId('capture-preview')).toBeVisible();
    const sw = page.getByTestId('pin-here-switch');
    await expect(sw).not.toBeChecked();
    await expect(sw).toBeDisabled(); // no position yet: the phone has not been asked
    await expect(page.getByTestId('pin-here-off')).toHaveText('বন্ধ থাকলে ফোনের এখনকার অবস্থান পাঠানো হয় না।');
    await page.getByRole('button', { name: 'অবস্থান নিন' }).click();
    await expect(sw).toBeEnabled();
    await expect(sw).not.toBeChecked();
    await expect(page.getByTestId('pin-here')).toContainText('প্রায় ১২ মিটার নির্ভুল');
    await page.getByTestId('pin-here').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}/x4-pinhere-off.png` });
    await page.getByTestId('capture-send').click();
    await expect(page.getByTestId('capture-sent')).toBeVisible({ timeout: 30_000 });
    for (const r of asked) expect(r, r).not.toMatch(POSITION);
    expect((await ownContributions(context)).map((c) => c.kind)).toEqual(['photos']);

    // 2. Turned on: the dot is shown, then the pin goes with its accuracy.
    await page.goto(`/capture?work=${UNPLACED}`);
    await page.getByTestId('capture-input').setInputFiles({ name: 'site.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(1200, 900) });
    await page.getByRole('button', { name: 'অবস্থান নিন' }).click();
    await expect(sw).toBeEnabled();
    await sw.check();
    await expect(page.getByTestId('here-dot')).toBeVisible();
    await expect(page.getByTestId('pin-here-on')).toBeVisible();
    await page.getByTestId('here-dot').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}/x4-pinhere-on.png` });
    await page.getByTestId('capture-send').click();
    await expect(page.getByTestId('capture-sent')).toBeVisible({ timeout: 30_000 });
    const mine = await ownContributions(context);
    expect(mine.map((c) => c.kind)).toEqual(['photos', 'photos', 'pin']);
    expect(mine[2].lng).toBeCloseTo(IN_TETULJHORA.longitude, 5);
    expect(mine[2].accuracy_m).toBe(12);
    const pinPosts = asked.filter((r) => r.startsWith('POST') && r.includes('/api/contrib') && POSITION.test(r));
    expect(pinPosts).toHaveLength(1);
    expect(pinPosts[0]).toContain('"kind":"pin"');
  });
});

test.describe('On an LGED road', () => {
  // On Patgram GC-Ververirhat Via Munshirhat (Lalmonirhat, LGED road 152703068), tile 12/3061/1736.
  const ON_ROAD = { longitude: 89.068871, latitude: 26.370819, accuracy: 10 };
  const ROAD = '152703068';
  // Works whose title names it (pub.work_road, built nightly), added to the real tile the way
  // /api/roads sends them for a road whose works have no line yet. Since the gate road_named opened
  // (20 Dec 2026) these works and a dozen more are drawn on this road, so /api/near would list them
  // as works near the phone and the nearest would be chosen: the near tiles are stubbed empty, which
  // is what a road whose works are not drawn looks like.
  const LINKS = [
    { rid: 'P-808933', headlineBn: 'পাটগ্রাম উপজেলায় সেতু বা কালভার্টের কাজ', headlineEn: 'Bridge or culvert work in Patgram Upazila', stage: 'planned', workType: 'bridge', date: '2026-07-01' },
    { rid: 'C-883747', headlineBn: 'পাটগ্রাম উপজেলায় রাস্তার কাজ', headlineEn: 'Road work in Patgram Upazila', stage: 'completion_unpublished', workType: 'road', date: '2025-06-30' },
    { rid: 'C-650510', headlineBn: 'পাটগ্রাম উপজেলায় রাস্তার কাজ', headlineEn: 'Road work in Patgram Upazila', stage: 'completed', workType: 'road', date: '2024-05-01' },
  ];

  test('says which road the phone is on and lists the works naming it; none is chosen, one chosen goes to Pin it here', async ({ page, context }) => {
    test.slow();
    await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(ON_ROAD);
    const asked = recordRequests(page);
    await page.route('**/api/roads/12/**', async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as { roads: { code: string; links: unknown[]; total: number }[] };
      for (const r of body.roads) if (r.code === ROAD) Object.assign(r, { links: LINKS, total: 9 });
      await route.fulfill({ response, json: body });
    });
    await page.route('**/api/near/12/**', (route) => route.fulfill({ json: { works: [] } }));

    await page.goto('/capture');
    await page.getByTestId('capture-input').setInputFiles({ name: 'road.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(1200, 900) });
    await page.getByTestId('capture-locate').click();

    const road = page.getByTestId('capture-road');
    await expect(road).toBeVisible({ timeout: 20_000 });
    await expect(road).toHaveAttribute('data-road', ROAD);
    await expect(road).toContainText('আপনি এই সড়কে আছেন');
    await expect(road).toContainText('Patgram GC-Ververirhat Via Munshirhat');
    const works = page.getByTestId('capture-road-work');
    await expect(page.getByTestId('capture-road-works')).toContainText('যে কাজের নামে এই সড়ক আছে');
    await expect(works).toHaveCount(3);
    // Find it order: planned before the finished ones; the rest are counted, not listed.
    await expect(works.first()).toHaveAttribute('data-rid', 'P-808933');
    await expect(page.getByTestId('capture-road-more')).toContainText('সব মিলিয়ে ৯টি');
    await expect(page.getByTestId('capture-chosen')).toHaveCount(0);
    await page.getByTestId('capture-road').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}/c1b-on-road.png` });

    await page.locator('[data-testid="capture-road-work"][data-rid="C-883747"]').click();
    await expect(page.getByTestId('capture-chosen')).toHaveAttribute('data-rid', 'C-883747');
    await expect(page.getByTestId('pin-here')).toBeVisible();
    await expect(page.getByTestId('pin-here-switch')).not.toBeChecked();
    await expect(works).toHaveCount(2); // the chosen one is not listed twice
    await expect(page.getByTestId('capture-road-more')).toContainText('সব মিলিয়ে ৯টি'); // the chosen one still counts

    // Only tile numbers left the phone: the 3×3 block around its own tile, never the position.
    const roads = asked.filter((r) => r.includes('/api/roads/')).map((r) => new URL(r.split(' ')[1]).pathname);
    expect(new Set(roads).size).toBe(9);
    for (const path of roads) {
      const [, , , z, x, y] = path.split('/').map(Number);
      expect(z).toBe(12);
      expect(Math.abs(x - 3061)).toBeLessThanOrEqual(1);
      expect(Math.abs(y - 1736)).toBeLessThanOrEqual(1);
    }
    for (const r of asked) expect(r, r).not.toMatch(/89\.06\d|26\.37\d|lat=|lng=|lon=|"lng"|"lat"/);
  });
});

test.describe('A photo that carries its place', () => {
  test('the place is removed on the phone before upload unless the person turns on sending it', async ({ page, context }) => {
    test.slow();
    await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
    const uploads = recordUploads(page);
    const geotagged = await makeJpeg(1200, 900, { dateTimeOriginal: '2026:12:10 10:00:00', lat: IN_TETULJHORA.latitude, lng: IN_TETULJHORA.longitude });
    expect(jpegHasPlace(geotagged)).toBe(true);

    // Left off (the default): the upload carries no place, the server stores none.
    await page.goto(`/capture?work=${UNPLACED}`);
    await page.getByTestId('capture-input').setInputFiles({ name: 'site.jpg', mimeType: 'image/jpeg', buffer: geotagged });
    const sw = page.getByTestId('photo-place-switch');
    await expect(sw).toBeVisible();
    await expect(sw).not.toBeChecked();
    await expect(page.getByTestId('photo-place-off')).toHaveText('বন্ধ থাকলে ছবি থেকে স্থান মুছে তারপর পাঠানো হয়।');
    await expect(page.getByTestId('capture-privacy')).toHaveText('আপনার অবস্থান এই ফোনেই থাকে');
    await page.getByTestId('photo-place').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}/x4-photo-place-off.png` });
    await page.getByTestId('capture-send').click();
    await expect(page.getByTestId('capture-sent')).toBeVisible({ timeout: 30_000 });
    expect(uploads).toEqual(['image/jpeg']);
    expect((await ownMedia(context)).map((m) => m.gps_lat)).toEqual([null]);

    // Turned on: the place goes with the photo, said so first; the server reads it (moderators only).
    await page.goto(`/capture?work=${UNPLACED}`);
    await page.getByTestId('capture-input').setInputFiles({ name: 'site.jpg', mimeType: 'image/jpeg', buffer: geotagged });
    await sw.check();
    await expect(page.getByTestId('capture-privacy')).toHaveText('ছবিতে লেখা স্থান শুধু মডারেটর দেখবেন; ফোনের এখনকার অবস্থান পাঠানো হয় না');
    await page.getByTestId('capture-send').click();
    await expect(page.getByTestId('capture-sent')).toBeVisible({ timeout: 30_000 });
    expect(uploads).toHaveLength(2);
    const media = await ownMedia(context);
    expect(media[1].gps_lat).toBeCloseTo(IN_TETULJHORA.latitude, 4);

    // A photo with no stored place offers no switch.
    await page.goto(`/capture?work=${UNPLACED}`);
    await page.getByTestId('capture-input').setInputFiles({ name: 'plain.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(1200, 900) });
    await expect(page.getByTestId('capture-preview')).toBeVisible();
    await expect(page.getByTestId('photo-place')).toHaveCount(0);
  });
});

test.describe('Is this the site?', () => {
  test('two people say yes (one by a photo taken near the pin), a moderator approves, the work page says confirmed', async ({ page, context, browser, baseURL }) => {
    test.slow();
    const [{ db }] = await e2eDb()<{ db: string }[]>`select current_database() as db`;
    test.skip(db === 'deshmap', 'opens the gate citizen_confirm: only on a scratch database (docs/handoff/41-x4-capture.md)');
    const gate = await openGate();
    try {
      await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
      const asked = recordRequests(page);

      // Person A on the contribute page: the "Is this the site?" tab, only the answer is sent.
      await page.goto(`/w/${PINNED}`);
      await page.getByTestId('ask-site').click();
      await expect(page).toHaveURL(new RegExp(`/contribute/${PINNED}\\?add=confirm`));
      await expect(page.getByTestId('site-confirm')).toContainText('রেকর্ডে দেওয়া স্থানাঙ্কের পিন');
      await page.getByTestId('confirm-yes').click();
      await expect(page.getByTestId('confirm-yes')).toHaveAttribute('aria-checked', 'true');
      // one tab stop, arrow keys move and choose (the ARIA radio pattern)
      await expect(page.getByTestId('confirm-no')).toHaveAttribute('tabindex', '-1');
      await page.keyboard.press('ArrowRight');
      await expect(page.getByTestId('confirm-no')).toHaveAttribute('aria-checked', 'true');
      await expect(page.getByTestId('confirm-no')).toBeFocused();
      await page.keyboard.press('ArrowLeft');
      await expect(page.getByTestId('confirm-yes')).toHaveAttribute('aria-checked', 'true');
      await expect(page.getByTestId('confirm-yes')).toBeFocused();
      await expect(page.getByRole('radiogroup', { name: 'এটাই কি জায়গাটি?' })).toBeVisible();
      await page.getByTestId('site-confirm').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SCREENSHOTS}/x4-confirm-ask.png` });
      await page.getByTestId('contrib-send').click();
      await expect(page.getByTestId('contrib-sent')).toContainText('উত্তর পাঠানো হয়েছে');
      const post = asked.find((r) => r.startsWith('POST') && r.includes('/api/contrib'))!;
      expect(JSON.parse(post.slice(post.indexOf('{')))).toEqual({ kind: 'confirm', recordId: PINNED, placeKey: 'typed:90281600:23766757', answer: 'yes' });

      // Person B through the capture flow: a photo taken 40 m from the pin (its own GPS), no answer.
      const b = await visitor(browser, baseURL!);
      const bp = await b.newPage();
      await bp.goto(`/capture?work=${PINNED}`);
      await bp.getByTestId('capture-input').setInputFiles({
        name: 'road.jpg',
        mimeType: 'image/jpeg',
        buffer: await makeJpeg(1600, 1200, { dateTimeOriginal: '2026:12:10 10:00:00', lat: PIN.lat + 0.00036, lng: PIN.lng }),
      });
      // No position known to the phone: it asks (the person may know the place).
      await expect(bp.getByTestId('site-confirm')).toBeVisible();
      // The photo's own place goes only because B turns it on (it is what makes the photo a yes).
      const bUploads = recordUploads(bp);
      await bp.getByTestId('photo-place-switch').check();
      await bp.getByTestId('capture-send').click();
      await expect(bp.getByTestId('capture-sent')).toBeVisible({ timeout: 30_000 });
      expect(bUploads).toHaveLength(1);
      expect((await ownMedia(b))[0].gps_lat).not.toBeNull();

      // The moderator sees both, the answer and the photo that will count as a yes.
      const mod = await visitor(browser, baseURL!);
      moderators.push(await adminSignIn(mod.request, baseURL!));
      const mp = await mod.newPage();
      await mp.goto('/admin');
      const confirmItem = mp.locator('[data-testid="queue-item"][data-kind="confirm"]').filter({ hasText: 'হ্যাঁ, এটাই' }).first();
      await expect(confirmItem.getByTestId('review-confirm')).toContainText('রেকর্ডে দেওয়া স্থানাঙ্কের পিন');
      const photoItem = mp.locator('[data-testid="queue-item"][data-kind="photos"]').filter({ has: mp.getByTestId('photo-yes') }).first();
      await expect(photoItem.getByTestId('photo-yes')).toContainText('৪০ মিটার');
      await confirmItem.scrollIntoViewIfNeeded();
      await mp.screenshot({ path: `${SCREENSHOTS}/x4-admin-confirm.png` });
      await photoItem.scrollIntoViewIfNeeded();
      await mp.screenshot({ path: `${SCREENSHOTS}/x4-admin-photo-yes.png` });

      // Approved: A's answer and B's photo.
      for (const id of [...(await ownContributions(context)), ...(await ownContributions(b))].map((c) => c.id)) {
        const r = await mod.request.post('/api/admin/moderate', { data: { contributionId: id, action: 'approve' }, headers: sameOrigin(baseURL!, testIp()) });
        expect(r.status()).toBe(200);
      }

      await page.goto(`/w/${PINNED}`);
      await expect(page.getByTestId('site-confirmed')).toHaveText('সঠিক স্থান · ২ জন নিশ্চিত করেছেন');
      await page.getByTestId('site-answers').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SCREENSHOTS}/x4-confirmed.png` });
      await page.context().addCookies([{ name: 'lang', value: 'en', url: baseURL! }]);
      await page.reload();
      await expect(page.getByTestId('site-confirmed')).toHaveText('Exact place · confirmed by 2 visitors');
    } finally {
      await closeGate(gate);
    }
  });
});

/** Opens citizen_confirm with a measurement row of this test; returns what to put back. */
async function openGate(): Promise<{ enabled: boolean; lastEvalId: string | null; evalId: string }> {
  const db = e2eDb();
  const [before] = await db<{ enabled: boolean; last_eval_id: string | null }[]>`select enabled, last_eval_id::text as last_eval_id from app.loc_gate where method = 'citizen_confirm'`;
  const [ev] = await db<{ id: string }[]>`
    insert into app.loc_gate_eval (method, test_set, n_eval, n_hit, passed, note) values ('citizen_confirm', 'e2e-capture', 1, 1, true, 'e2e/capture.spec.ts on a scratch database')
    returning eval_id::text as id`;
  await db`update app.loc_gate set enabled = true, last_eval_id = ${ev.id}, changed_by = 'e2e-capture' where method = 'citizen_confirm'`;
  return { enabled: before.enabled, lastEvalId: before.last_eval_id, evalId: ev.id };
}

async function closeGate(g: { enabled: boolean; lastEvalId: string | null; evalId: string }): Promise<void> {
  const db = e2eDb();
  await db`update app.loc_gate set enabled = ${g.enabled}, last_eval_id = ${g.lastEvalId}, changed_by = 'e2e-capture' where method = 'citizen_confirm'`;
  await db`delete from app.loc_gate_eval where eval_id = ${g.evalId}`;
}
