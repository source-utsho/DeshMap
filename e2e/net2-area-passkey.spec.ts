import type { Browser, BrowserContext, CDPSession, Page } from '@playwright/test';
import { normaliseDetail, sealDetail } from '../src/lib/auth/contact';
import { cleanSignup, e2eAccount, e2eContactKeys, randomDetail, readOutbox, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { cleanUp, closeE2eDb, e2eDb, identityOf, sameOrigin } from '../src/lib/contrib/testing/e2e';
import { expect, mapReady, PREVIEW_KEY, test } from './fixtures';

// Network step 2 (sign-up), card C7: after the name, the area step and the offer of a passkey
// (docs/specs/network-2-sign-up/SPEC.md B6, B7, B8, B15; PLAN §7). Run with E2E_NET2=1. Passkeys
// need a real domain, so the whole file runs on http://localhost:<port> (as auth-passkey.spec.ts),
// with Chrome's virtual authenticator for the phone's fingerprint. Every address is made up
// (@example.com, random numbers), every name starts with "e2e", the network addresses are this
// file's own (203.0.113.60–79), and everything made is removed after.
//
// AREA_SHOTS=<dir> writes a screenshot of every new state into <dir>.

const PORT = Number(process.env.E2E_PORT || 3220);
test.use({ baseURL: `http://localhost:${PORT}` });

const SHOTS = process.env.AREA_SHOTS;
const KAPASIA = 'U-166'; // upazila, the map's place in the first test
const TOKE = 'UN-3489'; // a union of Kapasia
const AMTALI = 'PS-BD10040999'; // a pourashava (municipality)
const BARGUNA = 'D-1'; // a district

const made: E2eAccount[] = [];
const names: string[] = [];
const details: { way: 'email' | 'mobile'; detail: string }[] = [];
const identities: (string | null)[] = [];
const extra: BrowserContext[] = [];

test.afterAll(async () => {
  for (const c of extra) await c.close().catch(() => {});
  const db = e2eDb();
  const byName = names.length ? (await db<{ account_id: string }[]>`select account_id from app.account where display_name = any(${names})`).map((r) => r.account_id) : [];
  await cleanSignup({ accounts: [...made.map((a) => a.accountId), ...byName], details });
  // The devices' own rows (their follows went with the accounts above).
  const ids = identities.filter((i): i is string => Boolean(i));
  if (ids.length) await db`delete from app.follow where identity_id = any(${ids}) and account_id is null`;
  await cleanUp({ identities });
  await closeE2eDb();
});

const ownNet = () => `203.0.113.${60 + Math.floor(Math.random() * 20)}`;

async function visitor(context: BrowserContext, baseURL: string, lang: 'bn' | 'en'): Promise<string> {
  await context.addCookies([{ name: 'lang', value: lang, url: baseURL }]);
  const ip = ownNet();
  await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
  return ip;
}

/** Another browser (B7's other phone): the preview key, the language, a network address of its own. */
async function otherDevice(browser: Browser, baseURL: string, lang: 'bn' | 'en', viewport: { width: number; height: number } | null): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL, viewport: viewport ?? undefined, locale: lang === 'bn' ? 'bn-BD' : 'en-GB' });
  extra.push(context);
  const gate = await context.request.get(`${baseURL}/?key=${PREVIEW_KEY}`, { maxRedirects: 0 });
  expect(gate.status()).toBe(303);
  await visitor(context, baseURL, lang);
  return { context, page: await context.newPage() };
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(350); // the sheet's rise
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
}

/** Every visible button in the sheet is at least 44 px each way, and nothing scrolls sideways (B25). */
async function fits(page: Page) {
  const small = await page.getByTestId('join-sheet').evaluate((sheet) =>
    [...sheet.querySelectorAll('button')]
      .filter((b) => b.getClientRects().length > 0)
      .map((b) => ({ id: b.dataset.testid ?? b.textContent, ...b.getBoundingClientRect().toJSON() }))
      .filter((r) => r.height < 44 || r.width < 44),
  );
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function openSheet(page: Page) {
  await page.getByTestId('join-button').click();
  await expect(page.getByTestId('join-sheet')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('join-ways').locator('[data-testid^="join-way-"]').first()).toBeVisible({ timeout: 30_000 });
}

/** Joins by a new email up to the area step; returns the name given. */
async function joinToArea(page: Page, lang: 'bn' | 'en'): Promise<string> {
  await openSheet(page);
  const email = randomDetail('email');
  details.push({ way: 'email', detail: email });
  await page.getByTestId('join-way-email').click();
  await page.getByTestId('join-address-input').fill(email);
  const since = Date.now();
  await page.getByTestId('join-send').click();
  await expect(page.getByTestId('join-code')).toBeVisible();
  const mail = await readOutbox(email, { since });
  await page.getByTestId('join-code-input').fill(mail.code!);
  const name = `e2e ${Math.random().toString(36).slice(2, 7)} ${lang === 'bn' ? 'রহিমা' : 'Rahima'}`;
  names.push(name);
  await page.getByTestId('join-name-input').fill(name);
  await page.getByTestId('join-finish').click();
  await expect(page.getByTestId('join-area')).toBeVisible({ timeout: 30_000 });
  return name;
}

async function accountOf(name: string) {
  const [row] = await e2eDb()<{ account_id: string; area_place_id: string | null; passkeys: number }[]>`
    select a.account_id, a.area_place_id, (select count(*)::int from app.passkey p where p.account_id = a.account_id) as passkeys
      from app.account a where a.display_name = ${name}`;
  return row;
}

async function serverFollows(accountId: string): Promise<string[]> {
  return (await e2eDb()<{ target_id: string }[]>`select target_id from app.follow where account_id = ${accountId} and kind = 'place' order by target_id`).map((r) => r.target_id);
}

async function search(page: Page, text: string, placeId: string) {
  await page.getByTestId('join-area-search').fill(text);
  await expect(page.locator(`[data-testid="join-area-result"][data-place-id="${placeId}"]`)).toBeVisible({ timeout: 30_000 });
}

const listed = (page: Page, placeId: string) => page.locator(`[data-testid="followed-place"][data-follow-id="${placeId}"]`);

async function authenticator(page: Page, context: BrowserContext): Promise<CDPSession> {
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable', { enableUI: false });
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  return cdp;
}

for (const lang of ['bn', 'en'] as const) {
  test.describe(`area and passkey (${lang})`, () => {
    test('from the feed: the map’s place first, a union and a municipality found, the chosen area followed and unfollowable', async ({ page, context, baseURL, viewport, allowProblems, problems }) => {
      allowProblems.value = true;
      await visitor(context, baseURL!, lang);
      const wide = (viewport?.width ?? 0) >= 1024;
      await page.goto(`/?place=${KAPASIA}`);
      await mapReady(page);
      await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
      await page.getByTestId(wide ? 'sheet-feed-link' : 'rail-stories').click();
      await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
      const name = await joinToArea(page, lang);

      // B15: the place on the map is offered first.
      await expect(page.getByTestId('join-title')).toHaveText(lang === 'bn' ? 'আপনার এলাকা' : 'Your area');
      await expect(page.getByTestId('join-area')).toContainText(lang === 'bn' ? 'DeshMap খুললে এই এলাকার মানচিত্র ও ফিড আগে আসবে।' : 'DeshMap will open on this area’s map and feed.');
      const offered = page.getByTestId('join-area-offered');
      await expect(offered).toHaveAttribute('data-place-id', KAPASIA);
      await expect(offered).toContainText(lang === 'bn' ? 'কাপাসিয়া উপজেলা' : 'Kapasia Upazila');
      await fits(page);
      await shot(page, `${lang}-1-area-offered`);

      // Any union or municipality can be searched (B15).
      await search(page, lang === 'bn' ? 'টোক' : 'Toke', TOKE);
      await expect(page.locator(`[data-testid="join-area-result"][data-place-id="${TOKE}"]`)).toContainText(lang === 'bn' ? 'কাপাসিয়া উপজেলা, গাজীপুর' : 'Kapasia Upazila, Gazipur');
      await fits(page);
      await shot(page, `${lang}-2-area-search`);
      await search(page, lang === 'bn' ? 'আমতলী' : 'Amtali', AMTALI);
      // Nothing too wide to be an area is offered.
      await page.getByTestId('join-area-search').fill(lang === 'bn' ? 'বরিশাল বিভাগ' : 'Barisal Division');
      await page.waitForTimeout(1500);
      expect(await page.locator('[data-testid="join-area-result"][data-tier="division"]').count()).toBe(0);
      await page.getByTestId('join-area-search').fill('qqxzv');
      await expect(page.getByTestId('join-area-none')).toBeVisible({ timeout: 30_000 });
      await shot(page, `${lang}-3-area-none`);
      await search(page, lang === 'bn' ? 'টোক' : 'Toke', TOKE);
      await page.locator(`[data-testid="join-area-result"][data-place-id="${TOKE}"]`).click();

      // B8: the passkey is offered once, after the account was made. Skipped here.
      await expect(page.getByTestId('join-passkey-offer')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('join-passkey-offer')).toContainText(lang === 'bn' ? 'টোক ইউনিয়ন' : 'Toke Union');
      await fits(page);
      await shot(page, `${lang}-4-passkey-offer-area`);
      await page.getByTestId('join-passkey-skip').click();
      await expect(page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 30_000 });
      await expect(page.getByText(lang === 'bn' ? `DeshMap-এ স্বাগতম, ${name}।` : `Welcome to DeshMap, ${name}.`)).toBeVisible();
      await expect(page.getByTestId('feed-join')).toHaveCount(0, { timeout: 30_000 });

      const account = await accountOf(name);
      expect(account.area_place_id).toBe(TOKE);
      expect(account.passkeys).toBe(0);
      expect(await serverFollows(account.account_id)).toEqual([TOKE]);

      // Choosing an area follows it: it is on the Following page, and can be unfollowed there.
      await page.goto('/following');
      await expect(listed(page, TOKE)).toBeVisible({ timeout: 30_000 });
      await listed(page, TOKE).getByTestId('unfollow').click();
      await expect(listed(page, TOKE)).toHaveCount(0);
      await expect.poll(() => serverFollows(account.account_id), { timeout: 15_000 }).toEqual([]);
      await page.reload();
      await expect(page.getByTestId('following')).toBeVisible({ timeout: 30_000 });
      await expect(listed(page, TOKE)).toHaveCount(0);
      // Unfollowing does not clear the area (PLAN §2 l).
      expect((await accountOf(name)).area_place_id).toBe(TOKE);
      expect(problems.filter((p) => !p.includes('Failed to load resource'))).toEqual([]);
    });

    test('from Following: the last place offered, the area skipped, a passkey added, and no offer on the next sign-in', async ({ page, context, baseURL, allowProblems }) => {
      allowProblems.value = true;
      await visitor(context, baseURL!, lang);
      await authenticator(page, context);
      // Elsewhere than the map, the last place the map showed is offered.
      await context.addInitScript((id) => {
        if (!localStorage.getItem('deshmap.lastPlace')) localStorage.setItem('deshmap.lastPlace', JSON.stringify({ placeId: id, tier: 'district', nameBn: 'বরগুনা', nameEn: 'Barguna', bbox: null }));
      }, BARGUNA);
      await page.goto('/following');
      await expect(page.getByTestId('following-join')).toBeVisible();
      const name = await joinToArea(page, lang);
      await expect(page.getByTestId('join-area-offered')).toHaveAttribute('data-place-id', BARGUNA);
      await expect(page.getByTestId('join-area-offered')).toContainText(lang === 'bn' ? 'বরগুনা জেলা' : 'Barguna District');

      // A refused area says so in plain words and stays on the step (the server's answer is faked here).
      await page.route('**/api/auth/area', (route) => route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ type: 'not_a_place' }) }));
      await page.getByTestId('join-area-offered').click();
      await expect(page.getByTestId('join-error')).toContainText(lang === 'bn' ? 'এলাকা হিসেবে বেছে নেওয়া যায় না' : 'This place cannot be an area');
      await expect(page.getByTestId('join-area')).toBeVisible();
      await shot(page, `${lang}-6-area-refused`);
      await page.unroute('**/api/auth/area');

      // B6: the area can be skipped.
      await page.getByTestId('join-area-skip').click();
      await expect(page.getByTestId('join-passkey-offer')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('join-passkey-offer')).not.toContainText(lang === 'bn' ? 'বরগুনা' : 'Barguna');
      await shot(page, `${lang}-5-passkey-offer`);
      // A failed try leaves the offer open with a line; the next try works.
      await page.route('**/api/auth/register/options', (route) => route.fulfill({ status: 500, body: '' }));
      await page.getByTestId('join-passkey-add').click();
      await expect(page.getByTestId('join-error')).toBeVisible();
      await expect(page.getByTestId('join-passkey-offer')).toBeVisible();
      await shot(page, `${lang}-7-passkey-failed`);
      await page.unroute('**/api/auth/register/options');
      await page.getByTestId('join-passkey-add').click();
      await expect(page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 30_000 });
      await expect(page.getByText(lang === 'bn' ? `DeshMap-এ স্বাগতম, ${name}।` : `Welcome to DeshMap, ${name}.`)).toBeVisible();
      const account = await accountOf(name);
      expect(account.area_place_id).toBeNull();
      expect(account.passkeys).toBe(1);
      expect(await serverFollows(account.account_id)).toEqual([]);

      // Signed out and back in with the passkey: a returning member is not offered anything again.
      await page.goto('/me');
      await expect(page.getByTestId('account-signed-in')).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('signout').click();
      await expect(page.getByTestId('account-signed-out')).toBeVisible({ timeout: 30_000 });
      await openSheet(page);
      await page.getByTestId('join-passkey').click();
      await expect(page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 30_000 });
      await expect(page.getByTestId('account-name')).toHaveText(name, { timeout: 30_000 });
      expect((await accountOf(name)).passkeys).toBe(1);
    });

    test('a second device signing in by code finds the same name, area and follows, and its own follow becomes the account’s', async ({ browser, page, context, baseURL, viewport, allowProblems }) => {
      test.slow();
      allowProblems.value = true;
      // The first device: a member with a mobile number and an email, who chose Kapasia as the area there.
      const ip = await visitor(context, baseURL!, lang);
      const account = await e2eAccount({ way: 'mobile', displayName: `e2e ${Math.random().toString(36).slice(2, 7)} ${lang === 'bn' ? 'করিম' : 'Karim'}` });
      made.push(account);
      details.push({ way: 'mobile', detail: account.detail });
      const email = normaliseDetail('email', randomDetail('email'))!;
      details.push({ way: 'email', detail: email });
      const sealed = sealDetail('email', email, e2eContactKeys());
      await e2eDb()`insert into app.account_way (account_id, way, mark, locked, masked) values (${account.accountId}, 'email', ${sealed.mark}, ${sealed.locked}, ${sealed.masked})`;
      await context.addCookies([{ ...account.cookie, url: baseURL! }]);
      await page.goto('/following');
      identities.push(await identityOf(context));
      const set = await page.request.post('/api/auth/area', { data: { placeId: KAPASIA }, headers: sameOrigin(baseURL!, ip) });
      expect(set.status()).toBe(200);
      expect(await serverFollows(account.accountId)).toEqual([KAPASIA]);

      // A new phone with nothing followed signs in by its number: the area's follow is there at once.
      const second = await otherDevice(browser, baseURL!, lang, viewport);
      await second.page.goto('/following');
      await expect(second.page.getByTestId('following')).toHaveAttribute('data-status', 'empty');
      await openSheet(second.page);
      await second.page.getByTestId('join-way-mobile').click();
      await second.page.getByTestId('join-address-input').fill(`0${account.detail.slice(4)}`);
      await second.page.getByTestId('join-send').click();
      // The preview code is drawn in the page's digits (C15 item 14): read it back in Latin ones.
      const shown = /(\d{6})/.exec(((await second.page.getByTestId('join-preview').textContent()) ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))))![1];
      await second.page.getByTestId('join-code-input').fill(shown);
      // A returning member: no area step, no passkey offer.
      await expect(second.page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 30_000 });
      identities.push(await identityOf(second.context));
      // The list is shared with the server from the next look at the page (FollowingView).
      await second.page.goto('/following');
      await expect(listed(second.page, KAPASIA)).toBeVisible({ timeout: 30_000 });
      await second.page.goto('/me');
      await expect(second.page.getByTestId('account-name')).toHaveText(account.displayName, { timeout: 30_000 });

      // A third phone follows Barguna before signing in by email: the follow becomes the account's.
      const third = await otherDevice(browser, baseURL!, lang, viewport);
      await third.page.goto('/place/barguna');
      const follow = third.page.getByTestId('page-header').getByTestId('follow-button');
      await expect(follow).toHaveAttribute('data-ready', '', { timeout: 30_000 });
      await follow.click();
      await expect(follow).toHaveAttribute('aria-pressed', 'true');
      await third.page.goto('/following');
      await expect(listed(third.page, BARGUNA)).toBeVisible({ timeout: 30_000 });
      await openSheet(third.page);
      await third.page.getByTestId('join-way-email').click();
      await third.page.getByTestId('join-address-input').fill(email);
      const since = Date.now();
      await third.page.getByTestId('join-send').click();
      const mail = await readOutbox(email, { since });
      await third.page.getByTestId('join-code-input').fill(mail.code!);
      await expect(third.page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 30_000 });
      identities.push(await identityOf(third.context));
      await third.page.goto('/following');
      await expect(listed(third.page, KAPASIA)).toBeVisible({ timeout: 30_000 });
      await expect(listed(third.page, BARGUNA)).toBeVisible();
      await expect.poll(() => serverFollows(account.accountId), { timeout: 15_000 }).toEqual([BARGUNA, KAPASIA].sort());

      // And the second phone, back on Following, has Barguna too; a bare address opens on the area.
      await second.page.goto('/following');
      await expect(listed(second.page, BARGUNA)).toBeVisible({ timeout: 30_000 });
      await second.page.goto('/');
      await expect.poll(() => new URL(second.page.url()).searchParams.get('place'), { timeout: 30_000 }).toBe(KAPASIA);
    });
  });
}

test('a browser that cannot hold a passkey is not offered one', async ({ page, context, baseURL, allowProblems }) => {
  allowProblems.value = true;
  await visitor(context, baseURL!, 'en');
  await context.addInitScript(() => {
    delete (window as unknown as { PublicKeyCredential?: unknown }).PublicKeyCredential;
  });
  await page.goto('/me');
  await expect(page.getByTestId('account-signed-out')).toBeVisible();
  const name = await joinToArea(page, 'en');
  await page.getByTestId('join-area-skip').click();
  await expect(page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId('join-passkey-offer')).toHaveCount(0);
  await expect(page.getByTestId('account-name')).toHaveText(name, { timeout: 30_000 });
});
