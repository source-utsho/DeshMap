import { randomInt } from 'node:crypto';
import type { APIRequestContext, BrowserContext } from '@playwright/test';
import { markOf, unlock } from '../src/lib/auth/contact';
import { flowValue, newState } from '../src/lib/auth/facebook';
import { cleanSignup, e2eAccount, e2eContactKeys, randomDetail, readOutbox, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb } from '../src/lib/contrib/testing/e2e';
import { sessionKey } from '../src/lib/identity/token';
import { expect, OWN_PAGE, test } from './fixtures';

// Network step 2 (sign-up), card C10 part a: sign-in with Facebook at request level (B5, B22;
// PLAN §2 j), against the fake Facebook (e2e/fake-facebook.mjs) that playwright.config.ts starts
// with E2E_NET2=1. No DeshMap screen: the start address, the fake's dialog, the callback. The
// button and the sheet's lines are part b (e2e/net2-facebook.spec.ts).
//
// The server writes to the live `app` schema: every Facebook id here is made up at random, every
// account is this spec's own (names "e2e…") and removed by it, and each test sends a made-up
// network address of this spec's own (198.51.100.140–159). The sign-in limit (40 in ten minutes per
// address) holds one run in a ten-minute window, not three: run again later, not at once.

const START = '/api/auth/facebook/start';
const CALLBACK = '/auth/facebook/callback';
const FAKE = `http://127.0.0.1:${process.env.E2E_FB_PORT}`;
const SECRET = process.env.E2E_FB_APP_SECRET!;
const APP_ID = process.env.E2E_FB_APP_ID!;
// What the fake shows and hands out; none of it may be stored (B22).
const FAKE_NAME = 'E2E Fakename Fbuser';
const TOKEN_PREFIX = 'E2EFAKEFBTOKEN';

// One project is enough: nothing here depends on the screen.
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'request level: the desktop project only');
});

const accounts: E2eAccount[] = [];
const ids: string[] = [];
const mails: string[] = [];
function facebookId(): string {
  const id = randomDetail('facebook');
  ids.push(id);
  return id;
}

test.beforeEach(async ({ context }) => {
  const ip = `198.51.100.${randomInt(140, 160)}`;
  await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
});

test.afterEach(async () => {
  await cleanSignup({
    accounts: accounts.map((a) => a.accountId),
    details: [...accounts.map((a) => ({ way: a.way, detail: a.detail })), ...ids.map((detail) => ({ way: 'facebook' as const, detail })), ...mails.map((detail) => ({ way: 'email' as const, detail }))],
  });
  accounts.length = 0;
  ids.length = 0;
  mails.length = 0;
});

function own(baseURL: string): Record<string, string> {
  return { ...OWN_PAGE, origin: new URL(baseURL).origin };
}

async function start(request: APIRequestContext, baseURL: string, data: object = { purpose: 'join', returnTo: '/following' }): Promise<string> {
  const response = await request.post(START, { headers: own(baseURL), data });
  expect(response.status(), await response.text()).toBe(200);
  const { url } = (await response.json()) as { url: string };
  return url;
}

/** The fake's dialog, with the test's steering added; the two links it offers. */
async function dialog(request: APIRequestContext, url: string, steer: Record<string, string> = {}): Promise<{ yes: string; no: string; html: string }> {
  const target = new URL(url);
  for (const [k, v] of Object.entries(steer)) target.searchParams.set(k, v);
  const html = await (await request.get(target.href)).text();
  const link = (id: string) => /href="([^"]+)"/.exec(html.slice(html.indexOf(`data-testid="${id}"`)))![1].replace(/&amp;/g, '&');
  return { yes: link('fake-facebook-yes'), no: link('fake-facebook-no'), html };
}

async function back(request: APIRequestContext, href: string) {
  const response = await request.get(href, { maxRedirects: 0 });
  return { response, status: response.status(), location: response.headers()['location'] ?? '', body: await response.text() };
}

async function cookie(context: BrowserContext, name: string) {
  return (await context.cookies()).find((c) => c.name === name);
}

/** The join proof's body (its signature is the server's business). */
function proofBody(value: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(value.split('.')[0], 'base64url').toString('utf8'));
}

async function sessionsOf(accountId: string): Promise<number> {
  const [row] = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.session where account_id = ${accountId}`;
  return row.n;
}

async function facebookWayOf(accountId: string) {
  return e2eDb()<{ mark: string; locked: Uint8Array; masked: string | null }[]>`
    select mark, locked, masked from app.account_way where account_id = ${accountId} and way = 'facebook'`;
}

/** Every text-like column of every app table that holds `needle` (as text, or as bytes in a bytea). */
async function columnsHolding(needle: string): Promise<string[]> {
  const db = e2eDb();
  const columns = await db<{ table_name: string; column_name: string; data_type: string }[]>`
    select c.table_name, c.column_name, c.data_type from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'app' and c.data_type in ('text', 'character varying', 'character', 'json', 'jsonb', 'bytea', 'ARRAY')`;
  const found: string[] = [];
  for (const { table_name, column_name, data_type } of columns) {
    const t = db(`app.${table_name}`);
    const c = db(column_name);
    const [row] =
      data_type === 'bytea'
        ? await db<{ n: number }[]>`select count(*)::int as n from ${t} where position(convert_to(${needle}, 'UTF8') in ${c}) > 0`
        : await db<{ n: number }[]>`select count(*)::int as n from ${t} where ${c}::text like ${'%' + needle + '%'}`;
    if (row.n > 0) found.push(`${table_name}.${column_name}`);
  }
  return found;
}

test.describe('sign-in with Facebook, at request level', () => {
  test('the dialog asks for the identity only, with the exact callback, and no secret (B5)', async ({ context, baseURL }) => {
    const url = new URL(await start(context.request, baseURL!));
    expect(url.origin).toBe(FAKE);
    expect(url.pathname).toBe('/v27.0/dialog/oauth');
    expect([...url.searchParams.keys()].sort()).toEqual(['client_id', 'redirect_uri', 'response_type', 'scope', 'state']);
    expect(url.searchParams.get('client_id')).toBe(APP_ID);
    expect(url.searchParams.get('redirect_uri')).toBe(`${new URL(baseURL!).origin}${CALLBACK}`);
    expect(url.searchParams.get('scope')).toBe('public_profile');
    expect(url.searchParams.get('state')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url.href).not.toContain(SECRET);
    // The state is in a short-lived, httpOnly, Lax cookie of this browser.
    const join = await cookie(context, 'dm_join');
    expect(join).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
    expect(join!.expires - Date.now() / 1000).toBeLessThanOrEqual(601);
    expect(join!.value).not.toContain(url.searchParams.get('state')!);
  });

  test('yes, for a new Facebook id: back on the same screen, on to the name, with a join proof and no account', async ({ context, baseURL }) => {
    const id = facebookId();
    const { yes } = await dialog(context.request, await start(context.request, baseURL!, { purpose: 'join', returnTo: '/?place=U-166&pane=stories' }), { fake_user: id });
    const r = await back(context.request, yes);
    expect(r.status).toBe(303);
    expect(r.location).toBe(`${new URL(baseURL!).origin}/?place=U-166&pane=stories#join=name`);
    expect(r.response.headers()['cache-control']).toContain('no-store');
    expect(await cookie(context, 'dm_session')).toBeUndefined();

    const keys = e2eContactKeys();
    const proof = proofBody((await cookie(context, 'dm_join'))!.value);
    expect(proof).toMatchObject({ p: 'proof', w: 'facebook', m: markOf('facebook', id, keys), k: null });
    expect(unlock('facebook', Buffer.from(proof.l as string, 'base64url'), keys)).toBe(id);
    const [owners] = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.account_way where way = 'facebook' and mark = ${markOf('facebook', id, keys)}`;
    expect(owners.n).toBe(0);
  });

  test('yes, for a member’s Facebook id: signed in and back on the same screen', async ({ context, baseURL }) => {
    const member = await e2eAccount({ way: 'facebook', detail: facebookId() });
    accounts.push(member);
    expect(await sessionsOf(member.accountId)).toBe(1);
    const { yes } = await dialog(context.request, await start(context.request, baseURL!, { purpose: 'join', returnTo: '/me' }), { fake_user: member.detail });
    const r = await back(context.request, yes);
    expect(r.status).toBe(303);
    expect(r.location).toBe(`${new URL(baseURL!).origin}/me#join=done`);
    expect(await cookie(context, 'dm_session')).toBeDefined();
    expect(await sessionsOf(member.accountId)).toBe(2);
    expect(await cookie(context, 'dm_join')).toBeUndefined();
    const [way] = await e2eDb()<{ used: boolean }[]>`select last_used_at is not null as used from app.account_way where account_id = ${member.accountId} and way = 'facebook'`;
    expect(way.used).toBe(true);

    // Only the mark, the locked id and no mask are kept; nothing else from Facebook anywhere (B22).
    const [stored] = await facebookWayOf(member.accountId);
    expect(stored.masked).toBeNull();
    expect(stored.mark).toBe(markOf('facebook', member.detail, e2eContactKeys()));
    for (const needle of [member.detail, FAKE_NAME, TOKEN_PREFIX, SECRET, 'E2Ecode', 'E2E fake']) {
      expect(await columnsHolding(needle), needle).toEqual([]);
    }
  });

  test('no on Facebook’s screen: back on the same screen with one line, nobody signed in', async ({ context, baseURL }) => {
    const { no } = await dialog(context.request, await start(context.request, baseURL!, { purpose: 'join', returnTo: '/following' }), { fake_user: facebookId() });
    const r = await back(context.request, no);
    expect(r.status).toBe(303);
    expect(r.location).toBe(`${new URL(baseURL!).origin}/following#join=no`);
    expect(r.body).toBe('');
    expect(await cookie(context, 'dm_session')).toBeUndefined();
    expect(await cookie(context, 'dm_join')).toBeUndefined();
  });

  test('a wrong or missing state signs nobody in, and leaves the real sign-in alive', async ({ context, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    const member = await e2eAccount({ way: 'facebook', detail: facebookId() });
    accounts.push(member);
    const { yes } = await dialog(context.request, await start(context.request, baseURL!), { fake_user: member.detail });
    const flow = (await cookie(context, 'dm_join'))!;
    for (const spoil of [(u: URL) => u.searchParams.set('state', newState()), (u: URL) => u.searchParams.delete('state'), (u: URL) => u.searchParams.set('state', '')]) {
      const href = new URL(yes);
      spoil(href);
      const r = await back(context.request, href.href);
      expect(r.status).toBe(303);
      expect(r.location).toBe(`${origin}/following#join=retry`);
      expect(await cookie(context, 'dm_session')).toBeUndefined();
      // A forged link does not end the person's own sign-in (review of C10a, 4): the flow stays.
      expect((await cookie(context, 'dm_join'))?.value).toBe(flow.value);
      // The code was never offered to Facebook.
      const tries = (await (await context.request.get(`${FAKE}/fake/code?code=${href.searchParams.get('code')}`)).json()) as { tries: number };
      expect(tries.tries).toBe(0);
    }
    expect(await sessionsOf(member.accountId)).toBe(1);
    // Facebook's real answer, after the forged ones: signed in, and only then the flow is cleared.
    expect((await back(context.request, yes)).location).toBe(`${origin}/following#join=done`);
    expect(await cookie(context, 'dm_join')).toBeUndefined();
    expect(await sessionsOf(member.accountId)).toBe(2);
  });

  test('an email code’s join proof survives a Facebook return with a wrong state, and still makes the account (C15 item 28)', async ({ context, baseURL }) => {
    // This test's own network address (C15: 198.51.100.120–139), for the code send's limit.
    const ip = `198.51.100.${randomInt(120, 140)}`;
    await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
    const headers = own(baseURL!);
    // The person pressed Facebook first, then turned to email instead: Facebook's answer comes late.
    const { yes } = await dialog(context.request, await start(context.request, baseURL!), { fake_user: facebookId() });
    const email = randomDetail('email');
    mails.push(email);
    const since = Date.now() - 1000;
    expect((await context.request.post('/api/auth/code/send', { headers, data: { way: 'email', to: email } })).status()).toBe(200);
    const { code } = await readOutbox(email, { since });
    const checked = await context.request.post('/api/auth/code/check', { headers, data: { way: 'email', to: email, code: code! } });
    expect(await checked.json()).toEqual({ ok: true, next: 'name' });
    const proof = (await cookie(context, 'dm_join'))!;
    expect(proofBody(proof.value)).toMatchObject({ p: 'proof', w: 'email' });
    const ways = (await (await context.request.get('/api/auth/ways', { headers: OWN_PAGE })).json()) as { joining?: boolean };
    expect(ways.joining).toBe(true);

    // The late answer, as it came and with a wrong state: the proof replaced the Facebook flow, so neither finds one.
    for (const spoil of [(u: URL) => u.searchParams.set('state', newState()), () => {}]) {
      const href = new URL(yes);
      spoil(href);
      const r = await back(context.request, href.href);
      // This browser holds no Facebook flow: the retry page, and the proof is untouched.
      expect(r.status).toBe(303);
      expect(r.location).toBe(`${new URL(baseURL!).origin}/auth/facebook/retry`);
      expect((await cookie(context, 'dm_join'))?.value).toBe(proof.value);
      expect(await cookie(context, 'dm_session')).toBeUndefined();
    }

    // The name still makes the account the code proved.
    const name = `e2e proof ${randomInt(1e4, 1e5)}`;
    const finished = await context.request.post('/api/auth/join/finish', { headers, data: { name } });
    expect(finished.status()).toBe(201);
    const [row] = await e2eDb()<{ account_id: string; made_by: string }[]>`select account_id, made_by from app.account where display_name = ${name}`;
    accounts.push({ accountId: row.account_id, displayName: name, way: 'email', detail: email, cookie: { name: 'dm_session', value: '' } });
    expect(row.made_by).toBe('email');
    expect(((await (await context.request.get('/api/auth/ways', { headers: OWN_PAGE })).json()) as { joining?: boolean }).joining).toBe(false);
  });

  test('a state used once, or a code replayed, signs nobody in again', async ({ context, baseURL }) => {
    const member = await e2eAccount({ way: 'facebook', detail: facebookId() });
    accounts.push(member);
    const { yes } = await dialog(context.request, await start(context.request, baseURL!), { fake_user: member.detail });
    const flow = (await cookie(context, 'dm_join'))!;
    expect((await back(context.request, yes)).location).toMatch(/#join=done$/);
    expect(await sessionsOf(member.accountId)).toBe(2);

    // The same answer again, with the same cookie put back (a copied request): refused before Facebook is asked.
    await context.clearCookies({ name: 'dm_session' });
    await context.addCookies([flow]);
    const again = await back(context.request, yes);
    expect(again.location).toMatch(/#join=retry$/);
    expect(await sessionsOf(member.accountId)).toBe(2);
    const code = new URL(yes).searchParams.get('code');
    expect(((await (await context.request.get(`${FAKE}/fake/code?code=${code}`)).json()) as { tries: number }).tries).toBe(1);

    // A fresh start whose answer carries the old code: Facebook refuses it, and so does DeshMap.
    const fresh = new URL(await start(context.request, baseURL!));
    const replay = new URL(yes);
    replay.searchParams.set('state', fresh.searchParams.get('state')!);
    expect((await back(context.request, replay.href)).location).toMatch(/#join=retry$/);
    expect(await sessionsOf(member.accountId)).toBe(2);
    expect(await cookie(context, 'dm_session')).toBeUndefined();
  });

  test('no cookie (another browser, an in-app one) or an ended one: DeshMap’s retry page with a way to try again (C17 item 11)', async ({ context, baseURL }) => {
    const { yes } = await dialog(context.request, await start(context.request, baseURL!), { fake_user: facebookId() });
    const ended = flowValue(
      { state: new URL(yes).searchParams.get('state')!, purpose: 'join', returnTo: '/following', accountId: null },
      { key: sessionKey(), now: new Date(Date.now() - 11 * 60_000) },
    );
    for (const value of [null, ended, 'not-a-cookie']) {
      await context.clearCookies({ name: 'dm_join' });
      if (value) await context.addCookies([{ name: 'dm_join', value, url: baseURL! }]);
      const r = await back(context.request, yes);
      // Nothing of the request rides on the way to the page: a fixed address.
      expect(r.status).toBe(303);
      expect(r.location).toBe(`${new URL(baseURL!).origin}/auth/facebook/retry`);
      const page = await context.request.get(r.location);
      expect(page.status()).toBe(200);
      const body = await page.text();
      expect(body).toContain('data-testid="facebook-retry"');
      expect(body).toContain('Facebook');
      expect(body).toContain('href="/?pane=stories#join=retry"');
      expect(body).toContain('noindex');
      expect(body).not.toContain(new URL(yes).searchParams.get('code')!); // nothing of Facebook’s answer
      expect(await cookie(context, 'dm_session')).toBeUndefined();
    }
  });

  test('a token issued for another app, or not valid, is refused', async ({ context, baseURL }) => {
    for (const steer of [{ fake_app: '900000000000777' }, { fake_invalid: '1' }, { fake_type: 'PAGE' }] as Record<string, string>[]) {
      const member = await e2eAccount({ way: 'facebook', detail: facebookId() });
      accounts.push(member);
      const { yes } = await dialog(context.request, await start(context.request, baseURL!), { fake_user: member.detail, ...steer });
      const r = await back(context.request, yes);
      expect(r.location, JSON.stringify(steer)).toMatch(/\/following#join=retry$/);
      expect(await cookie(context, 'dm_session')).toBeUndefined();
      expect(await cookie(context, 'dm_join')).toBeUndefined();
      expect(await sessionsOf(member.accountId)).toBe(1);
    }
  });

  test('Facebook’s error words are never shown, and the secret is in no answer', async ({ context, baseURL }) => {
    const { yes } = await dialog(context.request, await start(context.request, baseURL!), { fake_user: facebookId(), fake_exchange: 'fail' });
    const r = await back(context.request, yes);
    expect(r.location).toMatch(/#join=retry$/);
    expect(r.body).toBe('');
    for (const text of [r.location, r.body, JSON.stringify(r.response.headers())]) {
      expect(text).not.toContain('E2E fake error');
      expect(text).not.toContain('<b>');
      expect(text).not.toContain(SECRET);
    }
    // An error on Facebook's screen other than "no": try again, its words not carried.
    const { no } = await dialog(context.request, await start(context.request, baseURL!));
    const other = new URL(no);
    other.searchParams.set('error', 'server_error');
    other.searchParams.set('error_description', '<script>alert(1)</script>');
    const o = await back(context.request, other.href);
    expect(o.location).toMatch(/#join=retry$/);
    expect(o.location + o.body).not.toContain('script');
  });

  test('a blocked Facebook id is told so only after Facebook’s yes (B20)', async ({ context, baseURL }) => {
    const id = facebookId();
    await e2eDb()`insert into app.refused_mark (way, mark, key_version, reason) values ('facebook', ${markOf('facebook', id, e2eContactKeys())}, 1, 'e2e block')`;
    // The start and the dialog are as for anybody.
    const url = await start(context.request, baseURL!, { purpose: 'join', returnTo: '/following' });
    const { yes } = await dialog(context.request, url, { fake_user: id });
    const r = await back(context.request, yes);
    expect(r.location).toMatch(/\/following#join=refused$/);
    expect(await cookie(context, 'dm_join')).toBeUndefined();
    expect(await cookie(context, 'dm_session')).toBeUndefined();
  });

  test('the screen to return to must be one of DeshMap’s own', async ({ context, baseURL }) => {
    for (const returnTo of ['https://elsewhere.example.com/', '//elsewhere.example.com', '/\\elsewhere.example.com', '/api/auth/ways', `${CALLBACK}?x=1`, 'javascript:alert(1)', '/me#join=done', 42]) {
      const response = await context.request.post(START, { headers: own(baseURL!), data: { purpose: 'join', returnTo } });
      expect(response.status(), String(returnTo)).toBe(400);
      expect(await cookie(context, 'dm_join')).toBeUndefined();
    }
    // Without one, the map.
    const response = await context.request.post(START, { headers: own(baseURL!), data: { purpose: 'join' } });
    expect(response.status()).toBe(200);
    const { yes } = await dialog(context.request, ((await response.json()) as { url: string }).url, { fake_user: facebookId() });
    expect((await back(context.request, yes)).location).toBe(`${new URL(baseURL!).origin}/#join=name`);
  });

  test('the start comes only from DeshMap’s own page, as a POST', async ({ context, baseURL }) => {
    for (const headers of [{}, { origin: 'https://elsewhere.example.com' }, { 'sec-fetch-site': 'cross-site' }] as Record<string, string>[]) {
      const response = await context.request.post(START, { headers, data: { purpose: 'join' } });
      expect(response.status(), JSON.stringify(headers)).toBe(403);
    }
    expect((await context.request.get(START, { headers: own(baseURL!) })).status()).toBe(405);
    for (const data of [{ purpose: 'other' }, { purpose: 'join', extra: 1 }]) {
      expect((await context.request.post(START, { headers: own(baseURL!), data })).status(), JSON.stringify(data)).toBe(400);
    }
    expect(await cookie(context, 'dm_join')).toBeUndefined();
  });

  test('add: Facebook joins the signed-in account; one of another account is refused after the yes', async ({ context, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    // Signed out, there is nothing to add to.
    expect((await context.request.post(START, { headers: own(baseURL!), data: { purpose: 'add', returnTo: '/me' } })).status()).toBe(401);

    const member = await e2eAccount();
    const other = await e2eAccount({ way: 'facebook', detail: facebookId() });
    accounts.push(member, other);
    await context.addCookies([{ ...member.cookie, url: baseURL! }]);

    const taken = await dialog(context.request, await start(context.request, baseURL!, { purpose: 'add', returnTo: '/me' }), { fake_user: other.detail });
    expect((await back(context.request, taken.yes)).location).toBe(`${origin}/me#join=taken`);
    expect(await facebookWayOf(member.accountId)).toEqual([]);

    const id = facebookId();
    const ok = await dialog(context.request, await start(context.request, baseURL!, { purpose: 'add', returnTo: '/me' }), { fake_user: id });
    expect((await back(context.request, ok.yes)).location).toBe(`${origin}/me#join=done`);
    const [way] = await facebookWayOf(member.accountId);
    expect(way.mark).toBe(markOf('facebook', id, e2eContactKeys()));
    expect(unlock('facebook', way.locked, e2eContactKeys())).toBe(id);
    expect(way.masked).toBeNull();
    expect(await sessionsOf(member.accountId)).toBe(1);
  });

  test('add: the answer is refused when another account is signed in by then', async ({ context, baseURL }) => {
    const first = await e2eAccount();
    const second = await e2eAccount();
    accounts.push(first, second);
    await context.addCookies([{ ...first.cookie, url: baseURL! }]);
    const { yes } = await dialog(context.request, await start(context.request, baseURL!, { purpose: 'add', returnTo: '/me' }), { fake_user: facebookId() });
    await context.addCookies([{ ...second.cookie, url: baseURL! }]);
    expect((await back(context.request, yes)).location).toMatch(/\/me#join=retry$/);
    expect(await facebookWayOf(first.accountId)).toEqual([]);
    expect(await facebookWayOf(second.accountId)).toEqual([]);
  });
});
