import type { BrowserContext, Page } from '@playwright/test';
import { markOf, normaliseDetail } from '../src/lib/auth/contact';
import { cleanSignup, e2eAccount, e2eContactKeys, randomDetail, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { closeE2eDb, e2eDb } from '../src/lib/contrib/testing/e2e';
import { newIdentityId, sessionKey, signedValue } from '../src/lib/identity/token';
import { contrib as contribBn } from '../src/lib/i18n/messages/bn/contrib';
import { join as joinBn } from '../src/lib/i18n/messages/bn/join';
import { contrib as contribEn } from '../src/lib/i18n/messages/en/contrib';
import { join as joinEn } from '../src/lib/i18n/messages/en/join';
import { expect, setOffline, test } from './fixtures';

// Network step 2 (sign-up), card C12 part b: the "Delete account" screen on /me (SPEC B19, B20).
// Run with E2E_NET2=1: text codes are shown on the screen (the preview line), so a made-up person
// can join by number. The server writes to the live `app` schema: every account here is this
// spec's own (names "e2e…", numbers made at random), found only by the marks of its own numbers
// and removed by cleanSignup with its refused marks; the network addresses are this file's own
// (203.0.113.140–159).
//
// DELETE_SHOTS=<dir> writes a screenshot of every state of the screen into <dir>.

const SHOTS = process.env.DELETE_SHOTS;
const WORDS = { bn: joinBn, en: joinEn } as const;
const say = (lang: 'bn' | 'en', key: keyof typeof joinEn) => WORDS[lang][key] as string;

const made: E2eAccount[] = [];
const details: { way: 'email' | 'mobile'; detail: string }[] = [];
const identities: string[] = [];

test.afterEach(async () => {
  await cleanSignup({ accounts: made.map((a) => a.accountId), details: [...details] });
  if (identities.length) await e2eDb()`delete from app.identity where identity_id = any(${identities})`;
  made.length = 0;
  details.length = 0;
  identities.length = 0;
});
test.afterAll(async () => {
  await closeE2eDb();
});

const ownNet = () => `203.0.113.${140 + Math.floor(Math.random() * 20)}`;

async function visitor(context: BrowserContext, baseURL: string, lang: 'bn' | 'en') {
  const ip = ownNet();
  await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
  await context.addCookies([{ name: 'lang', value: lang, url: baseURL }]);
}

async function member(context: BrowserContext, baseURL: string, lang: 'bn' | 'en', options: Parameters<typeof e2eAccount>[0] = {}): Promise<E2eAccount> {
  await visitor(context, baseURL, lang);
  const account = await e2eAccount(options);
  made.push(account);
  details.push({ way: account.way as 'email' | 'mobile', detail: account.detail });
  await context.addCookies([{ ...account.cookie, url: baseURL }]);
  return account;
}

/** A made-up mobile number of this run, in its normal form. */
function number(): string {
  const detail = normaliseDetail('mobile', randomDetail('mobile'))!;
  details.push({ way: 'mobile', detail });
  return detail;
}
const localNumber = (detail: string) => `0${detail.slice(4)}`;
const accountsOf = async (detail: string) =>
  e2eDb()<{ account_id: string; display_name: string; area_place_id: string | null }[]>`
    select a.account_id, a.display_name, a.area_place_id from app.account a join app.account_way w using (account_id)
     where w.way = 'mobile' and w.mark = ${markOf('mobile', detail, e2eContactKeys())}`;
const exists = async (accountId: string) =>
  (await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.account where account_id = ${accountId}`)[0].n === 1;

async function shot(page: Page, name: string, part = 'delete-account') {
  if (!SHOTS) return;
  await page.getByTestId(part).evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png`, fullPage: false });
}

/** Every visible button of the delete section is at least 44 px each way; nothing scrolls sideways. */
async function fits(page: Page, part = 'delete-account') {
  const small = await page.getByTestId(part).evaluate((section) =>
    [...section.querySelectorAll('button')]
      .filter((b) => b.getClientRects().length > 0)
      .map((b) => ({ id: b.dataset.testid ?? b.textContent, ...b.getBoundingClientRect().toJSON() }))
      .filter((r) => r.height < 44 || r.width < 44),
  );
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function openMe(page: Page) {
  await page.goto('/me');
  await expect(page.getByTestId('delete-open')).toBeVisible({ timeout: 30_000 });
}

async function openPanel(page: Page) {
  await page.getByTestId('delete-open').click();
  await expect(page.getByTestId('delete-panel')).toBeVisible({ timeout: 30_000 });
}

/** A device identity of this test, blocked by a moderator, held by the browser (its own row). */
async function blockedDevice(context: BrowserContext, baseURL: string) {
  const identityId = newIdentityId();
  identities.push(identityId);
  await e2eDb()`insert into app.identity (identity_id, blocked_at, block_reason) values (${identityId}, now(), 'e2e block')`;
  await context.addCookies([{ name: 'dm_id', value: signedValue(identityId, sessionKey(), 'identity:v1'), url: baseURL }]);
}

/** Taps "Yes, delete it now" and waits for the line, which then has the focus (fix round, point 4). */
async function tryDelete(page: Page, line: string) {
  await page.getByTestId('delete-confirm').click();
  await expect(page.getByTestId('delete-line')).toHaveText(line);
  await expect(page.getByTestId('delete-line')).toBeFocused();
  await expect(page.getByTestId('delete-done')).toHaveCount(0);
  await expect(page.getByTestId('delete-confirm')).toBeEnabled();
}

/** Joins (or tries to) on /me by number with the code the preview line shows. */
async function joinByNumber(page: Page, detail: string) {
  await page.getByTestId('join-button').click();
  await expect(page.getByTestId('join-sheet')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('join-way-mobile').click();
  await page.getByTestId('join-address-input').fill(localNumber(detail));
  await page.getByTestId('join-send').click();
  await expect(page.getByTestId('join-preview')).toBeVisible({ timeout: 30_000 });
  // The preview code is drawn in the page's digits (C15 item 14): read it back in Latin ones.
  const code = /(\d{6})/.exec(((await page.getByTestId('join-preview').textContent()) ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))))![1];
  await page.getByTestId('join-code-input').fill(code);
}

async function finishNew(page: Page, name: string) {
  await expect(page.getByTestId('join-name')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('join-name-input').fill(name);
  await page.getByTestId('join-finish').click();
  await page.getByTestId('join-area-skip').click();
  await page.getByTestId('join-passkey-skip').click();
  await expect(page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 30_000 });
}

const followItems = (page: Page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem('dm-follow-v1');
    return raw ? ((JSON.parse(raw) as { items?: unknown[] }).items ?? []).length : 0;
  });

for (const lang of ['bn', 'en'] as const) {
  test.describe(`deleting the account (${lang})`, () => {
    test('join by the preview code, delete, and the same number joins again as a new account', async ({ page, context, baseURL }) => {
      await visitor(context, baseURL!, lang);
      const detail = number();
      await page.goto('/me');
      await joinByNumber(page, detail);
      await finishNew(page, `e2e first ${lang}`);
      const [first] = await accountsOf(detail);
      expect(first.display_name).toBe(`e2e first ${lang}`);
      // What the account has: an area, a follow on the server and one on this device.
      await e2eDb()`update app.account set area_place_id = 'U-1' where account_id = ${first.account_id}`;
      await e2eDb()`insert into app.follow (identity_id, kind, target_id, account_id)
                    select identity_id, 'place', 'U-1', ${first.account_id} from app.session where account_id = ${first.account_id} and identity_id is not null limit 1`;
      expect((await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.follow where account_id = ${first.account_id}`)[0].n).toBe(1);
      await page.evaluate(() =>
        localStorage.setItem('dm-follow-v1', JSON.stringify({ v: 1, items: [{ kind: 'place', id: 'U-1', since: new Date().toISOString() }], seen: {}, sync: true, pending: [], lastVisit: null })),
      );

      await openMe(page);
      await expect(page.getByTestId('delete-open')).toHaveText(say(lang, 'delete.button'));
      await expect(page.getByTestId('delete-panel')).toHaveCount(0);
      await shot(page, `${lang}-1-closed`);

      // Its code is fetched on the tap, not with the page.
      await page.waitForLoadState('networkidle').catch(() => {});
      const scripts = () => page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes('.js')));
      const before = new Set(await scripts());
      await openPanel(page);
      expect((await scripts()).filter((s) => !before.has(s)).length).toBeGreaterThan(0);

      await expect(page.getByRole('group', { name: say(lang, 'delete.title') })).toBeVisible();
      await expect(page.getByTestId('delete-what')).toHaveText(say(lang, 'delete.what'));
      await expect(page.getByTestId('delete-panel')).toContainText(say(lang, 'delete.final'));
      await expect(page.getByTestId('delete-keep')).toHaveText(say(lang, 'delete.keep'));
      await fits(page);
      await shot(page, `${lang}-2-ask`);

      await page.getByTestId('delete-confirm').click();
      await expect(page.getByTestId('delete-done')).toHaveText(say(lang, 'delete.done'), { timeout: 30_000 });
      expect(new URL(page.url()).pathname).toBe('/me');
      expect(new URL(page.url()).hash).toBe('');
      await expect(page.getByTestId('account-signed-out')).toBeVisible();
      await expect(page.getByTestId('delete-open')).toHaveCount(0);
      expect(await followItems(page)).toBe(0);
      expect(await exists(first.account_id)).toBe(false);
      expect(await accountsOf(detail)).toEqual([]);
      await fits(page, 'delete-done');
      await shot(page, `${lang}-3-done`, 'delete-done');
      // A reload says nothing again.
      await page.reload();
      await expect(page.getByTestId('account-signed-out')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('delete-done')).toHaveCount(0);

      // The same number joins again: a new account, asked for its name, with no old area or follows.
      await joinByNumber(page, detail);
      await finishNew(page, `e2e second ${lang}`);
      const [second] = await accountsOf(detail);
      expect(second.account_id).not.toBe(first.account_id);
      expect(second.display_name).toBe(`e2e second ${lang}`);
      expect(second.area_place_id).toBeNull();
      const [{ n }] = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.follow where account_id = ${second.account_id}`;
      expect(n).toBe(0);
      await expect(page.locator('main')).toContainText(`e2e second ${lang}`);
      await expect(page.locator('main')).not.toContainText(`e2e first ${lang}`);
    });

    test('a blocked member may delete; joining again with the same number is refused after the proof', async ({ page, context, baseURL, allowProblems }) => {
      allowProblems.value = true; // the browser logs the 403 of the refused number
      const detail = number();
      const account = await member(context, baseURL!, lang, { way: 'mobile', detail });
      await e2eDb()`update app.account set blocked_at = now(), block_reason = 'e2e block' where account_id = ${account.accountId}`;
      await openMe(page);
      await openPanel(page);
      await expect(page.getByTestId('delete-panel')).toContainText(say(lang, 'delete.final.blocked'));
      await fits(page);
      await shot(page, `${lang}-4-ask-blocked`);
      await page.getByTestId('delete-confirm').click();
      await expect(page.getByTestId('delete-done')).toBeVisible({ timeout: 30_000 });
      expect(await exists(account.accountId)).toBe(false);
      const [{ n }] = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.refused_mark where way = 'mobile' and mark = ${markOf('mobile', detail, e2eContactKeys())}`;
      expect(n).toBe(1);

      // The code is right, then the number is refused: no account is made.
      await joinByNumber(page, detail);
      await expect(page.getByTestId('join-error')).toContainText(say(lang, 'refused'), { timeout: 30_000 });
      await expect(page.getByTestId('join-name')).toHaveCount(0);
      expect(await accountsOf(detail)).toEqual([]);
      await shot(page, `${lang}-5-join-again-refused`, 'join-sheet');
    });

    test('Escape and "Keep my account" leave everything as it was', async ({ page, context, baseURL }) => {
      const account = await member(context, baseURL!, lang);
      let asked = 0;
      page.on('request', (r) => {
        if (r.url().includes('/api/auth/account/delete')) asked += 1;
      });
      await openMe(page);
      await openPanel(page);
      await expect(page.getByTestId('delete-keep')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('delete-panel')).toHaveCount(0);
      await expect(page.getByTestId('delete-open')).toBeFocused();

      await openPanel(page);
      await page.getByTestId('delete-keep').click();
      await expect(page.getByTestId('delete-panel')).toHaveCount(0);
      await expect(page.getByTestId('delete-open')).toBeFocused();
      expect(asked).toBe(0);
      expect(await exists(account.accountId)).toBe(true);
      await page.reload();
      await expect(page.getByTestId('delete-open')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('account-signed-out')).toHaveCount(0);
    });

    test('every refusal has a plain line and the account is never shown as deleted', async ({ page, context, baseURL, allowProblems }) => {
      allowProblems.value = true; // the browser logs the refused requests
      const account = await member(context, baseURL!, lang);
      const answer = (status: number, type: string) =>
        page.route('**/api/auth/account/delete', (route) => route.fulfill({ status, contentType: 'application/problem+json', body: JSON.stringify({ type }) }));
      await openMe(page);
      await openPanel(page);

      // Refused before deleting: each says nothing was deleted.
      await setOffline(page, true);
      await tryDelete(page, say(lang, 'delete.error.offline'));
      await shot(page, `${lang}-6-offline`);
      await setOffline(page, false);
      const answers: [string, number, string, keyof typeof joinEn][] = [
        ['forbidden', 403, 'not_own_page', 'delete.error.forbidden'],
        ['limited', 429, 'rate_limited', 'delete.error.rate_limited'],
        ['server', 500, 'server_error', 'delete.error.generic'],
      ];
      for (const [name, status, type, key] of answers) {
        await answer(status, type);
        await tryDelete(page, say(lang, key));
        await shot(page, `${lang}-6-${name}`);
        await page.unroute('**/api/auth/account/delete');
      }

      // A fresh panel. The connection breaks on the way: not known. From then on no answer in this
      // panel says nothing was deleted: offline, 429 and 403 say it is not known (fix round, point 1),
      // and a 401 says it was most probably deleted.
      await openMe(page);
      await openPanel(page);
      await page.route('**/api/auth/account/delete', (route) => route.abort('connectionreset'));
      await tryDelete(page, say(lang, 'delete.error.network'));
      await shot(page, `${lang}-6-network`);
      await page.unroute('**/api/auth/account/delete');
      await setOffline(page, true);
      await tryDelete(page, say(lang, 'delete.error.unknown'));
      await shot(page, `${lang}-6-unknown`);
      await setOffline(page, false);
      await answer(429, 'rate_limited');
      await tryDelete(page, say(lang, 'delete.error.unknown'));
      await page.unroute('**/api/auth/account/delete');
      await answer(403, 'not_own_page');
      await tryDelete(page, say(lang, 'delete.error.unknown'));
      await page.unroute('**/api/auth/account/delete');
      await answer(401, 'signed_out');
      await tryDelete(page, say(lang, 'delete.error.signed_out.after'));
      await shot(page, `${lang}-6-signed-out-after`);
      await page.unroute('**/api/auth/account/delete');
      expect(await exists(account.accountId)).toBe(true);

      // Signed out for real (the session ended elsewhere): the server answers 401, nothing goes.
      await openMe(page);
      await openPanel(page);
      await e2eDb()`delete from app.session where account_id = ${account.accountId}`;
      await tryDelete(page, say(lang, 'delete.error.signed_out'));
      await shot(page, `${lang}-6-signed-out`);
      expect(await exists(account.accountId)).toBe(true);
      await fits(page);
    });

    test('a blocked device with an account that is not blocked is not told the ways stay refused', async ({ page, context, baseURL }) => {
      await member(context, baseURL!, lang);
      await blockedDevice(context, baseURL!);
      await openMe(page);
      // The device's block is still shown where it applies (sending from this phone).
      await expect(page.locator('main')).toContainText((lang === 'bn' ? contribBn : contribEn)['me.blocked'] as string);
      await openPanel(page);
      await expect(page.getByTestId('delete-panel')).toContainText(say(lang, 'delete.final'));
      await expect(page.getByTestId('delete-panel')).not.toContainText(say(lang, 'delete.final.blocked'));
    });

    test('a crafted #account-deleted tells a visitor nothing about an account', async ({ page, context, baseURL }) => {
      await visitor(context, baseURL!, lang);
      await page.goto('/me#account-deleted');
      await expect(page.getByTestId('account-signed-out')).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(500); // the stub reads the fragment after hydration
      await expect(page.getByTestId('delete-done')).toHaveCount(0);
      await expect(page.locator('main')).not.toContainText(say(lang, 'delete.done'));
      await expect(page.locator('main')).not.toContainText(say(lang, 'delete.done.maybe'));
    });
  });
}
