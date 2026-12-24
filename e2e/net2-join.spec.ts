import type { BrowserContext, Page } from '@playwright/test';
import { cleanSignup, e2eAccount, randomDetail, readOutbox, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { closeE2eDb, e2eDb } from '../src/lib/contrib/testing/e2e';
import { expect, mapReady, test } from './fixtures';

// Network step 2 (sign-up), card C6: the join sheet (docs/specs/network-2-sign-up/SPEC.md B1–B4,
// B6, B13, B14, B25, B27, B33). Run with E2E_NET2=1: the server sends email codes to the file
// outbox and text codes to the screen (the preview line). The addresses are made up
// (@example.com, random numbers) and removed after; the network addresses are this file's own
// (203.0.113.180–199). The day's stop of a way is shown by answering the address in the browser
// (page.route), never by touching the live day's row.
//
// JOIN_SHOTS=<dir> also writes a screenshot of every step and every answer's line into <dir>.

const SHOTS = process.env.JOIN_SHOTS;
const made: E2eAccount[] = [];
const details: { way: 'email' | 'mobile'; detail: string }[] = [];

test.afterAll(async () => {
  await cleanSignup({ accounts: made.map((a) => a.accountId), details });
  await closeE2eDb();
});

const ownNet = () => `203.0.113.${180 + Math.floor(Math.random() * 20)}`;

async function visitor(context: BrowserContext, baseURL: string, lang: 'bn' | 'en') {
  await context.addCookies([{ name: 'lang', value: lang, url: baseURL }]);
  const ip = ownNet();
  await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
}

async function openFeed(page: Page, wide: boolean) {
  await expect(page.getByTestId('panes')).toBeAttached({ timeout: 30_000 });
  await page.getByTestId(wide ? 'sheet-feed-link' : 'rail-stories').click();
  await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
}

async function openSheet(page: Page) {
  await page.getByTestId('join-button').click();
  await expect(page.getByTestId('join-sheet')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('join-ways').locator('[data-testid^="join-way-"]').first()).toBeVisible({ timeout: 30_000 });
}

const bnDigits = (s: string) => s.replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
const localNumber = (detail: string) => `0${detail.slice(4)}`;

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

async function finishName(page: Page, lang: 'bn' | 'en') {
  await expect(page.getByTestId('join-name')).toBeVisible();
  await expect(page.getByTestId('join-name')).toContainText(lang === 'bn' ? 'আপনার পোস্টের পাশে এই নাম থাকবে' : 'This name will stand beside what you post');
  // A name that claims to be DeshMap is refused with a plain line (B13).
  await page.getByTestId('join-name-input').fill('DeshMap');
  await page.getByTestId('join-finish').click();
  await expect(page.getByTestId('join-error')).toContainText(lang === 'bn' ? 'DeshMap নিজের জন্য' : 'DeshMap keeps this name');
  await shot(page, `${lang}-21-name-reserved`);
  await page.getByTestId('join-name-input').fill(`e2e ${lang === 'bn' ? 'রহিমা' : 'Rahima'}`);
  await page.getByTestId('join-finish').click();
  // A new account goes on to the area step and the passkey offer (card C7; net2-area-passkey.spec.ts):
  // both are passed by here.
  await page.getByTestId('join-area-skip').click();
  // Chromium can make a passkey, so the offer is always shown here.
  await page.getByTestId('join-passkey-skip').click();
  await expect(page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 30_000 });
}

for (const lang of ['bn', 'en'] as const) {
  test.describe(`joining (${lang})`, () => {
    test('by email from the feed: the sheet loads on tap, the code comes by mail, and the feed comes back signed in', async ({ page, context, baseURL, viewport, allowProblems, problems }) => {
      allowProblems.value = true; // the browser logs the 422 of the reserved name
      await visitor(context, baseURL!, lang);
      const wide = (viewport?.width ?? 0) >= 1024;
      await page.goto('/');
      await mapReady(page);
      await openFeed(page, wide);
      await expect(page.getByTestId('feed-join')).toBeVisible();
      await page.waitForLoadState('networkidle').catch(() => {});

      // B27: the sheet's code is fetched only once the button is pressed.
      const scripts = () => page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes('.js')));
      const before = new Set(await scripts());
      await expect(page.getByTestId('join-sheet')).toHaveCount(0);
      const ways = page.waitForResponse((r) => r.url().endsWith('/api/auth/ways'));
      await openSheet(page);
      await ways;
      expect((await scripts()).filter((s) => !before.has(s)).length).toBeGreaterThan(0);

      await expect(page.getByTestId('join-title')).toHaveText(lang === 'bn' ? 'DeshMap-এ যোগ দিন' : 'Join DeshMap');
      await expect(page.getByTestId('join-promise')).toContainText(lang === 'bn' ? 'কাউকে দেখানো হয় না' : 'shown to nobody');
      // B1: the order is mobile, email.
      await expect(page.getByTestId('join-ways').locator('[data-testid^="join-way-"]')).toHaveText([lang === 'bn' ? 'মোবাইল নম্বর দিয়ে' : 'With a mobile number', lang === 'bn' ? 'ইমেইল দিয়ে' : 'With email']);
      await fits(page);
      await shot(page, `${lang}-1-ways`);

      const email = randomDetail('email');
      details.push({ way: 'email', detail: email });
      await page.getByTestId('join-way-email').click();
      const field = page.getByTestId('join-address-input');
      await expect(field).toBeFocused();
      await expect(field).toHaveAttribute('inputmode', 'email');
      await expect(field).toHaveAttribute('autocomplete', 'email');
      await shot(page, `${lang}-18-email`);
      await field.fill('not-an-address');
      await page.getByTestId('join-send').click();
      await expect(page.getByTestId('join-error')).toContainText(lang === 'bn' ? 'ইমেইল ঠিকানাটি ঠিক মনে হচ্ছে না' : 'does not look right');
      await shot(page, `${lang}-19-email-invalid`);
      await field.fill(email);
      const since = Date.now();
      await page.getByTestId('join-send').click();

      await expect(page.getByTestId('join-code')).toBeVisible();
      await expect(page.getByTestId('join-code-sent')).toContainText(email);
      await expect(page.getByTestId('join-preview')).toHaveCount(0); // a mail was sent: no preview line
      const code = page.getByTestId('join-code-input');
      await expect(code).toHaveAttribute('inputmode', 'numeric');
      await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
      await expect(page.getByTestId('join-resend')).toBeDisabled();
      await fits(page);
      await shot(page, `${lang}-20-code-email`);
      const mail = await readOutbox(email, { since });
      expect(mail.code).toMatch(/^\d{6}$/);
      await code.fill(mail.code!); // six digits sign in at once

      await finishName(page, lang);
      // Back on the feed, signed in: the Join line is gone.
      await expect(page.getByTestId('feed-join')).toHaveCount(0, { timeout: 30_000 });
      expect(await page.evaluate(() => document.cookie.includes('dm_session'))).toBe(false); // httpOnly
      expect(problems.filter((p) => !p.includes('Failed to load resource'))).toEqual([]);
    });

    test('by number from Following: the preview line shows the code, Bangla digits are taken', async ({ page, context, baseURL, allowProblems, problems }) => {
      allowProblems.value = true;
      await visitor(context, baseURL!, lang);
      if (lang === 'en') {
        // WebOTP: Chrome on Android hands the text's code over; here a stand-in reads the preview line.
        await context.addInitScript(() => {
          (window as unknown as { OTPCredential: unknown }).OTPCredential = function OTPCredential() {};
          (window as unknown as { __otpAsked: number }).__otpAsked = 0;
          navigator.credentials.get = ((options?: { otp?: unknown; signal?: AbortSignal }) => {
            if (!options?.otp) return Promise.reject(new Error('not otp'));
            (window as unknown as { __otpAsked: number }).__otpAsked++;
            return new Promise((resolve) => {
              const look = () => {
                const text = document.querySelector('[data-testid="join-preview"]')?.textContent ?? '';
                const found = /(\d{6})/.exec(text);
                // The test says when: the text "arrives" once the preview line was read.
                if (found && (window as unknown as { __otpGo?: boolean }).__otpGo) resolve({ type: 'otp', id: 'otp', code: found[1] } as unknown as Credential);
                else setTimeout(look, 200);
              };
              look();
            });
          }) as typeof navigator.credentials.get;
        });
      }
      await page.goto('/following');
      await expect(page.getByTestId('following-join')).toBeVisible();
      await openSheet(page);
      const number = randomDetail('mobile');
      details.push({ way: 'mobile', detail: number });
      await page.getByTestId('join-way-mobile').click();
      const field = page.getByTestId('join-address-input');
      await expect(field).toHaveAttribute('inputmode', 'tel');
      await expect(field).toHaveAttribute('type', 'tel');
      await field.fill('0171234');
      await page.getByTestId('join-send').click();
      await expect(page.getByTestId('join-error')).toContainText(lang === 'bn' ? '০১ দিয়ে শুরু করে ১১ সংখ্যা' : '11 digits starting with 01');
      await shot(page, `${lang}-3-mobile-invalid`);
      await field.fill(lang === 'bn' ? bnDigits(localNumber(number)) : localNumber(number));
      await page.getByTestId('join-send').click();
      await expect(page.getByTestId('join-preview')).toContainText(lang === 'bn' ? 'প্রিভিউ: কোনো বার্তা পাঠানো হয়নি' : 'Preview: no message was sent');
      await expect(page.getByTestId('join-code-sent')).toContainText(lang === 'bn' ? bnDigits(localNumber(number)) : localNumber(number));
      const shown = /(\d{6})/.exec((await page.getByTestId('join-preview').textContent()) ?? '')![1];
      if (lang === 'bn') {
        // A wrong code first: the line says how many tries are left.
        await page.getByTestId('join-code-input').fill(shown === '000000' ? '111111' : '000000');
        await expect(page.getByTestId('join-error')).toContainText('আরও ৪ বার');
        await expect(page.getByTestId('join-code-input')).toHaveValue('');
        await page.getByTestId('join-code-input').fill(bnDigits(shown));
      } else {
        expect(await page.evaluate(() => (window as unknown as { __otpAsked: number }).__otpAsked)).toBeGreaterThan(0);
        await page.evaluate(() => ((window as unknown as { __otpGo: boolean }).__otpGo = true));
      }
      await finishName(page, lang);
      await expect(page.getByTestId('following-join')).toHaveCount(0, { timeout: 30_000 });
      expect(problems.filter((p) => !p.includes('Failed to load resource'))).toEqual([]);
    });

    test('a returning member signs in from the account page with no name asked', async ({ page, context, baseURL }) => {
      await visitor(context, baseURL!, lang);
      const account = await e2eAccount({ way: 'email' });
      made.push(account);
      await page.goto('/me');
      await expect(page.getByTestId('account-signed-out')).toBeVisible();
      await openSheet(page);
      await page.getByTestId('join-way-email').click();
      await page.getByTestId('join-address-input').fill(account.detail);
      const since = Date.now();
      await page.getByTestId('join-send').click();
      // The same words as for a new address: nothing tells that this one has an account (B10).
      await expect(page.getByTestId('join-code-sent')).toBeVisible();
      const mail = await readOutbox(account.detail, { since });
      await page.getByTestId('join-code-input').fill(mail.code!);
      await expect(page.getByTestId('join-sheet')).toHaveCount(0, { timeout: 30_000 });
      await expect(page.getByTestId('account-signed-out')).toHaveCount(0, { timeout: 30_000 });
      await expect(page.locator('main')).toContainText(account.displayName);
    });

    test('Escape and the back button close the sheet and give the focus back to the button', async ({ page, context, baseURL }) => {
      await visitor(context, baseURL!, lang);
      await page.goto('/me');
      const button = page.getByTestId('join-button');
      await button.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('join-sheet')).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId('join-title')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('join-sheet')).toHaveCount(0);
      await expect(button).toBeFocused();
      expect(new URL(page.url()).pathname).toBe('/me');

      await button.click();
      await expect(page.getByTestId('join-sheet')).toBeVisible();
      await page.goBack();
      await expect(page.getByTestId('join-sheet')).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe('/me');
      await expect(page.getByTestId('account-signed-out')).toBeVisible();
    });

    test('a way not set up is not shown; a way stopped today says so and names the other', async ({ page, context, baseURL, allowProblems, problems }) => {
      allowProblems.value = true; // the 503 the stand-in answers
      await visitor(context, baseURL!, lang);
      let answer = { ways: ['email'], stopped: [] as string[], signedIn: false };
      await page.route('**/api/auth/ways', (route) => route.fulfill({ json: answer }));
      await page.goto('/me');
      await openSheet(page);
      await expect(page.getByTestId('join-way-mobile')).toHaveCount(0);
      await expect(page.getByTestId('join-way-email')).toBeVisible();
      await page.getByTestId('join-close').click();

      answer = { ways: ['mobile', 'email'], stopped: ['mobile'], signedIn: false };
      await openSheet(page);
      await expect(page.getByTestId('join-way-mobile')).toBeDisabled();
      await expect(page.getByTestId('join-stopped')).toContainText(lang === 'bn' ? 'মোবাইল নম্বর আজকের মতো বন্ধ' : 'Mobile number is closed for today');
      await shot(page, `${lang}-2-ways-stopped`);

      // The address says email is stopped too, and mobile is open again: offer it.
      await page.route('**/api/auth/code/send', (route) => route.fulfill({ status: 503, json: { type: 'stopped', title: 'stopped', status: 503, open: ['mobile'] } }));
      answer = { ways: ['mobile', 'email'], stopped: [], signedIn: false };
      await page.getByTestId('join-close').click();
      await openSheet(page);
      await page.getByTestId('join-way-email').click();
      await page.getByTestId('join-address-input').fill(randomDetail('email'));
      await page.getByTestId('join-send').click();
      await expect(page.getByTestId('join-error')).toContainText(lang === 'bn' ? 'ইমেইল আজকের মতো বন্ধ' : 'Email is closed for today');
      await expect(page.getByTestId('join-other-way')).toContainText(lang === 'bn' ? 'মোবাইল নম্বর' : 'Mobile number');
      await shot(page, `${lang}-4-email-stopped`);
      await page.getByTestId('join-other-way').click();
      await expect(page.getByTestId('join-address')).toHaveAttribute('data-way', 'mobile');
      expect(problems.filter((p) => !p.includes('Failed to load resource'))).toEqual([]);
    });
  });
}

test.describe('after the review of C3', () => {
  test('a blocked member with an area opens the whole country, with no Join button', async ({ page, context, baseURL }) => {
    const account = await e2eAccount({ areaPlaceId: 'U-166' });
    made.push(account);
    await e2eDb()`update app.account set blocked_at = now(), block_reason = 'e2e' where account_id = ${account.accountId}`;
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    await visitor(context, baseURL!, 'en');
    const html = await (await context.request.get(`${baseURL}/?pane=stories`)).text();
    expect(html).not.toContain('join-button');
    await page.goto('/');
    await mapReady(page);
    await page.waitForLoadState('networkidle').catch(() => {});
    expect(new URL(page.url()).searchParams.get('place')).toBeNull();
  });

  test('an area that is gone from the places opens the whole country and breaks nothing', async ({ page, context, baseURL }) => {
    const account = await e2eAccount({ areaPlaceId: 'U-99999' });
    made.push(account);
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    await visitor(context, baseURL!, 'bn');
    await page.goto('/');
    await mapReady(page);
    await page.waitForLoadState('networkidle').catch(() => {});
    expect(new URL(page.url()).searchParams.get('place')).toBeNull();
  });
});

// Every answer's line, for the screenshots (JOIN_SHOTS) and for the words: each one is answered in
// the browser, so nothing is sent and no limit is spent.
test.describe('every answer has its line', () => {
  for (const lang of ['bn', 'en'] as const) {
    test(`(${lang})`, async ({ page, context, baseURL, allowProblems, problems }) => {
      allowProblems.value = true;
      await visitor(context, baseURL!, lang);
      await page.route('**/api/auth/ways', (route) => route.fulfill({ json: { ways: ['mobile', 'email'], stopped: [], signedIn: false } }));
      let send: { status: number; json: object } = { status: 200, json: { ok: true, shown: '482913' } };
      let check: { status: number; json: object } = { status: 400, json: { type: 'wrong_code', triesLeft: 3 } };
      let finish: { status: number; json: object } = { status: 422, json: { type: 'name_too_short' } };
      await page.route('**/api/auth/code/send', (route) => route.fulfill(send));
      await page.route('**/api/auth/code/check', (route) => route.fulfill(check));
      await page.route('**/api/auth/join/finish', (route) => route.fulfill(finish));
      await page.goto('/me');
      await openSheet(page);
      await page.getByTestId('join-way-mobile').click();
      await shot(page, `${lang}-5-mobile`);
      const field = page.getByTestId('join-address-input');
      const error = page.getByTestId('join-error');

      const sendAs = async (status: number, json: object, name: string, text: { bn: string; en: string }) => {
        send = { status, json };
        await field.fill('01700000000');
        await page.getByTestId('join-send').click();
        await expect(error).toContainText(text[lang]);
        await shot(page, `${lang}-${name}`);
      };
      await sendAs(429, { type: 'limited', retryAfter: 5400 }, '6-send-limited', { bn: '২ ঘণ্টা পরে', en: 'in 2 hours' });
      await sendAs(502, { type: 'failed' }, '7-send-failed', { bn: 'কোড পাঠানো যায়নি', en: 'could not be sent' });
      await expect(page.getByTestId('join-other-way')).toBeVisible();
      await sendAs(429, { type: 'rate_limited', retryAfter: 600 }, '8-rate-limited', { bn: '১০ মিনিট পরে', en: 'in 10 minutes' });
      await sendAs(503, { type: 'stopped', open: [] }, '9-all-stopped', { bn: 'কাল আবার', en: 'tomorrow' });

      send = { status: 200, json: { ok: true, shown: '482913' } };
      await field.fill('01700000000');
      await page.getByTestId('join-send').click();
      await expect(page.getByTestId('join-preview')).toContainText('482913');
      await shot(page, `${lang}-10-code-preview`);
      const code = page.getByTestId('join-code-input');
      await code.fill('111111');
      await expect(error).toContainText(lang === 'bn' ? 'আরও ৩ বার' : '3 more times');
      await shot(page, `${lang}-11-code-wrong`);
      check = { status: 400, json: { type: 'wrong_code', triesLeft: 0 } };
      await code.fill('111112');
      await expect(error).toContainText(lang === 'bn' ? 'আর চেষ্টা করা যাবে না' : 'cannot be tried again');
      check = { status: 410, json: { type: 'code_gone' } };
      await code.fill('111113');
      await expect(error).toContainText(lang === 'bn' ? 'সময় শেষ' : 'run out');
      await shot(page, `${lang}-12-code-gone`);
      check = { status: 403, json: { type: 'refused' } };
      await code.fill('111114');
      await expect(error).toContainText(lang === 'bn' ? 'ব্যবহার করা যাবে না' : 'cannot be used');
      await shot(page, `${lang}-13-refused`);
      // A new code within the minute: the countdown, then the server's own wait.
      await expect(page.getByTestId('join-resend')).toBeDisabled();
      await expect(page.getByTestId('join-resend')).toContainText(lang === 'bn' ? 'সেকেন্ড পরে' : 'seconds');

      check = { status: 200, json: { ok: true, next: 'name' } };
      await code.fill('482913');
      await expect(page.getByTestId('join-name')).toBeVisible();
      await shot(page, `${lang}-14-name`);
      await page.getByTestId('join-name-input').fill('ক');
      await page.getByTestId('join-finish').click();
      await expect(error).toContainText(lang === 'bn' ? 'অন্তত ২টি অক্ষর' : 'at least 2 letters');
      await shot(page, `${lang}-15-name-short`);
      finish = { status: 401, json: { type: 'no_proof' } };
      await page.getByTestId('join-name-input').fill('e2e নাম');
      await page.getByTestId('join-finish').click();
      await expect(error).toContainText(lang === 'bn' ? 'আবার প্রথম থেকে' : 'start again');
      await expect(page.getByTestId('join-start-again')).toBeVisible();
      await shot(page, `${lang}-16-no-proof`);
      await fits(page);

      // No network: said plainly, before anything is asked.
      await page.getByTestId('join-start-again').click();
      await page.getByTestId('join-way-email').click();
      await page.getByTestId('join-address-input').fill('e2e-offline@example.com');
      await context.setOffline(true);
      await page.getByTestId('join-send').click();
      await expect(error).toContainText(lang === 'bn' ? 'ইন্টারনেট সংযোগ নেই' : 'No internet connection');
      await shot(page, `${lang}-17-offline`);
      await context.setOffline(false);
      expect(problems.filter((p) => !p.includes('Failed to load resource') && !p.includes('ERR_INTERNET_DISCONNECTED'))).toEqual([]);
    });
  }
});
