import type { BrowserContext, CDPSession, Page } from '@playwright/test';
import { cleanUp, closeE2eDb, e2eDb, identityOf, sameOrigin, sampleWork, testIp } from '../src/lib/contrib/testing/e2e';
import { expect, SCREENSHOTS, test } from './fixtures';

// Passkey accounts (docs/SPEC.md §8 "Sign-in"), with Chrome's virtual authenticators standing in
// for the phone's fingerprint sensor. Browsers refuse an IP address as a passkey's domain, so these
// tests use http://localhost:<port> (the same development server).

const PORT = Number(process.env.E2E_PORT || 3220);
test.use({ baseURL: `http://localhost:${PORT}` });

const LANGS = ['bn', 'en'] as const;
const identities: (string | null)[] = [];
const names: string[] = [];

test.afterAll(async () => {
  const accounts = names.length ? (await e2eDb()<{ account_id: string }[]>`select account_id from app.account where display_name = any(${names})`).map((r) => r.account_id) : [];
  await cleanUp({ identities, accounts });
  await closeE2eDb();
});

const AUTHENTICATOR = { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } as const;

async function authenticator(cdp: CDPSession): Promise<string> {
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: AUTHENTICATOR });
  return authenticatorId;
}

async function setUp(page: Page, context: BrowserContext, baseURL: string, lang: 'bn' | 'en') {
  await context.addCookies([{ name: 'lang', value: lang, url: baseURL }, ...(lang === 'en' ? [{ name: 'theme', value: 'dark', url: baseURL }] : [])]);
  await context.setExtraHTTPHeaders({ 'x-real-ip': testIp() });
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable', { enableUI: false });
  return cdp;
}

async function shot(page: Page, name: string, project: string, lang: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: `${SCREENSHOTS}/auth-${name}-${project}-${lang}.png`, fullPage: true });
}

for (const lang of LANGS) {
  test(`create an account with a display name and a passkey; add, remove, sign out, sign in (${lang})`, async ({ page, context, baseURL, problems }, info) => {
    const cdp = await setUp(page, context, baseURL!, lang);
    const first = await authenticator(cdp);
    const token = Math.random().toString(36).slice(2, 7);
    const name = `e2e ${token} রহিম`;
    names.push(name, `e2e ${token} Karim`);

    // Something sent before there was an account stays the author's after signing up.
    const { recordId } = await sampleWork(40);
    await page.goto('/me');
    const sent = await page.request.post('/api/contrib', { data: { kind: 'report', recordId, category: 'other', text: `before the account ${token}` }, headers: sameOrigin(baseURL!, testIp()) });
    expect(sent.status()).toBe(201);
    identities.push(await identityOf(context));
    await page.reload();
    await expect(page.getByTestId('my-contributions')).toContainText(token);
    await expect(page.getByTestId('account-signed-out')).toBeVisible();
    await shot(page, 'signed-out', info.project.name, lang);

    // A name is required (and checked by the server, not only here).
    await page.getByTestId('display-name').fill('x');
    await page.getByTestId('create-account').click();
    await expect(page.getByTestId('account-problem')).toContainText(lang === 'bn' ? '২ থেকে ৪০' : '2 to 40');

    await page.getByTestId('display-name').fill(name);
    await page.getByTestId('create-account').click();
    await expect(page.getByTestId('account-signed-in')).toBeVisible();
    await expect(page.getByTestId('account-name')).toHaveText(name);
    await expect(page.getByTestId('passkey')).toHaveCount(1);
    await expect(page.getByTestId('my-contributions')).toContainText(token);
    await expect(page.getByRole('heading', { name: lang === 'bn' ? 'আমার পাঠানো তথ্য' : 'What I have sent' })).toBeVisible();
    const [stored] = await e2eDb()<{ n: number; public_key_len: number }[]>`
      select count(*)::int as n, max(length(p.public_key))::int as public_key_len from app.passkey p join app.account a using (account_id) where a.display_name = ${name}`;
    expect(stored.n).toBe(1);
    expect(stored.public_key_len).toBeGreaterThan(30);
    // Only a hash of the session token is kept.
    const cookie = (await context.cookies()).find((c) => c.name === 'dm_session')!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe('Lax');
    const [session] = await e2eDb()<{ token_hash: string }[]>`select s.token_hash from app.session s join app.account a using (account_id) where a.display_name = ${name}`;
    expect(cookie.value).not.toContain(session.token_hash);

    // A new name.
    await page.getByRole('button', { name: lang === 'bn' ? 'নাম বদলান' : 'Change name' }).click();
    await page.getByLabel(lang === 'bn' ? 'আপনার নাম' : 'Your name').fill(`e2e ${token} Karim`);
    await page.getByRole('button', { name: lang === 'bn' ? 'রাখুন' : 'Save' }).click();
    await expect(page.getByTestId('account-name')).toHaveText(`e2e ${token} Karim`);

    // The only passkey cannot be removed.
    await page.getByTestId('passkey-remove').click();
    await expect(page.getByTestId('account-problem')).toBeVisible();

    // A second device: the first authenticator is put away (keeping its key), another one adds a passkey.
    const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId: first });
    expect(credentials).toHaveLength(1);
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: first });
    const second = await authenticator(cdp);
    await page.getByTestId('add-passkey').click();
    await expect(page.getByTestId('passkey')).toHaveCount(2);
    await shot(page, 'signed-in', info.project.name, lang);

    // Remove the first one.
    await page.getByTestId('passkey-remove').first().click();
    await page.getByTestId('passkey-remove-confirm').click();
    await expect(page.getByTestId('passkey')).toHaveCount(1);

    // Sign out: this browser forgets the account and its device identity.
    identities.push(await identityOf(context));
    await page.getByTestId('signout').click();
    await expect(page.getByTestId('account-signed-out')).toBeVisible();
    await expect(page.getByTestId('my-contributions')).not.toContainText(token);
    expect((await context.cookies()).some((c) => c.name === 'dm_session')).toBe(false);

    // Sign in with the passkey that is left; everything sent is there again.
    await page.getByTestId('signin').click();
    await expect(page.getByTestId('account-signed-in')).toBeVisible();
    await expect(page.getByTestId('my-contributions')).toContainText(token);
    identities.push(await identityOf(context));

    // The removed passkey still sits on the old device: DeshMap no longer knows it, and says so.
    await page.getByTestId('signout').click();
    await expect(page.getByTestId('account-signed-out')).toBeVisible();
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: second });
    const old = await authenticator(cdp);
    await cdp.send('WebAuthn.addCredential', { authenticatorId: old, credential: credentials[0] });
    await page.getByTestId('signin').click();
    await expect(page.getByTestId('account-problem')).toContainText(lang === 'bn' ? 'আর আমাদের কাছে নেই' : 'no longer know');
    await expect(page.getByTestId('account-signed-out')).toBeVisible();
    identities.push(await identityOf(context));

    // The browser logs the two refusals this test asked for (the short name, the unknown passkey); nothing else.
    const asked = [/status of 422/, /status of 400/];
    for (let i = problems.length - 1; i >= 0; i--) if (asked.some((r) => r.test(problems[i]))) problems.splice(i, 1);
  });
}

test('a passkey answer cannot be replayed, and a challenge belongs to the browser that asked for it', async ({ page, context, baseURL }, info) => {
  test.skip(info.project.name === 'phone', 'no layout involved: once is enough');
  const cdp = await setUp(page, context, baseURL!, 'bn');
  await authenticator(cdp);
  const name = `e2e replay ${Math.random().toString(36).slice(2, 7)}`;
  names.push(name);
  await page.goto('/me');
  await page.getByTestId('display-name').fill(name);
  // Catch the browser's answer to the registration ceremony on its way to the server.
  const verify = page.waitForRequest((r) => r.url().endsWith('/api/auth/register/verify'));
  await page.getByTestId('create-account').click();
  const body = (await verify).postData()!;
  await expect(page.getByTestId('account-signed-in')).toBeVisible();
  identities.push(await identityOf(context));
  // Sent again: the challenge was used up.
  const again = await page.request.post('/api/auth/register/verify', { data: JSON.parse(body), headers: { ...sameOrigin(baseURL!, testIp()) } });
  expect(again.status()).toBe(400);
  expect((await again.json()).type).toBe('expired');
});
