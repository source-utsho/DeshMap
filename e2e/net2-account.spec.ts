import type { BrowserContext, Page } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { maskEmail, maskMobile, normaliseDetail, sealDetail, type Way } from '../src/lib/auth/contact';
import { cleanSignup, e2eAccount, e2eContactKeys, randomDetail, readOutbox, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { closeE2eDb, e2eDb } from '../src/lib/contrib/testing/e2e';
import { contrib as contribBn } from '../src/lib/i18n/messages/bn/contrib';
import { contrib as contribEn } from '../src/lib/i18n/messages/en/contrib';
import { expect, test } from './fixtures';

// Network step 2 (sign-up), card C11 part b: a member's ways of signing in on /me (SPEC B17, B18,
// B29). Run with E2E_NET2=1: email codes go to the file outbox, text codes to the screen. The
// server writes to the live `app` schema: every account here is this spec's own (names "e2e…",
// emails at example.com, numbers made at random) and removed by it; the network addresses are this
// file's own (203.0.113.80–99). A way closed for the day is shown by answering in the browser
// (page.route), never by touching the day's count.
//
// ME_SHOTS=<dir> writes a screenshot of every new state of the page into <dir>.

const SHOTS = process.env.ME_SHOTS;
const made: E2eAccount[] = [];
const details: { way: Way; detail: string }[] = [];

test.afterEach(async () => {
  await cleanSignup({ accounts: made.map((a) => a.accountId), details: [...details] });
  made.length = 0;
  details.length = 0;
});
test.afterAll(async () => {
  await closeE2eDb();
});

const WORDS = { bn: contribBn, en: contribEn } as const;
/** A plain (not plural) sentence of the contrib words. */
const say = (lang: 'bn' | 'en', key: keyof typeof contribEn): string => {
  const m = WORDS[lang][key];
  if (typeof m !== 'string') throw new Error(`${key} is a plural`);
  return m;
};
const bnDigits = (s: string) => s.replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);

async function member(context: BrowserContext, baseURL: string, lang: 'bn' | 'en', options: Parameters<typeof e2eAccount>[0] = {}): Promise<E2eAccount> {
  const account = await e2eAccount(options);
  made.push(account);
  details.push({ way: account.way, detail: account.detail });
  const ip = `203.0.113.${80 + Math.floor(Math.random() * 20)}`;
  await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
  await context.addCookies([
    { name: 'lang', value: lang, url: baseURL },
    { ...account.cookie, url: baseURL },
  ]);
  return account;
}

function detailOf(way: 'email' | 'mobile'): string {
  const detail = normaliseDetail(way, randomDetail(way))!;
  details.push({ way, detail });
  return detail;
}

/** A way written straight to the account (for a full account), sealed like the server seals it. */
async function plantWay(accountId: string, way: 'email' | 'mobile'): Promise<void> {
  const sealed = sealDetail(way, detailOf(way), e2eContactKeys());
  await e2eDb()`insert into app.account_way (account_id, way, mark, locked, masked) values (${accountId}, ${way}, ${sealed.mark}, ${sealed.locked}, ${sealed.masked})`;
}

/** An account as made before step 2: passkeys and no email or number (B29). */
async function passkeysOnly(accountId: string, n: number): Promise<void> {
  await e2eDb()`delete from app.account_way where account_id = ${accountId}`;
  for (let i = 0; i < n; i += 1) {
    const id = `e2e-me-${randomBytes(12).toString('base64url')}`;
    await e2eDb()`insert into app.passkey (credential_id, account_id, public_key, device_type) values (${id}, ${accountId}, ${Buffer.from([1, 2, 3])}, 'multiDevice')`;
  }
}

async function openMe(page: Page, hash = '') {
  await page.goto(`/me${hash}`);
  await expect(page.getByTestId('ways-panel')).toBeVisible({ timeout: 30_000 });
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png`, fullPage: false });
}

/** Every visible button of the account section is at least 44 px each way; nothing scrolls sideways. */
async function fits(page: Page) {
  const small = await page.locator('section[aria-labelledby="account-h"]').evaluate((section) =>
    [...section.querySelectorAll('button')]
      .filter((b) => b.getClientRects().length > 0)
      .map((b) => ({ id: b.dataset.testid ?? b.getAttribute('aria-label') ?? b.textContent, ...b.getBoundingClientRect().toJSON() }))
      .filter((r) => r.height < 44 || r.width < 44),
  );
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

/** The code field sends itself at the sixth digit, as on the join sheet. */
async function sendCode(page: Page, to: string) {
  await page.getByTestId('join-address-input').fill(to);
  await page.getByTestId('join-send').click();
  await expect(page.getByTestId('join-code')).toBeVisible({ timeout: 30_000 });
}

for (const lang of ['bn', 'en'] as const) {
  const w = (key: keyof typeof contribEn) => say(lang, key);

  test.describe(`ways to sign in on /me (${lang})`, () => {
    test('masked ways, an email added by its code, then removed after one question; the last way stays', async ({ page, context, baseURL, allowProblems }) => {
      allowProblems.value = true; // the browser logs the 400 of the wrong code
      const account = await member(context, baseURL!, lang);
      await openMe(page);

      // B17: the member's own address, shortened; the full one is in nothing the page was sent.
      await expect(page.getByTestId('way')).toHaveCount(1);
      await expect(page.getByTestId('way-masked')).toHaveText(maskEmail(account.detail));
      const sent = await (await context.request.get('/me')).text();
      expect(sent).not.toContain(account.detail);
      expect(sent).not.toContain(account.detail.split('@')[0]);
      // One way and no passkey: nothing to remove, and one line says why.
      await expect(page.getByTestId('way-remove')).toHaveCount(0);
      await expect(page.getByTestId('ways-last')).toHaveText(w('me.passkey.last'));
      await fits(page);
      await shot(page, `${lang}-1-one-way`);

      // B18: the add form is its own chunk, fetched on the tap.
      const scripts = () => page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes('.js')));
      await page.waitForLoadState('networkidle').catch(() => {});
      const before = new Set(await scripts());
      await page.getByTestId('add-email').click();
      await expect(page.getByTestId('way-add')).toBeVisible({ timeout: 30_000 });
      expect((await scripts()).filter((s) => !before.has(s)).length).toBeGreaterThan(0);
      await expect(page.getByTestId('join-address-input')).toBeVisible();
      await fits(page);
      await shot(page, `${lang}-2-add-email`);

      const to = detailOf('email');
      const since = Date.now() - 1000;
      await sendCode(page, to);
      const mail = await readOutbox(to, { since });
      await expect(page.getByTestId('join-check')).toHaveText(w('me.way.add.button'));
      await page.getByTestId('join-code-input').fill(mail.code === '000000' ? '111111' : '000000');
      await expect(page.getByTestId('join-error')).toBeVisible();
      await expect(page.getByTestId('join-code-input')).toHaveValue('');
      await fits(page);
      await shot(page, `${lang}-3-code-wrong`);
      await page.getByTestId('join-code-input').fill(lang === 'bn' ? bnDigits(mail.code!) : mail.code!);
      await expect(page.getByText(w('me.way.added.email'))).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('way')).toHaveCount(2);
      await expect(page.getByTestId('way-masked').nth(1)).toHaveText(maskEmail(to));
      await expect(page.getByTestId('ways-last')).toHaveCount(0);
      await shot(page, `${lang}-4-added`);

      // Removing asks once, in the row, and says what happens.
      await page.getByTestId('way-remove').nth(1).click();
      await expect(page.getByTestId('way-confirm')).toContainText(w('me.way.remove.email'));
      await fits(page);
      await shot(page, `${lang}-5-remove-confirm`);
      await page.getByTestId('way-remove-confirm').click();
      await expect(page.getByText(w('me.way.removed'))).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('way')).toHaveCount(1);
      await expect(page.getByTestId('way-masked')).toHaveText(maskEmail(account.detail));
      await expect(page.getByTestId('ways-last')).toBeVisible();
      const rows = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.account_way where account_id = ${account.accountId}`;
      expect(rows[0].n).toBe(1);
    });

    test('an address of another account: a wrong code talks of the code only, the right one says sign in with it', async ({ page, context, baseURL, allowProblems }) => {
      allowProblems.value = true;
      const other = await e2eAccount();
      made.push(other);
      details.push({ way: other.way, detail: other.detail });
      await member(context, baseURL!, lang);
      await openMe(page);
      await page.getByTestId('add-email').click();
      await expect(page.getByTestId('way-add')).toBeVisible({ timeout: 30_000 });
      const since = Date.now() - 1000;
      await sendCode(page, other.detail);
      const mail = await readOutbox(other.detail, { since });
      await page.getByTestId('join-code-input').fill(mail.code === '000000' ? '111111' : '000000');
      await expect(page.getByTestId('join-error')).toBeVisible();
      await expect(page.getByTestId('join-error')).not.toContainText(w('me.way.taken'));
      await page.getByTestId('join-code-input').fill(mail.code!);
      await expect(page.getByTestId('join-error')).toHaveText(w('me.way.taken'), { timeout: 30_000 });
      await expect(page.getByTestId('join-address-input')).toBeVisible();
      await expect(page.getByTestId('way')).toHaveCount(1);
      await shot(page, `${lang}-6-taken`);
    });

    test('B29: an account with only a passkey adds a number by the code on the screen', async ({ page, context, baseURL }) => {
      const account = await member(context, baseURL!, lang);
      await passkeysOnly(account.accountId, 1);
      await openMe(page);
      await expect(page.getByTestId('way')).toHaveCount(0);
      await expect(page.getByTestId('passkey')).toHaveCount(1);
      await expect(page.getByTestId('passkey-remove')).toHaveCount(0);
      await expect(page.getByTestId('ways-last')).toBeVisible();
      await expect(page.getByTestId('add-passkey')).toBeVisible();
      await shot(page, `${lang}-7-passkey-only`);

      await page.getByTestId('add-mobile').click();
      await expect(page.getByTestId('way-add')).toBeVisible({ timeout: 30_000 });
      const to = detailOf('mobile');
      const local = `0${to.slice(4)}`;
      await sendCode(page, local);
      await fits(page);
      await shot(page, `${lang}-8-add-mobile-code`);
      const shown = /(\d{6})/.exec((await page.getByTestId('join-preview').textContent())!.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))))![1];
      await page.getByTestId('join-code-input').fill(shown);
      await expect(page.getByText(w('me.way.added.mobile'))).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('way')).toHaveCount(1);
      await expect(page.getByTestId('way-masked')).toHaveText(lang === 'bn' ? bnDigits(maskMobile(to)) : maskMobile(to));
      const sent = await (await context.request.get('/me')).text();
      expect(sent).not.toContain(local);
      expect(sent).not.toContain(to.slice(1));
      // Two ways in now: either can go.
      await expect(page.getByTestId('way-remove')).toHaveCount(1);
      await expect(page.getByTestId('passkey-remove')).toHaveCount(1);
      await shot(page, `${lang}-9-number-added`);
    });

    test('a way closed for the day says so and offers the other one', async ({ page, context, baseURL, allowProblems }) => {
      allowProblems.value = true; // the browser logs the 503 of the answer made here
      await member(context, baseURL!, lang);
      await page.route('**/api/auth/code/send', (route) =>
        route.fulfill({ status: 503, contentType: 'application/problem+json', body: JSON.stringify({ type: 'stopped', open: ['mobile'] }) }),
      );
      await openMe(page);
      await page.getByTestId('add-email').click();
      await expect(page.getByTestId('way-add')).toBeVisible({ timeout: 30_000 });
      await page.getByTestId('join-address-input').fill(randomDetail('email'));
      await page.getByTestId('join-send').click();
      await expect(page.getByTestId('join-error')).toBeVisible();
      await expect(page.getByTestId('join-other-way')).toBeVisible();
      await fits(page);
      await shot(page, `${lang}-10-stopped`);
      await page.getByTestId('join-other-way').click();
      await expect(page.getByTestId('way-add')).toHaveAttribute('data-way', 'mobile');
      await page.getByTestId('way-add-cancel').click();
      await expect(page.getByTestId('way-add')).toHaveCount(0);
      await expect(page.getByTestId('add-email')).toBeVisible();
    });

    test('a return from Facebook says how it went, once', async ({ page, context, baseURL }) => {
      await member(context, baseURL!, lang);
      await openMe(page, '#join=taken');
      await expect(page.getByTestId('ways-problem')).toHaveText(w('me.way.taken'));
      expect(new URL(page.url()).hash).toBe('');
      await shot(page, `${lang}-11-facebook-taken`);
      await openMe(page, '?again=1#join=no'); // a new load, as a return from Facebook is
      await expect(page.getByTestId('ways-problem')).toHaveText(w('me.way.fb.no'));
      await openMe(page, '?again=2#join=done');
      await expect(page.getByText(w('me.way.added.facebook'))).toBeVisible();
      await shot(page, `${lang}-12-facebook-done`);
      await page.reload();
      await expect(page.getByTestId('ways-panel')).toBeVisible();
      await expect(page.getByTestId('ways-problem')).toHaveCount(0);
    });

    test('a full account adds no more, and says how many it may have', async ({ page, context, baseURL }) => {
      const account = await member(context, baseURL!, lang);
      for (let i = 0; i < 4; i += 1) await plantWay(account.accountId, i % 2 ? 'mobile' : 'email');
      await openMe(page);
      await expect(page.getByTestId('way')).toHaveCount(5);
      await expect(page.getByTestId('add-email')).toHaveCount(0);
      await expect(page.getByTestId('ways-full')).toContainText(lang === 'bn' ? '৫' : '5');
      await expect(page.getByTestId('way-remove')).toHaveCount(5);
      await fits(page);
      await shot(page, `${lang}-13-full`);
    });

    test('a blocked account sees its ways and changes none', async ({ page, context, baseURL }) => {
      const account = await member(context, baseURL!, lang);
      await plantWay(account.accountId, 'mobile');
      await e2eDb()`update app.account set blocked_at = now(), block_reason = 'e2e block' where account_id = ${account.accountId}`;
      await openMe(page);
      await expect(page.getByTestId('way')).toHaveCount(2);
      await expect(page.getByTestId('ways-blocked')).toHaveText(w('me.way.blocked'));
      await expect(page.getByTestId('way-remove')).toHaveCount(0);
      await expect(page.getByTestId('add-email')).toHaveCount(0);
      await expect(page.getByTestId('add-mobile')).toHaveCount(0);
      await shot(page, `${lang}-14-blocked`);
    });

    test('a name that claims to be DeshMap is refused on rename with its own line', async ({ page, context, baseURL, allowProblems }) => {
      allowProblems.value = true; // the browser logs the 422
      await member(context, baseURL!, lang);
      await openMe(page);
      await page.getByRole('button', { name: w('me.rename') }).click();
      const field = page.locator('section[aria-labelledby="account-h"] form input');
      await field.fill('DeshMap');
      await field.press('Enter');
      await expect(page.getByTestId('account-problem')).toHaveText(w('me.error.name_reserved'));
      await shot(page, `${lang}-15-name-reserved`);
    });
  });
}

// Card C15 part c, from the review of C11 part b: focus, telling two ways apart, the fragment when
// signed out, WaysPanel as its own chunk, and what /me sends. These tests use their own network
// addresses (198.51.100.100–119).
test.describe('/me ways: the review of C11 part b (C15 items 30–36)', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024, 'no layout involved: once is enough');
  const ownIp = async (context: BrowserContext) => {
    const ip = `198.51.100.${100 + Math.floor(Math.random() * 20)}`;
    await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
  };
  const focused = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.testid ?? document.activeElement?.tagName ?? null);

  test('focus: after cancelling an add, back on its button; after cancelling a remove, back on its button; after a remove, the list heading', async ({ page, context, baseURL }) => {
    const account = await member(context, baseURL!, 'en');
    await ownIp(context);
    await plantWay(account.accountId, 'email');
    await openMe(page);
    await page.getByTestId('add-email').click();
    await page.getByTestId('way-add-cancel').click({ timeout: 30_000 });
    await expect.poll(() => focused(page)).toBe('add-email');

    await page.getByTestId('way-remove').nth(1).click();
    await page.getByTestId('way-confirm').getByRole('button', { name: say('en', 'me.cancel') }).click();
    await expect.poll(() => page.evaluate(() => document.activeElement === document.querySelectorAll('[data-testid="way-remove"]')[1])).toBe(true);

    await page.getByTestId('way-remove').nth(1).click();
    await page.getByTestId('way-remove-confirm').click();
    await expect(page.getByTestId('way')).toHaveCount(1, { timeout: 30_000 });
    await expect.poll(() => focused(page)).toBe('ways-heading');
  });

  test('focus after an add: the list heading, the new row in the list', async ({ page, context, baseURL }) => {
    await member(context, baseURL!, 'en');
    await ownIp(context);
    await openMe(page);
    await page.getByTestId('add-email').click();
    const to = detailOf('email');
    const since = Date.now() - 1000;
    await sendCode(page, to);
    const mail = await readOutbox(to, { since });
    await page.getByTestId('join-code-input').fill(mail.code!);
    await expect(page.getByTestId('way')).toHaveCount(2, { timeout: 30_000 });
    await expect.poll(() => focused(page)).toBe('ways-heading');
  });

  for (const lang of ['bn', 'en'] as const) {
    test(`two ways with the same shortened form are told apart by value and date (${lang})`, async ({ page, context, baseURL }) => {
      const account = await member(context, baseURL!, lang);
      await ownIp(context);
      await plantWay(account.accountId, 'email');
      await e2eDb()`update app.account_way set created_at = now() - interval '40 days' where account_id = ${account.accountId} and way_id = (select min(way_id) from app.account_way where account_id = ${account.accountId})`;
      await openMe(page);
      const labels = await page.getByTestId('way-remove').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
      expect(labels).toHaveLength(2);
      expect(labels[0]).not.toBe(labels[1]);
      const masked = await page.getByTestId('way-masked').allInnerTexts();
      labels.forEach((l, i) => expect(l).toContain(masked[i]));
      const dates = await page.locator('[data-testid="way"] [data-testid="way-added"]').allInnerTexts();
      labels.forEach((l, i) => expect(l).toContain(dates[i]));
      await page.getByTestId('way-remove').nth(1).click();
      await expect(page.locator('[data-testid="way"][data-confirming="true"]')).toHaveCount(1);
      await expect(page.getByTestId('way').nth(1)).toHaveAttribute('data-confirming', 'true');
      await expect(page.getByTestId('way-confirm')).toContainText(masked[1]);
      await expect(page.getByTestId('way-confirm')).toContainText(dates[1]);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-like-${lang}-c15-confirm-marked.png` });
    });
  }

  test('signed out on /me#join=…: the fragment is removed', async ({ page, context, baseURL }) => {
    await ownIp(context);
    await context.addCookies([{ name: 'lang', value: 'en', url: baseURL! }]);
    for (const hash of ['#join=no', '#join=taken', '#join=done']) {
      await page.goto(`/me?x=${hash.slice(6)}${hash}`);
      await expect(page.getByTestId('account-signed-out')).toBeVisible({ timeout: 30_000 });
      await expect.poll(() => new URL(page.url()).hash).toBe('');
    }
  });

  test('WaysPanel is its own chunk: not in a signed-out /me; a member gets its rows in the server HTML (no empty flash)', async ({ page, context, baseURL }) => {
    await ownIp(context);
    const bodies: Promise<string>[] = [];
    page.on('response', (r) => void (r.url().includes('.js') && bodies.push(r.text().catch(() => ''))));
    await page.goto('/me');
    await expect(page.getByTestId('account-signed-out')).toBeVisible({ timeout: 30_000 });
    await page.waitForLoadState('networkidle').catch(() => {});
    expect((await Promise.all(bodies)).some((b) => b.includes('ways-panel'))).toBe(false);

    const account = await member(context, baseURL!, 'en');
    const html = await (await context.request.get('/me')).text();
    expect(html).toContain('data-testid="ways-panel"');
    expect(html).toContain(maskEmail(account.detail));
    bodies.length = 0;
    await page.goto('/me');
    await expect(page.getByTestId('ways-panel')).toBeVisible({ timeout: 30_000 });
    await page.waitForLoadState('networkidle').catch(() => {});
    expect((await Promise.all(bodies)).some((b) => b.includes('ways-panel'))).toBe(true);
  });

  for (const way of ['email', 'mobile'] as const) {
    test(`/me for a member (${way}): the RSC payload holds no full address or number; not cached`, async ({ context, baseURL }) => {
      const account = await member(context, baseURL!, 'en', { way });
      await ownIp(context);
      const page = await context.request.get('/me');
      const cache = page.headers()['cache-control'] ?? '';
      expect(cache).toContain('no-store');
      expect(cache).not.toContain('s-maxage');
      const rsc = await context.request.get('/me', { headers: { RSC: '1' } });
      expect(rsc.headers()['content-type'] ?? '').toContain('text/x-component');
      const flight = await rsc.text();
      expect(flight).toContain(way === 'email' ? maskEmail(account.detail) : maskMobile(account.detail));
      const local = way === 'email' ? account.detail.split('@')[0] : account.detail.slice(-8);
      for (const body of [flight, await page.text()]) {
        expect(body).not.toContain(account.detail);
        expect(body).not.toContain(local);
      }
      expect(rsc.headers()['cache-control'] ?? '').not.toContain('s-maxage');
    });
  }
});
