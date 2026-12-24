import { randomInt } from 'node:crypto';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { adminSignIn, cleanUp, closeE2eDb, e2eDb } from '../src/lib/contrib/testing/e2e';
import { maskEmail } from '../src/lib/auth/contact';
import { expect, SCREENSHOTS, test } from './fixtures';

// Network step 2, card C13 (SPEC B23, B24), run with E2E_NET2=1: the console's sign-up counts and
// the sign-up parts of /privacy and /terms. The server reads the live `app` schema, where no test
// may write app.send_count or assert an exact total from it (cards/00-waves.md): the numbers are
// proved in src/lib/auth/counts.int.test.ts (deshmap_test) and the card's rendering of them in
// src/components/admin/SignupCounts.test.ts. Here: the card shows, holds numbers only, and says
// first that the preview sender is on.

const LANGS = ['bn', 'en'] as const;
const letters = () => Array.from({ length: 8 }, () => String.fromCharCode(97 + randomInt(0, 26))).join('');
const ip = `203.0.113.${randomInt(130, 140)}`;
const moderators: string[] = [];
let member: E2eAccount;
let secrets: string[] = [];

test.beforeAll(async () => {
  const db = e2eDb();
  member = await e2eAccount({ way: 'email' });
  const [w] = await db<{ mark: string; locked: string; masked: string }[]>`select mark, encode(locked, 'base64') as locked, masked from app.account_way where account_id = ${member.accountId}`;
  secrets = [member.detail, maskEmail(member.detail), w.mark, w.locked.slice(0, 24), w.masked];
});

test.afterAll(async () => {
  if (member) await cleanSignup({ accounts: [member.accountId], details: [{ way: 'email', detail: member.detail }] });
  await cleanUp({ moderators });
  await closeE2eDb();
});

const noSideways = () => document.documentElement.scrollWidth <= window.innerWidth;

for (const lang of LANGS) {
  test(`the console counts sign-ups in numbers only, and says the preview sender is on (${lang})`, async ({ page, context, baseURL }, info) => {
    await context.addCookies([{ name: 'lang', value: lang, url: baseURL! }]);
    await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
    moderators.push(await adminSignIn(context.request, baseURL!, `e2e-mod-c13-${letters().slice(0, 5)}`));
    await page.goto('/admin');
    const card = page.getByTestId('signup-counts');
    await expect(card).toBeVisible();
    const bn = lang === 'bn';

    await expect(card.getByTestId('signup-accounts')).toBeVisible();
    await expect(card.getByTestId('signup-deleted-note')).toHaveCount(1);

    // The server's texts go by the preview sender (playwright.config.ts): said first, plainly.
    const preview = card.locator('[data-testid="signup-notices"] li').first();
    await expect(preview).toHaveAttribute('data-kind', 'preview');
    await expect(preview).toHaveAttribute('data-way', /mobile/);
    await expect(preview).toContainText(bn ? 'পর্দায় দেখানো হচ্ছে' : 'shown on the screen, not sent');
    await expect(card.locator('[data-testid="signup-codes"] li[data-way="mobile"]')).toContainText(bn ? '/' : 'of');

    // Numbers only: no address, no 11-digit number, no coordinate in the card; nothing of the
    // member anywhere on the page.
    const html = await card.innerHTML();
    expect(html).not.toContain('@');
    expect(html).not.toMatch(/\d{11}/);
    expect(html).not.toMatch(/\d{1,3}\.\d{4,}/);
    const pageHtml = await page.content();
    for (const s of secrets) expect(pageHtml).not.toContain(s);

    expect(await page.evaluate(noSideways)).toBe(true);
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}/net2-console-counts-${info.project.name}-${lang}.png` });
  });

  test(`/privacy and /terms say what an account keeps and how to delete it (${lang})`, async ({ page, context, baseURL }, info) => {
    await context.addCookies([{ name: 'lang', value: lang, url: baseURL! }]);
    await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
    const bn = lang === 'bn';

    // The address Facebook's app review is given: the part is there and is where the page opens.
    await page.goto('/privacy#delete-account');
    const del = page.locator('section#delete-account, #delete-account').first();
    await expect(del).toBeVisible();
    await expect(del).toContainText(bn ? 'অ্যাকাউন্ট মুছুন' : 'Delete account');
    await expect(del).toContainText(bn ? 'অনুমোদিত ছবি ও রিপোর্ট থেকে যায়' : 'Approved photos and reports stay');
    await expect(del).toContainText(bn ? 'ভুল জানানোর অনুরোধ থেকে যায়' : 'Correction requests stay');
    await expect(del.locator('a[href="/me"]').first()).toBeVisible();
    await expect(del).toContainText(bn ? 'যা থেকে যায়:' : 'What stays:');
    await expect(page.locator('#account')).toContainText(bn ? 'তালাবদ্ধ' : 'locked');
    // This server sends no email (file sender) and no text (preview): the page says so, and names
    // no sending service.
    const codes = page.locator('#codes');
    await expect(codes).toContainText(bn ? 'এই প্রিভিউতে মোবাইলের বার্তায় কোনো কোড পাঠানো হয় না' : 'In this preview no code is sent by text message');
    await expect(codes).toContainText(bn ? 'এই পরীক্ষার সার্ভারে ই-মেইলে কোনো কোড পাঠানো হয় না' : 'On this test server no code is sent by email');
    for (const name of ['Postmark', 'Alpha SMS']) await expect(page.locator('main')).not.toContainText(name);
    // Facebook is set up here (the fake): its part is there.
    await expect(page.locator('#facebook')).toContainText('public_profile');
    // The draft notice, near the top.
    await expect(page.getByTestId('legal-notice')).toContainText(bn ? 'আইনজীবীর পর্যালোচনা এখনো বাকি' : 'lawyer’s review is still to come');
    // The member's position: both buttons named.
    await expect(page.locator('#position')).toContainText(bn ? 'আমি এখন যেখানে আছি' : 'Where I am now');
    await expect(page.locator('#position')).toContainText(bn ? 'আমি যেখানে যাই, এলাকা সেখানেই থাকুক' : 'Keep my area where I am');
    expect(await page.evaluate(noSideways)).toBe(true);
    await page.screenshot({ path: `${SCREENSHOTS}/net2-privacy-delete-${info.project.name}-${lang}.png` });
    // Each new or changed part, whole, for a person to look at (phone width).
    for (const id of ['notice', 'position', 'sending', 'account', 'codes', 'facebook', 'device', 'kept', 'others', 'delete-account', 'remove']) {
      const el = id === 'notice' ? page.locator('article header') : page.locator(`#${id}`);
      await el.screenshot({ path: `${SCREENSHOTS}/net2-privacy-${id}-${info.project.name}-${lang}.png` });
    }

    await page.goto('/terms');
    const account = page.locator('#account');
    await expect(account).toContainText(bn ? 'ফোন করে কোড চায় না' : 'never asks for a code by phone');
    await expect(account.locator('a[href="/privacy#delete-account"]')).toBeVisible();
    await expect(account).toContainText(bn ? 'অ্যাডমিন' : 'moderator or admin');
    await expect(page.getByTestId('legal-notice')).toBeVisible();
    expect(await page.evaluate(noSideways)).toBe(true);
    await page.locator('article header').screenshot({ path: `${SCREENSHOTS}/net2-terms-notice-${info.project.name}-${lang}.png` });
    await account.screenshot({ path: `${SCREENSHOTS}/net2-terms-account-${info.project.name}-${lang}.png` });
  });
}
