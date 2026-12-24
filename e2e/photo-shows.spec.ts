import type { Page, Request } from '@playwright/test';
import { adminSignIn, cleanUp, closeE2eDb, e2eDb, identityOf, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { expect, PREVIEW_KEY, SCREENSHOTS, test } from './fixtures';

// "What does the photo show?" (docs/DESIGN.md "Capture and Find it"), on the phone at 360×740: the
// tap right after the photo narrows the works that name the road and the search to that kind, "Show
// all works" brings them back, a second tap clears it; the tap goes with the photo set and the
// moderator sees it beside the photos.
//
// It needs migration 143 in the database the dev server writes to. Until the integration applies it
// to `deshmap`, run it against a scratch database (scripts/x4-scratch-db.sh, docs/handoff/49-type-tap.md).

test.skip(({ isMobile }) => !isMobile, 'phone only (360×740)');

// On Patgram GC-Ververirhat Via Munshirhat (Lalmonirhat, LGED road 152703068), tile 12/3061/1736, as
// in e2e/capture.spec.ts; the works naming it are added to the real tile the way /api/roads sends them,
// and the near tiles are stubbed empty (those works are drawn on the road now: see capture.spec.ts).
const ON_ROAD = { longitude: 89.068871, latitude: 26.370819, accuracy: 10 };
const ROAD = '152703068';
const BRIDGE = 'P-808933';
const LINKS = [
  { rid: BRIDGE, headlineBn: 'পাটগ্রাম উপজেলায় সেতু বা কালভার্টের কাজ', headlineEn: 'Bridge or culvert work in Patgram Upazila', stage: 'planned', workType: 'bridge_culvert', date: '2026-07-01' },
  { rid: 'C-883747', headlineBn: 'পাটগ্রাম উপজেলায় রাস্তার কাজ', headlineEn: 'Road work in Patgram Upazila', stage: 'completion_unpublished', workType: 'road', date: '2025-06-30' },
  { rid: 'C-650510', headlineBn: 'পাটগ্রাম উপজেলায় রাস্তার কাজ', headlineEn: 'Road work in Patgram Upazila', stage: 'completed', workType: 'road', date: '2024-05-01' },
];
// What the search answers (stubbed: the flow's own filtering is what is tested here).
const FOUND = [
  { recordId: 'C-1', headlineBn: 'রাস্তার কাজ এক', headlineEn: 'Road work one', stage: 'completed', workType: 'road' },
  { recordId: 'C-2', headlineBn: 'কালভার্টের কাজ', headlineEn: 'Culvert work', stage: 'completed', workType: 'bridge_culvert' },
  { recordId: 'C-3', headlineBn: 'রাস্তার কাজ দুই', headlineEn: 'Road work two', stage: 'completed', workType: 'road' },
];

const moderators: string[] = [];
const identities: (string | null)[] = [];
test.afterAll(async () => {
  await cleanUp({ identities, moderators });
  await closeE2eDb();
});

async function stubRoadsAndSearch(page: Page): Promise<void> {
  await page.route('**/api/roads/12/**', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { roads: { code: string; links: unknown[]; total: number }[] };
    for (const r of body.roads) if (r.code === ROAD) Object.assign(r, { links: LINKS, total: 3 });
    await route.fulfill({ response, json: body });
  });
  await page.route('**/api/near/12/**', (route) => route.fulfill({ json: { works: [] } }));
  await page.route(/\/api\/search\?/, (route) => route.fulfill({ json: { works: FOUND } }));
}

test('the type tap narrows the lists, all works come back, and the moderator sees it', async ({ page, context, browser, baseURL }) => {
  test.slow();
  const [{ db }] = await e2eDb()<{ db: string }[]>`select current_database() as db`;
  const [{ has }] = await e2eDb()<{ has: boolean }[]>`select exists (select 1 from information_schema.columns where table_schema = 'app' and table_name = 'contribution' and column_name = 'photo_shows') as has`;
  test.skip(!has, `migration 143 is not in ${db}: run against a scratch database`);
  await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation(ON_ROAD);
  const posts: string[] = [];
  page.on('request', (r: Request) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/contrib') posts.push(r.postData() ?? '');
  });
  await stubRoadsAndSearch(page);

  await page.goto('/capture');
  // Not asked before there is a photo.
  await expect(page.getByTestId('photo-shows')).toHaveCount(0);
  await page.getByTestId('capture-input').setInputFiles({ name: 'bridge.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(1200, 900) });
  const tap = page.getByTestId('photo-shows');
  await expect(tap).toBeVisible();
  await expect(tap.getByRole('radiogroup', { name: 'ছবিতে কী আছে?' })).toBeVisible();
  await expect(tap.getByRole('radio')).toHaveCount(5);
  // Large enough for a thumb: at least 56 px high, the five inside the 360 px screen.
  for (const box of await tap.getByRole('radio').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect))) {
    expect(box.height).toBeGreaterThanOrEqual(56);
    expect(box.right).toBeLessThanOrEqual(360);
  }
  await page.getByTestId('capture-locate').click();
  const works = page.getByTestId('capture-road-work');
  await expect(works).toHaveCount(3, { timeout: 20_000 });
  await page.getByTestId('capture-search').fill('কালভার্ট');
  await page.getByTestId('capture-search').press('Enter');
  const results = page.getByTestId('capture-results').getByRole('button');
  await expect(results).toHaveCount(3);
  await expect(page.getByTestId('shows-filter')).toHaveCount(0);

  // Bridge or culvert: only that kind is listed, the rest counted.
  await page.getByTestId('shows-bridge_culvert').click();
  await expect(page.getByTestId('shows-bridge_culvert')).toHaveAttribute('aria-checked', 'true');
  await expect(works).toHaveCount(1);
  await expect(works.first()).toHaveAttribute('data-rid', BRIDGE);
  await expect(results).toHaveCount(1);
  await expect(results.first()).toHaveText('কালভার্টের কাজ');
  const filter = page.getByTestId('shows-filter');
  await expect(filter).toHaveAttribute('data-narrowing', 'true');
  await expect(filter).toContainText('শুধু সেতু ও কালভার্টের কাজ দেখানো হচ্ছে।');
  expect(Number(await filter.getAttribute('data-hidden'))).toBeGreaterThanOrEqual(4);
  await tap.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SCREENSHOTS}/c2-type-tap.png` });

  // Always a plain way back to all works, and back again.
  await page.getByTestId('shows-all').click();
  await expect(filter).toHaveAttribute('data-narrowing', 'false');
  await expect(filter).toContainText('সব ধরনের কাজ দেখানো হচ্ছে।');
  await expect(works).toHaveCount(3);
  await expect(results).toHaveCount(3);
  await page.getByTestId('shows-all').click();
  await expect(works).toHaveCount(1);

  // A second tap clears it; Road lists the roads; a kind with none says so.
  await page.getByTestId('shows-bridge_culvert').click();
  await expect(page.getByTestId('shows-bridge_culvert')).toHaveAttribute('aria-checked', 'false');
  await expect(filter).toHaveCount(0);
  await expect(works).toHaveCount(3);
  await page.getByTestId('shows-road').click();
  await expect(works).toHaveCount(2);
  await expect(results).toHaveCount(2);
  await page.getByTestId('shows-building').click();
  await expect(works).toHaveCount(0);
  await expect(page.getByTestId('capture-results')).toContainText('এই ধরনের কোনো কাজ পাওয়া যায়নি।');
  // Something else hides nothing.
  await page.getByTestId('shows-other').click();
  await expect(filter).toHaveCount(0);
  await expect(works).toHaveCount(3);

  // Sent with the photo: Bridge or culvert, for the bridge work.
  await page.getByTestId('shows-bridge_culvert').click();
  await page.locator(`[data-testid="capture-road-work"][data-rid="${BRIDGE}"]`).click();
  await expect(page.getByTestId('capture-chosen')).toHaveAttribute('data-rid', BRIDGE);
  await page.getByTestId('capture-send').click();
  await expect(page.getByTestId('capture-sent')).toBeVisible({ timeout: 30_000 });
  const sent = posts.map((p) => JSON.parse(p) as { kind: string; shows?: string }).find((b) => b.kind === 'photos');
  expect(sent?.shows).toBe('bridge_culvert');
  const identity = await identityOf(context);
  identities.push(identity);
  const rows = await e2eDb()<{ id: string; photo_shows: string | null }[]>`select contribution_id::text as id, photo_shows from app.contribution where identity_id = ${identity}`;
  expect(rows.map((r) => r.photo_shows)).toEqual(['bridge_culvert']);

  // The moderator sees it beside the photo, marked as the sender's own choice.
  const mod = await browser.newContext({ baseURL, locale: 'bn-BD', viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  try {
    await mod.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
    await mod.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
    moderators.push(await adminSignIn(mod.request, baseURL!));
    const mp = await mod.newPage();
    await mp.goto('/admin');
    const item = mp.locator(`[data-testid="queue-item"][data-id="${rows[0].id}"]`);
    await expect(item.getByTestId('review-shows')).toHaveAttribute('data-shows', 'bridge_culvert');
    await expect(item.getByTestId('review-shows')).toContainText('যিনি পাঠিয়েছেন, তাঁর মতে ছবিতে আছে: সেতু বা কালভার্ট');
    await item.getByTestId('review-shows').scrollIntoViewIfNeeded();
    await mp.screenshot({ path: `${SCREENSHOTS}/c2-admin-shows.png` });
  } finally {
    await mod.close();
  }

  // Not in what its author is shown (public pages show approved sets the same way: src/lib/contrib/store.ts).
  await page.goto('/me');
  await expect(page.getByText('তাঁর মতে ছবিতে আছে')).toHaveCount(0);
});
