import { adminSignIn, cleanUp, closeE2eDb, e2eDb, identityOf, sameOrigin, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { expect, PREVIEW_KEY, SCREENSHOTS, test } from './fixtures';

// Answers to an open report (docs/SPEC.md §8), on the phone at 360×740: on an approved open report
// anyone says "this is work X", choosing from the works on its road or in its union, or by search.
// The answer waits for a moderator, seen by its author only; approved, the report page shows it
// with a link to the work, and the work's page shows the report's photos as from citizens. The
// moderators' daily queue alert is switched on under the /admin queue.
//
// It needs migrations 144 and 145 in the database the dev server writes to. Until the ship step
// applies them to `deshmap`, run it against a scratch database (docs/handoff/51-report-answers.md).

test.skip(({ isMobile }) => !isMobile, 'phone only (360×740)');

// On Patgram GC-Ververirhat Via Munshirhat (Lalmonirhat, LGED road 152703068), in Jagatber union, as
// in e2e/open-report.spec.ts.
const ROAD = '152703068';
const UNION = 'UN-848';

const moderators: string[] = [];
const identities: (string | null)[] = [];
test.afterAll(async () => {
  await cleanUp({ identities, moderators });
  await closeE2eDb();
});

test('an approved open report is answered "this is work X"; approved, the answer shows on the report and the work', async ({ page, context, browser, baseURL }) => {
  test.slow();
  const [{ db }] = await e2eDb()<{ db: string }[]>`select current_database() as db`;
  const [{ has }] = await e2eDb()<{ has: boolean }[]>`select exists (select 1 from information_schema.columns where table_schema = 'app' and table_name = 'contribution' and column_name = 'open_report_id') as has`;
  test.skip(!has, `migration 145 is not in ${db}: run against a scratch database`);

  // A citizen's open report, sent through the API the capture page uses, and approved.
  const sender = await browser.newContext({ baseURL });
  const mod = await browser.newContext({ baseURL, locale: 'bn-BD', viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  try {
    await sender.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
    const headers = sameOrigin(baseURL!, testIp());
    const up = await sender.request.post('/api/media', { data: await makeJpeg(1200, 900), headers: { ...headers, 'content-type': 'image/jpeg' } });
    expect(up.status()).toBe(201);
    const sent = await sender.request.post('/api/contrib', { data: { kind: 'open', photos: [{ mediaId: (await up.json()).mediaId, tag: 'during' }], shows: 'road', placeId: UNION, roadCode: ROAD }, headers });
    expect(sent.status()).toBeLessThan(300);
    const reportId = (await sent.json()).id as string;
    identities.push(await identityOf(sender));

    await mod.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
    const modHeaders = sameOrigin(baseURL!, testIp());
    await mod.setExtraHTTPHeaders({ 'x-real-ip': modHeaders['x-real-ip'] });
    moderators.push(await adminSignIn(mod.request, baseURL!));
    const decide = async (contributionId: string) => {
      const r = await mod.request.post('/api/admin/moderate', { data: { contributionId, action: 'approve' }, headers: modHeaders });
      expect(r.status(), 'moderate').toBeLessThan(300);
    };

    // Pending, nobody can answer it: its page is not even there for them.
    expect((await page.request.get(`/open-report/${reportId}`)).status()).toBe(404);
    await decide(reportId);

    // Approved: no answer yet, and the chooser starts closed.
    await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
    await page.goto(`/open-report/${reportId}`);
    const answers = page.getByTestId('report-answers');
    await expect(answers).toHaveAttribute('data-offer', 'open');
    await expect(page.getByTestId('report-answers-none')).toBeVisible();
    await expect(page.getByTestId('answer-chooser')).toHaveCount(0);
    await page.getByTestId('answer-open').click();
    const chooser = page.getByTestId('answer-chooser');
    await expect(chooser).toBeVisible();
    // The works of its union are listed (its road may have none of its own).
    const areaChoices = page.getByTestId('answer-area').getByTestId('answer-choice');
    await expect(areaChoices.first()).toBeVisible();
    expect(await chooser.getByTestId('answer-choice').count()).toBeLessThanOrEqual(24);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await chooser.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}/c3b-answer-chooser.png`, fullPage: true });

    // A search finds works too.
    const firstWords = ((await areaChoices.first().locator('span').first().textContent()) ?? '').trim().split(/\s+/).slice(0, 2).join(' ');
    await page.getByTestId('answer-search').fill(firstWords);
    await page.getByTestId('answer-search').press('Enter');
    await expect(page.getByTestId('answer-results').getByTestId('answer-choice').first()).toBeVisible({ timeout: 20_000 });

    // Choose, then send: only the report and the work leave the phone.
    const choice = areaChoices.first();
    const recordId = (await choice.getAttribute('data-rid'))!;
    const posts: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/contrib') posts.push(r.postData() ?? '');
    });
    await choice.click();
    await expect(page.getByTestId('answer-chosen')).toHaveAttribute('data-rid', recordId);
    await page.getByTestId('answer-send').click();
    await expect(page.getByTestId('answer-sent')).toBeVisible({ timeout: 20_000 });
    expect(posts.map((p) => JSON.parse(p))).toEqual([{ kind: 'answer', openReportId: reportId, recordId }]);
    const identity = await identityOf(context);
    identities.push(identity);
    const [answer] = await e2eDb()<{ id: string; status: string; open_report_id: string; record_id: string }[]>`
      select contribution_id::text as id, status, open_report_id::text as open_report_id, record_id from app.contribution where identity_id = ${identity} and kind = 'answer'`;
    expect(answer).toMatchObject({ status: 'pending', open_report_id: reportId, record_id: recordId });

    // Pending: its author is told it waits; nobody else sees it; the chooser is not offered again.
    await page.reload();
    await expect(page.getByTestId('report-answer-own')).toHaveAttribute('data-status', 'pending');
    await expect(page.getByTestId('answer-open')).toHaveCount(0);
    await expect(page.getByTestId('report-answer')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.screenshot({ path: `${SCREENSHOTS}/c3b-answer-pending.png`, fullPage: true });
    const again = await page.request.post('/api/contrib', { data: { kind: 'answer', openReportId: reportId, recordId }, headers: sameOrigin(baseURL!, testIp()) });
    expect(again.status()).toBe(409);

    // The moderator sees which report it is about, with its photos, and approves it.
    const mp = await mod.newPage();
    await mp.goto('/admin');
    const item = mp.locator(`[data-testid="queue-item"][data-id="${answer.id}"]`);
    await expect(item.getByTestId('review-answer')).toHaveAttribute('data-report', reportId);
    await expect(item.getByTestId('review-answer')).toHaveAttribute('data-listed', 'true');
    await expect(item.getByTestId('review-answer-photos').locator('img')).toHaveCount(1);
    await item.getByTestId('review-answer').scrollIntoViewIfNeeded();
    expect(await mp.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await mp.screenshot({ path: `${SCREENSHOTS}/c3b-admin-answer.png` });
    // The daily alert's switch sits under the queue (headless Chromium may not offer push).
    const alert = mp.getByTestId('admin-alert');
    await expect(alert).toBeVisible();
    await expect(alert).not.toHaveAttribute('data-phase', 'loading', { timeout: 15_000 });
    await item.getByTestId('approve').click();
    await expect(item).toHaveCount(0);

    // Approved: a new visitor sees "a citizen says this is" the work, with a link to it.
    const visitor = await browser.newContext({ baseURL, locale: 'bn-BD', viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    try {
      await visitor.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
      const vp = await visitor.newPage();
      await vp.goto(`/open-report/${reportId}`);
      const said = vp.getByTestId('report-answer');
      await expect(said).toHaveCount(1);
      await expect(said).toHaveAttribute('data-count', '1');
      await expect(said).toContainText('নাগরিক');
      await expect(vp.getByTestId('report-answers-none')).toHaveCount(0);
      expect(await vp.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
      await said.scrollIntoViewIfNeeded();
      await vp.screenshot({ path: `${SCREENSHOTS}/c3b-report-answered.png`, fullPage: true });

      // And the work's page lists the report's photos, from citizens, with a link back.
      await said.getByRole('link').first().click();
      const onWork = vp.locator(`[data-testid="answered-report"][data-id="${reportId}"]`);
      await expect(onWork).toBeVisible({ timeout: 20_000 });
      await expect(onWork.locator('img').first()).toBeVisible();
      await expect(onWork.locator(`a[href="/open-report/${reportId}"]`)).toBeVisible();
      await onWork.scrollIntoViewIfNeeded();
      expect(await vp.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
      await vp.screenshot({ path: `${SCREENSHOTS}/c3b-work-answered.png` });
    } finally {
      await visitor.close();
    }
  } finally {
    await sender.close();
    await mod.close();
  }
});
