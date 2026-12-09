import type { CDPSession } from '@playwright/test';
import { cleanUp, closeE2eDb, e2eDb, identityOf, testIp } from '../src/lib/contrib/testing/e2e';
import { expect, PREVIEW_KEY, test } from './fixtures';

// Paths that cross features, wired or fixed when the feature branches were merged
// (docs/handoff/10-integration.md): search on the map, follows on a passkey account, and a
// correction request read and decided in the moderation console.

const PORT = Number(process.env.E2E_PORT || 3220);
const MARK = '[e2e integration — delete]';
// What this worker made. Tests of a file run in parallel workers, so each removes only its own.
const identities: (string | null)[] = [];
const names: string[] = [];
const moderators: string[] = [];
const requests: string[] = [];

test.afterAll(async () => {
  const db = e2eDb();
  if (requests.length) await db`delete from app.correction_request where request_id = any(${requests}::bigint[])`;
  const accounts = names.length ? (await db<{ account_id: string }[]>`select account_id from app.account where display_name = any(${names})`).map((r) => r.account_id) : [];
  if (accounts.length) await db`delete from app.follow where account_id = any(${accounts})`;
  await cleanUp({ identities, accounts, moderators });
  await closeE2eDb();
});

test('a place chosen in search on the map is selected there, and Back returns to the map', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('search-pill').click();
  await page.getByRole('combobox').pressSequentially('কাপাসিয়া', { delay: 40 });
  const kapasia = page.locator('[data-kind=place][href="/place/gazipur-kapasia"]');
  await expect(kapasia).toBeVisible({ timeout: 30_000 });
  await kapasia.click();
  // The overlay's own history entry goes first; the map's navigation then is not undone by it.
  await expect(page).toHaveURL(/[?&]place=U-166\b/);
  await expect(page.getByRole('combobox')).toHaveCount(0);
  // য় is written both ways in the data (one code point or two).
  await expect(page.getByTestId('place-title')).toHaveText(/^কাপাসি(?:\u09DF|\u09AF\u09BC)া উপজেলা$/);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`:${PORT}/$`));
});

test.describe('on a passkey account', () => {
  // Browsers refuse an IP address as a passkey's domain (e2e/auth-passkey.spec.ts).
  test.use({ baseURL: `http://localhost:${PORT}` });

  test('what is followed belongs to the account once signed in', async ({ page, context, baseURL }, info) => {
    test.skip(info.project.name !== 'desktop', 'one browser is enough');
    await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
    const cdp: CDPSession = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable', { enableUI: false });
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    });
    const name = `e2e ${Math.random().toString(36).slice(2, 7)} follows`;
    names.push(name);

    await page.goto(`${baseURL}/me`);
    await page.getByTestId('display-name').fill(name);
    await page.getByTestId('create-account').click();
    await expect(page.getByTestId('account-signed-in')).toBeVisible();
    identities.push(await identityOf(context));
    // /me leads to the follows and alerts.
    await expect(page.getByTestId('me-following')).toHaveAttribute('href', '/following');

    await page.goto(`${baseURL}/place/gazipur-kapasia`);
    const follow = page.getByTestId('follow-button').first();
    await follow.click();
    await expect(follow).toHaveAttribute('aria-pressed', 'true');
    // /following sees the account and sends the device's list to it.
    await page.goto(`${baseURL}/following`);
    await expect(page.getByTestId('following')).toBeVisible();
    await expect
      .poll(async () => {
        const [row] = await e2eDb()<{ n: number }[]>`
          select count(*)::int as n from app.follow f join app.account a using (account_id)
           where a.display_name = ${name} and f.kind = 'place' and f.target_id = 'U-166'`;
        return row.n;
      }, { timeout: 30_000 })
      .toBe(1);
  });
});

test('a correction request reaches the moderators, and its sender sees the decision', async ({ page, browser, baseURL }, info) => {
  test.skip(info.project.name !== 'desktop', 'one browser is enough');
  // Its own address: the form allows 10 requests an hour per address (corrections:ip).
  await page.context().setExtraHTTPHeaders({ 'x-real-ip': testIp() });
  await page.goto('/corrections?record=C-520801');
  await page.getByRole('radio', { name: 'কাজের জায়গা' }).check();
  await page.getByRole('radio', { name: 'এলাকার বাসিন্দা' }).check();
  const message = `রাস্তাটি পাশের ইউনিয়নে, আমি রোজ এই পথে যাই। ${MARK} ${Date.now()}`;
  await page.getByLabel('কী ভুল, আর ঠিকটা কী').fill(message);
  await page.getByTestId('correction-submit').click();
  await expect(page.getByTestId('correction-sent')).toBeVisible();
  identities.push(await identityOf(page.context()));
  const [{ id }] = await e2eDb()<{ id: string }[]>`select request_id::text as id from app.correction_request where message = ${message}`;
  requests.push(id);

  // A moderator reads it in the console and accepts it, with a note only moderators see.
  const moderator = `e2e-mod-corrections-${Date.now()}`;
  moderators.push(moderator);
  const modContext = await browser.newContext({ baseURL });
  try {
    expect((await modContext.request.get(`/?key=${encodeURIComponent(PREVIEW_KEY)}`, { maxRedirects: 0 })).status()).toBe(303);
    await modContext.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
    const mod = await modContext.newPage();
    await mod.goto('/admin/corrections');
    await mod.getByTestId('admin-label').fill(moderator);
    await mod.getByTestId('admin-key').fill(process.env.DESHMAP_ADMIN_KEY!);
    await mod.getByTestId('admin-signin').click();
    await expect(mod.getByTestId('admin-who')).toBeVisible();
    let item = mod.locator(`[data-testid=correction-item][data-request-id="${id}"]`);
    for (let i = 0; i < 20 && (await item.count()) === 0; i++) {
      const more = mod.getByRole('link', { name: 'আরও দেখুন' });
      if ((await more.count()) === 0) break;
      await more.click();
      item = mod.locator(`[data-testid=correction-item][data-request-id="${id}"]`);
    }
    await expect(item.getByTestId('correction-message')).toHaveText(message);
    await item.getByTestId('correction-note').fill('checked against the union map');
    await item.getByTestId('correction-accepted').click();
    await expect(mod.locator(`[data-testid=correction-item][data-request-id="${id}"]`)).toHaveCount(0);
    // The log keeps the decision.
    await mod.goto('/admin/log');
    await expect(mod.locator('[data-testid=log-row][data-action=correction]').first()).toContainText(moderator);
  } finally {
    await modContext.close();
  }

  await page.goto('/corrections');
  await expect(page.getByTestId('correction-mine')).toContainText('গৃহীত');
});
