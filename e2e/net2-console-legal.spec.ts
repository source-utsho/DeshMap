import { randomInt } from 'node:crypto';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { adminSignIn, cleanUp, closeE2eDb, e2eDb } from '../src/lib/contrib/testing/e2e';
import { maskEmail } from '../src/lib/auth/contact';
import { formatCount } from '../src/lib/format';
import { expect, SCREENSHOTS, test } from './fixtures';

// Network step 2, card C13 (SPEC B23, B24), run with E2E_NET2=1: the console's sign-up counts and
// the sign-up parts of /privacy and /terms. The server writes to the live `app` schema and other
// sessions' tests count codes there today, so this spec counts under a sender word of its own
// (letters only, as app.send_count allows) and asserts exact numbers only on that word; every row
// it made it deletes, and no other.

const LANGS = ['bn', 'en'] as const;
const letters = () => Array.from({ length: 8 }, () => String.fromCharCode(97 + randomInt(0, 26))).join('');
const transport = `zzcon${letters()}`;
const ip = `203.0.113.${randomInt(130, 140)}`;
const moderators: string[] = [];
let member: E2eAccount;
let secrets: string[] = [];

test.beforeAll(async () => {
  const db = e2eDb();
  // Today in Dhaka 3 texts, and 5 on a day long past, under this spec's own sender word.
  await db`insert into app.send_count (day, way, transport, sent) values ((now() at time zone 'Asia/Dhaka')::date, 'mobile', ${transport}, 3)`;
  await db`insert into app.send_count (day, way, transport, sent) values ('2013-03-03'::date, 'mobile', ${transport}, 5)`;
  member = await e2eAccount({ way: 'email' });
  const [w] = await db<{ mark: string; locked: string; masked: string }[]>`select mark, encode(locked, 'base64') as locked, masked from app.account_way where account_id = ${member.accountId}`;
  secrets = [member.detail, maskEmail(member.detail), w.mark, w.locked.slice(0, 24), w.masked];
});

test.afterAll(async () => {
  await e2eDb()`delete from app.send_count where transport = ${transport}`;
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

    // This spec's own sender: 3 today, 8 in all.
    const own = card.locator(`tr[data-transport="${transport}"]`);
    await expect(own.locator('[data-col="today"]')).toHaveText(formatCount(3, lang));
    await expect(own.locator('[data-col="total"]')).toHaveText(formatCount(8, lang));
    // Accounts made by email today: at least this spec's member.
    const emailToday = await card.locator('[data-testid="signup-accounts"] tr[data-way="email"] [data-col="today"]').textContent();
    expect(Number((emailToday ?? '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/\D/g, ''))).toBeGreaterThanOrEqual(1);

    // The server's texts go by the preview sender (playwright.config.ts): said first, plainly.
    const preview = card.locator('[data-testid="signup-notices"] li[data-kind="preview"]');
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
    await expect(page.locator('#account')).toContainText(bn ? 'তালাবদ্ধ' : 'locked');
    await expect(page.locator('#codes')).toContainText('Postmark');
    await expect(page.locator('#codes')).toContainText('Alpha SMS');
    await expect(page.locator('#facebook')).toContainText(bn ? 'কোনো ইমেইল চায় না' : 'asks Facebook for no email');
    // Card C8's position paragraph is still there.
    await expect(page.locator('#position')).toContainText(bn ? 'আমি এখন যেখানে আছি' : 'Where I am now');
    expect(await page.evaluate(noSideways)).toBe(true);
    await page.screenshot({ path: `${SCREENSHOTS}/net2-privacy-delete-${info.project.name}-${lang}.png` });

    await page.goto('/terms');
    const account = page.locator('#account');
    await expect(account).toContainText(bn ? 'ফোন করে কোড চায় না' : 'never asks for a code by phone');
    await expect(account.locator('a[href="/privacy#delete-account"]')).toBeVisible();
    expect(await page.evaluate(noSideways)).toBe(true);
  });
}
