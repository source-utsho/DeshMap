import { randomBytes } from 'node:crypto';
import type { BrowserContext, Page } from '@playwright/test';
import { cleanSignup, e2eAccount, readOutbox, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { closeE2eDb, e2eDb } from '../src/lib/contrib/testing/e2e';
import { contrib as contribBn } from '../src/lib/i18n/messages/bn/contrib';
import { contrib as contribEn } from '../src/lib/i18n/messages/en/contrib';
import { expect, test } from './fixtures';

// Network step 2 (sign-up), card C17: the fixes from the walk that change what a screen does (the
// words alone are held by the i18n tests and the specs that name them). Run with E2E_NET2=1. The
// server writes to the live `app` schema: every account here is this spec's own ("e2e…", made-up
// addresses) and removed by it; the network addresses are this file's own (198.51.100.20–59).

const made: E2eAccount[] = [];

test.afterEach(async () => {
  await cleanSignup({ accounts: made.map((a) => a.accountId), details: made.map((a) => ({ way: a.way, detail: a.detail })) });
  made.length = 0;
});
test.afterAll(async () => {
  await closeE2eDb();
});

const WORDS = { bn: contribBn, en: contribEn } as const;
const say = (lang: 'bn' | 'en', key: keyof typeof contribEn): string => {
  const m = WORDS[lang][key];
  if (typeof m !== 'string') throw new Error(`${key} is a plural`);
  return m;
};

function ip(): string {
  return `198.51.100.${20 + Math.floor(Math.random() * 40)}`;
}

async function member(context: BrowserContext, baseURL: string, lang: 'bn' | 'en', options: Parameters<typeof e2eAccount>[0] = {}): Promise<E2eAccount> {
  const account = await e2eAccount(options);
  made.push(account);
  const address = ip();
  await context.setExtraHTTPHeaders({ 'x-real-ip': address, 'x-forwarded-for': address });
  await context.addCookies([
    { name: 'lang', value: lang, url: baseURL },
    { ...account.cookie, url: baseURL },
  ]);
  return account;
}

/** A visitor of this spec's own: the language, and an address of its own range. */
async function visitor(context: BrowserContext, baseURL: string, lang: 'bn' | 'en') {
  const address = ip();
  await context.setExtraHTTPHeaders({ 'x-real-ip': address, 'x-forwarded-for': address });
  await context.addCookies([{ name: 'lang', value: lang, url: baseURL }]);
}

async function openMe(page: Page, hash = '') {
  await page.goto(`/me${hash}`);
  await expect(page.getByTestId('ways-panel')).toBeVisible({ timeout: 30_000 });
}

for (const lang of ['bn', 'en'] as const) {
  const w = (key: keyof typeof contribEn) => say(lang, key);

  test.describe(`C17 walk fixes (${lang})`, () => {
    test('item 1: a sign-up toast goes away by itself and does not come back', async ({ page, context, baseURL }) => {
      await member(context, baseURL!, lang);
      await openMe(page, '#join=done');
      const toast = page.getByText(w('me.way.added.facebook'));
      await expect(toast).toBeVisible();
      // About six seconds, then gone; a refresh of the page under it does not bring it back.
      await expect(toast).toBeHidden({ timeout: 9_000 });
      await page.waitForTimeout(2_000);
      await expect(toast).toBeHidden();
    });

    test('item 2: signed in from /following, the Join line goes as the sheet closes, before the page’s refresh', async ({ page, context, baseURL }) => {
      await visitor(context, baseURL!, lang);
      const account = await e2eAccount({ way: 'email' });
      made.push(account);
      await page.goto('/following');
      const banner = page.getByTestId('following-join');
      await expect(banner).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('join-button').click();
      await expect(page.getByTestId('join-way-email')).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('join-way-email').click();
      await page.getByTestId('join-address-input').fill(account.detail);
      const since = Date.now();
      await page.getByTestId('join-send').click();
      await expect(page.getByTestId('join-code')).toBeVisible({ timeout: 30_000 });
      const mail = await readOutbox(account.detail, { since });
      // The page's refresh is held back: the line must not wait for it.
      await page.route('**/following**', async (route) => {
        if (route.request().headers()['rsc']) await new Promise((r) => setTimeout(r, 6_000));
        await route.continue().catch(() => {});
      });
      await page.getByTestId('join-code-input').fill(mail.code!);
      await expect(page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 30_000 });
      await expect(banner).toHaveCount(0, { timeout: 1_500 });
    });

    test('item 6 and 10: /me speaks the sheet’s words; "Add a passkey" with none, "another" only with one', async ({ page, context, baseURL }) => {
      const account = await member(context, baseURL!, lang);
      await openMe(page);
      await expect(page.getByTestId('account-signed-in')).toContainText(w('me.signedInNote.ways'));
      await expect(page.getByTestId('signout')).toHaveText(w('me.signOut.ways'));
      await expect(page.getByTestId('add-passkey')).toHaveText(w('me.passkey.add.first'));
      const id = `e2e-c17-${randomBytes(12).toString('base64url')}`;
      await e2eDb()`insert into app.passkey (credential_id, account_id, public_key, device_type) values (${id}, ${account.accountId}, ${Buffer.from([1, 2, 3])}, 'multiDevice')`;
      await openMe(page, '?again=1');
      await expect(page.getByTestId('add-passkey')).toHaveText(w('me.passkey.add'));
    });
  });
}
