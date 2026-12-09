import type { Browser, BrowserContext, Page } from '@playwright/test';
import { cleanUp, closeE2eDb, e2eDb, identityOf, sameOrigin, sampleWork, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { expect, PREVIEW_KEY, SCREENSHOTS, test } from './fixtures';

// The moderation console (docs/SPEC.md §8): sign-in with the key, the queue with what a moderator
// needs to judge (place checks, the photo's own time and place, the sender's history), approve /
// reject with a reason / take down / block, and the log of all of it. Bangla in the light theme,
// English in the dark one, on the phone and the desktop.

const LANGS = ['bn', 'en'] as const;
const opened: BrowserContext[] = [];
const moderators: string[] = [];

// The test's own browser context is closed before afterAll: note its device identity while it is open.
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

/** A citizen who sends a report, a photo set and a pin about one work, through the API the pages use. */
async function citizen(browser: Browser, baseURL: string, recordId: string, token: string) {
  const context = await browser.newContext({ baseURL });
  opened.push(context);
  await context.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
  const headers = sameOrigin(baseURL, testIp());
  const post = async (url: string, data: unknown) => {
    const r = await context.request.post(url, { data, headers });
    expect(r.status(), url).toBeLessThan(300);
    return r.json();
  };
  const upload = async (body: Buffer) => {
    const r = await context.request.post('/api/media', { data: body, headers: { ...headers, 'content-type': 'image/jpeg' } });
    expect(r.status()).toBe(201);
    return (await r.json()).mediaId as string;
  };
  const report = await post('/api/contrib', { kind: 'report', recordId, category: 'poor_quality', text: `The road surface is already breaking. ${token}` });
  const a = await upload(await makeJpeg(1600, 1200, { dateTimeOriginal: '2026:11:30 09:00:00', lat: 24.1012, lng: 90.5801 }));
  const b = await upload(await makeJpeg(1200, 1600, { dateTimeOriginal: '2026:12:01 16:20:00', lat: 23.7808, lng: 90.2792 }));
  const photos = await post('/api/contrib', { kind: 'photos', recordId, photos: [{ mediaId: a, tag: 'before' }, { mediaId: b, tag: 'during' }] });
  const pin = await post('/api/contrib', { kind: 'pin', recordId, lng: 90.5933, lat: 24.1047, zoom: 16.5 });
  return { context, report: report.id as string, photos: photos.id as string, pin: pin.id as string, identity: await identityOf(context) };
}

async function shot(page: Page, name: string, project: string, lang: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${SCREENSHOTS}/admin-${name}-${project}-${lang}.png`, fullPage: true });
}

for (const lang of LANGS) {
  test(`sign in with the key, decide on the queue, take down, block and unblock, all in the log (${lang})`, async ({ page, context, browser, baseURL, problems }, info) => {
    // A long journey through five pages, on a slow connection on the phone.
    test.setTimeout(240_000);
    await context.addCookies([{ name: 'lang', value: lang, url: baseURL! }, ...(lang === 'en' ? [{ name: 'theme', value: 'dark', url: baseURL! }] : [])]);
    await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
    const token = Math.random().toString(36).slice(2, 7);
    const label = `e2e-mod-${token}`;
    moderators.push(label);
    const bn = lang === 'bn';

    // Nothing of the console without signing in, and a wrong key says so.
    await page.goto('/admin');
    await expect(page.getByTestId('queue')).toHaveCount(0);
    await shot(page, 'signin', info.project.name, lang);
    await page.getByTestId('admin-label').fill(label);
    await page.getByTestId('admin-key').fill('not-the-key-at-all');
    await page.getByTestId('admin-signin').click();
    await expect(page.getByTestId('admin-signin-problem')).toHaveText(bn ? 'কী মেলেনি।' : 'That key is not right.');

    // What a citizen sent, newer than anything already waiting.
    const [{ max }] = await e2eDb()<{ max: string | null }[]>`select max(contribution_id)::text as max from app.contribution`;
    const { recordId } = await sampleWork(50 + (lang === 'en' ? 1 : 0) + (info.project.name === 'phone' ? 2 : 0));
    const sent = await citizen(browser, baseURL!, recordId, token);

    await page.getByTestId('admin-key').fill(process.env.DESHMAP_ADMIN_KEY!);
    await page.getByTestId('admin-signin').click();
    await expect(page.getByTestId('admin-who')).toContainText(label);
    const cookie = (await context.cookies()).find((c) => c.name === 'dm_admin')!;
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict' });
    await page.goto(`/admin?after=${max ?? 0}`);
    const item = (id: string) => page.locator(`[data-testid=queue-item][data-id="${id}"]`);
    await expect(item(sent.report)).toContainText(token);
    // The checks: the pin lies inside the place the records name; one photo was taken there, one 50 km away.
    await expect(item(sent.pin).getByTestId('pin-check')).toHaveAttribute('data-inside', 'true');
    await expect(item(sent.photos).getByTestId('review-photo')).toHaveCount(2);
    await expect(item(sent.photos)).toContainText(bn ? '৩০ নভেম্বর ২০২৬ তোলা' : 'Taken 30 November 2026');
    await expect(item(sent.photos).getByTestId('review-photo').nth(1)).toContainText(bn ? 'কিমি' : 'km');
    // Small copies load as they come into view.
    await item(sent.photos).getByTestId('review-photos').scrollIntoViewIfNeeded();
    await expect.poll(() => item(sent.photos).locator('img').first().evaluate((img: HTMLImageElement) => (img.complete ? img.naturalWidth : 0)), { timeout: 30_000 }).toBeGreaterThan(0);
    await shot(page, 'queue', info.project.name, lang);

    // Approve the report.
    await item(sent.report).getByTestId('approve').click();
    await expect(item(sent.report)).toHaveCount(0);

    // Reject the photos, with one of the common reasons.
    await item(sent.photos).getByTestId('reject').click();
    await item(sent.photos).getByTestId('reason-unclear_photo').click();
    await shot(page, 'reject', info.project.name, lang);
    await item(sent.photos).getByTestId('confirm').click();
    await expect(item(sent.photos)).toHaveCount(0);

    // Block whoever sent the pin: their waiting pin is rejected with the same reason.
    await item(sent.pin).getByTestId('block').click();
    await item(sent.pin).getByTestId('reason-spam').click();
    await item(sent.pin).getByTestId('confirm').click();
    await expect(item(sent.pin)).toHaveCount(0);
    const refused = await sent.context.request.post('/api/contrib', { data: { kind: 'report', recordId, category: 'other', text: 'blocked now' }, headers: sameOrigin(baseURL!, testIp()) });
    expect(refused.status()).toBe(403);

    // Published: the approved report; take it down with a reason of our own.
    await page.getByRole('link', { name: bn ? 'প্রকাশিত' : 'Published', exact: true }).click();
    const published = page.locator(`[data-testid=queue-item][data-id="${sent.report}"]`);
    await expect(published).toBeVisible();
    await shot(page, 'published', info.project.name, lang);
    await published.getByTestId('remove').click();
    await published.getByTestId('reason-other').click();
    await published.getByTestId('reason-text').fill(`Names a private person ${token}`);
    await published.getByTestId('confirm').click();
    await expect(published).toHaveCount(0);

    // Blocked: lift it.
    await page.getByRole('link', { name: bn ? 'ব্লক করা' : 'Blocked', exact: true }).click();
    const row = page.getByTestId('blocked-row').filter({ hasText: sent.identity!.slice(0, 6) });
    await expect(row).toBeVisible();
    await shot(page, 'blocked', info.project.name, lang);
    await row.getByTestId('unblock').click();
    await expect(row).toHaveCount(0);

    // The log has every step, by this moderator, newest first.
    await page.getByRole('link', { name: bn ? 'লগ' : 'Log', exact: true }).click();
    const mine = page.getByTestId('log-row').filter({ hasText: label });
    await expect(mine.first()).toBeVisible();
    const actions = await mine.evaluateAll((rows) => rows.map((r) => r.getAttribute('data-action')));
    // (the wrong key tried first is logged under no moderator's name: review round 1)
    expect(actions).toEqual(['unblock', 'remove', 'block', 'reject', 'reject', 'approve', 'sign_in']);
    await expect(mine.filter({ hasText: `Names a private person ${token}` })).toHaveCount(1);
    await shot(page, 'log', info.project.name, lang);

    // The sender reads why, in their language.
    const senderPage = await sent.context.newPage();
    await sent.context.addCookies([{ name: 'lang', value: lang, url: baseURL! }]);
    await senderPage.goto('/me');
    await expect(senderPage.locator(`[data-testid=contribution][data-id="${sent.photos}"]`)).toContainText(bn ? 'ছবি অস্পষ্ট' : 'The photo is unclear');
    await expect(senderPage.locator(`[data-testid=contribution][data-id="${sent.report}"]`)).toContainText(`Names a private person ${token}`);
    await senderPage.close();

    // Signing out ends the console here.
    await page.getByTestId('admin-signout').click();
    await expect(page.getByTestId('admin-signin')).toBeVisible();
    await page.goto('/admin/log');
    await expect(page.getByTestId('log')).toHaveCount(0);

    // The refused wrong key is the one failed request this test made on purpose.
    const i = problems.findIndex((p) => /status of 403/.test(p));
    if (i >= 0) problems.splice(i, 1);
  });
}
