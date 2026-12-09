import type { Browser, BrowserContext, Page } from '@playwright/test';
import { adminSignIn, cleanUp, closeE2eDb, e2eDb, identityOf, sameOrigin, sampleWork, testIp } from '../src/lib/contrib/testing/e2e';
import { makeJpeg } from '../src/lib/contrib/testing/images';
import { expect, mapIdle, PREVIEW_KEY, SCREENSHOTS, test } from './fixtures';

// Pictures of every screen of this feature, in both languages and both themes, for a person to
// look at (e2e/screenshots/screens-*). The journeys themselves are tested in the other specs; this
// one only checks that each screen renders, quietly, with real data behind it.

const VARIANTS = [
  ['bn', 'light'],
  ['bn', 'dark'],
  ['en', 'light'],
  ['en', 'dark'],
] as const;

const opened: BrowserContext[] = [];
const moderators: string[] = [];

test.afterAll(async () => {
  const identities = [];
  for (const c of opened) {
    identities.push(await identityOf(c).catch(() => null));
    await c.close().catch(() => {});
  }
  await cleanUp({ identities, moderators });
  await closeE2eDb();
});

async function visitor(browser: Browser, baseURL: string, project: { viewport: { width: number; height: number } | null; isMobile?: boolean; hasTouch?: boolean; deviceScaleFactor?: number }) {
  const context = await browser.newContext({ baseURL, viewport: project.viewport, isMobile: project.isMobile, hasTouch: project.hasTouch, deviceScaleFactor: project.deviceScaleFactor, locale: 'bn-BD', timezoneId: 'Asia/Dhaka' });
  opened.push(context);
  await context.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 });
  await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
  return context;
}

async function seed(context: BrowserContext, baseURL: string, recordId: string, token: string) {
  const headers = sameOrigin(baseURL, testIp());
  const post = async (url: string, data: unknown) => (await context.request.post(url, { data, headers })).json();
  const upload = async (w: number, h: number, exif?: Parameters<typeof makeJpeg>[2]) =>
    (await (await context.request.post('/api/media', { data: await makeJpeg(w, h, exif), headers: { ...headers, 'content-type': 'image/jpeg' } })).json()).mediaId as string;
  const report = await post('/api/contrib', { kind: 'report', recordId, category: 'stopped', text: `কাজ তিন সপ্তাহ ধরে বন্ধ, রাস্তার এক পাশে খোয়া পড়ে আছে। ${token}` });
  const photos = await post('/api/contrib', {
    kind: 'photos',
    recordId,
    photos: [
      { mediaId: await upload(1600, 1200, { dateTimeOriginal: '2026:10:02 08:00:00', lat: 24.101, lng: 90.58 }), tag: 'before' },
      { mediaId: await upload(1200, 1600, { dateTimeOriginal: '2026:11:20 15:30:00' }), tag: 'during' },
      { mediaId: await upload(1600, 1200), tag: 'after' },
    ],
  });
  const pin = await post('/api/contrib', { kind: 'pin', recordId, lng: 90.5933, lat: 24.1047, zoom: 16 });
  return { report: report.id as string, photos: photos.id as string, pin: pin.id as string };
}

test('every screen, in both languages and both themes', async ({ browser, baseURL, page }, info) => {
  test.setTimeout(900_000);
  const project = { viewport: page.viewportSize(), isMobile: info.project.use.isMobile, hasTouch: info.project.use.hasTouch, deviceScaleFactor: info.project.use.deviceScaleFactor };
  const token = Math.random().toString(36).slice(2, 7);
  const phone = info.project.name === 'phone';
  const shown = await sampleWork(60 + (phone ? 1 : 0));
  const waiting = await sampleWork(62 + (phone ? 1 : 0));

  // A work with approved contributions, and a citizen with items waiting on another.
  const citizen = await visitor(browser, baseURL!, project);
  const published = await seed(citizen, baseURL!, shown.recordId, token);
  const pending = await seed(citizen, baseURL!, waiting.recordId, token);
  const [{ max }] = await e2eDb()<{ max: string }[]>`select (min(contribution_id) - 1)::text as max from app.contribution where contribution_id = any(${[pending.report, pending.photos, pending.pin]}::bigint[])`;
  const mod = await visitor(browser, baseURL!, project);
  moderators.push(await adminSignIn(mod.request, baseURL!, `e2e-mod-${token}`));
  for (const id of [published.report, published.photos, published.pin]) {
    expect((await mod.request.post('/api/admin/moderate', { data: { contributionId: id, action: 'approve' }, headers: sameOrigin(baseURL!, testIp()) })).status()).toBe(200);
  }
  const fresh = await visitor(browser, baseURL!, project);

  const capture = async (p: Page, name: string, variant: string, selector?: string) => {
    const path = `${SCREENSHOTS}/screens-${name}-${info.project.name}-${variant}.png`;
    if (selector) {
      const el = p.locator(selector).first();
      await el.scrollIntoViewIfNeeded();
      await el.screenshot({ path });
    } else {
      await p.evaluate(() => window.scrollTo(0, 0));
      await p.screenshot({ path, fullPage: true });
    }
  };
  // Like the fixtures' page: act once the page answers (React has hydrated), not before.
  const go = async (p: Page, url: string) => {
    await p.goto(url);
    await p.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 60_000 });
  };
  // Every image on the page loaded (small copies are lazy: make them load now), or ten seconds.
  const settle = async (p: Page) => {
    await p.evaluate(() => {
      for (const img of document.querySelectorAll('img')) img.loading = 'eager';
    });
    await p.waitForFunction(() => [...document.querySelectorAll('img')].every((img) => img.complete), undefined, { timeout: 10_000 }).catch(() => {});
  };

  for (const [lang, theme] of VARIANTS) {
    const variant = `${lang}-${theme}`;
    for (const c of [citizen, mod, fresh]) await c.addCookies([{ name: 'lang', value: lang, url: baseURL! }, { name: 'theme', value: theme, url: baseURL! }]);
    const cp = await citizen.newPage();
    const mp = await mod.newPage();
    const fp = await fresh.newPage();
    for (const p of [cp, mp, fp]) p.setDefaultNavigationTimeout(60_000);
    for (const p of [cp, mp, fp]) {
      p.on('pageerror', (e) => expect.soft(e.message, 'page error').toBe(''));
      p.on('console', (m) => {
        if (m.type() === 'error') expect.soft(m.text(), 'console error').toBe('');
      });
    }

    // The work page's slots: what citizens added (approved), the way in.
    await go(fp, `/w/${shown.recordId}`);
    await expect(fp.getByTestId('citizen-photos').locator('button')).toHaveCount(3);
    await settle(fp);
    await capture(fp, 'work-citizen-media', variant, '[data-testid=citizen-media]');
    await capture(fp, 'work-entry', variant, '[data-testid=contribute-entry]');
    // …and, for the author, their own items still waiting.
    await go(cp, `/w/${waiting.recordId}`);
    await expect(cp.getByTestId('own-pending')).toBeVisible();
    await settle(cp);
    await capture(cp, 'work-own-pending', variant, '[data-testid=citizen-media]');

    // The three forms.
    await go(fp, `/contribute/${waiting.recordId}?add=photos`);
    await capture(fp, 'contribute-photos', variant);
    await go(fp, `/contribute/${waiting.recordId}?add=report`);
    await fp.getByTestId('category-poor_quality').click();
    await fp.getByTestId('report-text').fill('ঢালাইয়ের ওপর এরই মধ্যে ফাটল দেখা দিয়েছে।');
    await capture(fp, 'contribute-report', variant);
    await go(fp, `/contribute/${waiting.recordId}?add=pin`);
    await expect(fp.getByTestId('pin-map')).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
    await mapIdle(fp);
    await capture(fp, 'contribute-pin', variant);

    // /me: signed out with nothing sent; and the citizen's own list.
    await go(fp, '/me');
    await capture(fp, 'me-empty', variant);
    await go(cp, '/me');
    await settle(cp);
    await capture(cp, 'me-items', variant);

    // The console: sign-in, queue, published, log, blocked.
    await go(fp, '/admin');
    await capture(fp, 'admin-signin', variant);
    await go(mp, `/admin?after=${max}`);
    await expect(mp.locator(`[data-testid=queue-item][data-id="${pending.photos}"]`)).toBeVisible();
    await mp.locator(`[data-testid=queue-item][data-id="${pending.photos}"] [data-testid=review-photos]`).scrollIntoViewIfNeeded();
    await settle(mp);
    await capture(mp, 'admin-queue', variant);
    await go(mp, '/admin/published');
    await settle(mp);
    await capture(mp, 'admin-published', variant);
    await go(mp, '/admin/log');
    await capture(mp, 'admin-log', variant);
    await go(mp, '/admin/blocked');
    await capture(mp, 'admin-blocked', variant);

    for (const p of [cp, mp, fp]) await p.close();
  }
});
