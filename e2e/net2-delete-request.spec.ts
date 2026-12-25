import { randomInt } from 'node:crypto';
import { markOf } from '../src/lib/auth/contact';
import { cleanSignup, e2eAccount, e2eContactKeys, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb } from '../src/lib/contrib/testing/e2e';
import { expect, OWN_PAGE, test } from './fixtures';

// Network step 2 (sign-up), card C12 part a: the address POST /api/auth/account/delete at request
// level (B19, B20; PLAN §2 p). The screen and "join again: refused after the proof" are in
// e2e/net2-delete.spec.ts (part b). Run with E2E_NET2=1. The server writes to the live `app`
// schema: every account here is made by this spec (e2eAccount, names "e2e…") and removed by it,
// and each test sends a made-up network address of its own (198.51.100.0/24).

const PATH = '/api/auth/account/delete';

const made: E2eAccount[] = [];
async function member(): Promise<E2eAccount> {
  const account = await e2eAccount();
  made.push(account);
  return account;
}

test.afterEach(async () => {
  await cleanSignup({ accounts: made.map((a) => a.accountId), details: made.map((a) => ({ way: a.way, detail: a.detail })) });
  made.length = 0;
});

const address = () => `198.51.100.${randomInt(1, 255)}`;

async function exists(accountId: string): Promise<boolean> {
  const [row] = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.account where account_id = ${accountId}`;
  return row.n === 1;
}

test.describe('deleting an account, the address', () => {
  test.beforeEach(async ({ context }) => {
    const ip = address();
    await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
  });

  test('deletes the signed-in account and signs this browser out', async ({ context, baseURL }) => {
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const headers = { ...OWN_PAGE, origin: new URL(baseURL!).origin };

    const response = await context.request.post(PATH, { headers, data: { confirm: true } });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    const cleared = response.headersArray().filter((h) => h.name.toLowerCase() === 'set-cookie').map((h) => h.value);
    expect(cleared.some((c) => /^dm_session=;/.test(c) || (c.startsWith('dm_session=') && /max-age=0|expires=thu, 01 jan 1970/i.test(c)))).toBe(true);

    expect(await exists(account.accountId)).toBe(false);
    const db = e2eDb();
    const [left] = await db<{ ways: number; sessions: number }[]>`
      select (select count(*)::int from app.account_way where account_id = ${account.accountId}) as ways,
             (select count(*)::int from app.session where account_id = ${account.accountId}) as sessions`;
    expect(left).toEqual({ ways: 0, sessions: 0 });

    // Signed out now; and the old cookie, put back, opens nothing.
    expect((await context.request.post(PATH, { headers, data: { confirm: true } })).status()).toBe(401);
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    expect((await context.request.post(PATH, { headers, data: { confirm: true } })).status()).toBe(401);
  });

  test('deletes only the account signed in on this browser', async ({ context, baseURL }) => {
    const mine = await member();
    const theirs = await member();
    await context.addCookies([{ ...mine.cookie, url: baseURL! }]);
    const headers = { ...OWN_PAGE, origin: new URL(baseURL!).origin };
    // The body names no account: one that tries is refused.
    expect((await context.request.post(PATH, { headers, data: { confirm: true, accountId: theirs.accountId } })).status()).toBe(400);
    expect(await exists(mine.accountId)).toBe(true);
    expect((await context.request.post(PATH, { headers, data: { confirm: true } })).status()).toBe(200);
    expect(await exists(mine.accountId)).toBe(false);
    expect(await exists(theirs.accountId)).toBe(true);
  });

  test('refuses a request that does not come from DeshMap’s own page', async ({ context, baseURL }) => {
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const tries: Record<string, string>[] = [
      {},
      { origin: 'https://elsewhere.example.com' },
      { 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-site': 'same-site', origin: 'https://elsewhere.example.com' },
    ];
    for (const headers of tries) {
      const response = await context.request.post(PATH, { headers, data: { confirm: true } });
      expect(response.status(), JSON.stringify(headers)).toBe(403);
    }
    expect(await exists(account.accountId)).toBe(true);
  });

  test('asks for the confirmation, and for a signed-in account', async ({ context, baseURL }) => {
    const headers = { ...OWN_PAGE, origin: new URL(baseURL!).origin };
    expect((await context.request.post(PATH, { headers, data: { confirm: true } })).status()).toBe(401);

    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    for (const data of [{}, { confirm: false }, { confirm: 'yes' }]) {
      expect((await context.request.post(PATH, { headers, data })).status(), JSON.stringify(data)).toBe(400);
    }
    expect((await context.request.post(PATH, { headers: { ...headers, 'content-type': 'application/json' }, data: 'not json' })).status()).toBe(400);
    expect((await context.request.get(PATH, { headers })).status()).toBe(405);
    expect(await exists(account.accountId)).toBe(true);
  });

  test('a blocked account, deleted, leaves its mark refused (B20)', async ({ context, baseURL }) => {
    const account = await member();
    // Blocked as setBlocked does it, on this spec's own account only. The moderator's words are
    // made unique so that their absence from app.refused_mark below means something.
    const why = `e2e block ${randomInt(1e8, 1e9)}`;
    await e2eDb()`update app.account set blocked_at = now(), block_reason = ${why} where account_id = ${account.accountId}`;
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const headers = { ...OWN_PAGE, origin: new URL(baseURL!).origin };
    expect((await context.request.post(PATH, { headers, data: { confirm: true } })).status()).toBe(200);
    expect(await exists(account.accountId)).toBe(false);
    const mark = markOf(account.way, account.detail, e2eContactKeys());
    const rows = await e2eDb()<{ way: string; key_version: number; reason: string }[]>`
      select way, key_version, reason from app.refused_mark where way = ${account.way} and mark = ${mark}`;
    // The reason is the fixed word "blocked"; the moderator's text is not copied (card C12b,
    // docs/handoff/88b): it is in no column of the refused mark.
    expect(rows).toEqual([{ way: account.way, key_version: 1, reason: 'blocked' }]);
    const [{ n }] = await e2eDb()<{ n: number }[]>`
      select count(*)::int as n from app.refused_mark r where r::text like ${`%${why}%`}`;
    expect(n).toBe(0);
  });
});
