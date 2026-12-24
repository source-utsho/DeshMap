import { createHmac, randomBytes, randomInt } from 'node:crypto';
import { markOf, normaliseDetail, sealDetail, type Way } from '../src/lib/auth/contact';
import { cleanSignup, e2eAccount, e2eContactKeys, randomDetail, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb } from '../src/lib/contrib/testing/e2e';
import { expect, OWN_PAGE, test } from './fixtures';

// Network step 2 (sign-up), card C11 part a: a member's ways of signing in, at request level (SPEC
// B17, B18, B29 server half; PLAN §2 o, §4). POST /api/auth/way/add (a way proved by a code),
// DELETE /api/auth/way/<id>, DELETE /api/auth/passkeys/<id> under "the last way", and the public
// name rule on PATCH /api/auth/account. The screens are parts b and c. Run with E2E_NET2=1. The
// server writes to the live `app` schema: every account here is this spec's own (names "e2e…",
// emails at example.com, numbers made at random) and removed by it; each test sends a made-up
// network address of its own (198.51.100.140–199).

type CodeWay = Exclude<Way, 'facebook'>;

const made: E2eAccount[] = [];
const details: { way: Way; detail: string }[] = [];

async function member(options: Parameters<typeof e2eAccount>[0] = {}): Promise<E2eAccount> {
  const account = await e2eAccount(options);
  made.push(account);
  details.push({ way: account.way, detail: account.detail });
  return account;
}

function detailOf(way: CodeWay): string {
  const detail = normaliseDetail(way, randomDetail(way))!;
  details.push({ way, detail });
  return detail;
}

/**
 * A code for `to` as C2's requestCode leaves it in app.login_code, written straight: the code
 * addresses (C4) are not on this branch, and this keeps the test off the send limits. The hash is
 * code.ts codeHash (that module is server-only and cannot load here).
 */
async function plantCode(way: CodeWay, to: string): Promise<string> {
  const keys = e2eContactKeys();
  const code = String(randomInt(0, 1e6)).padStart(6, '0');
  const mark = markOf(way, to, keys);
  const hash = createHmac('sha256', keys.mark).update(`${mark}:${code}`).digest('base64url');
  await e2eDb()`insert into app.login_code (way, mark, code_hash, tries, created_at, expires_at)
                values (${way}, ${mark}, ${hash}, 0, now(), now() + interval '10 minutes')
                on conflict (way, mark) do update set code_hash = excluded.code_hash, tries = 0, created_at = now(), expires_at = excluded.expires_at`;
  return code;
}

const otherThan = (code: string) => (code === '000000' ? '000001' : '000000');

async function addPasskeys(accountId: string, n: number): Promise<string[]> {
  const ids = Array.from({ length: n }, () => `e2e-ways-${randomBytes(12).toString('base64url')}`);
  for (const id of ids) {
    await e2eDb()`insert into app.passkey (credential_id, account_id, public_key, device_type) values (${id}, ${accountId}, ${Buffer.from([1, 2, 3])}, 'multiDevice')`;
  }
  return ids;
}

/** An account as made before this step: passkeys and no way (B29). */
async function passkeyMember(n: number): Promise<{ account: E2eAccount; passkeys: string[] }> {
  const account = await member();
  await e2eDb()`delete from app.account_way where account_id = ${account.accountId}`;
  return { account, passkeys: await addPasskeys(account.accountId, n) };
}

async function wayIdsOf(accountId: string): Promise<number[]> {
  const rows = await e2eDb()<{ way_id: string }[]>`select way_id::text as way_id from app.account_way where account_id = ${accountId} order by way_id`;
  return rows.map((r) => Number(r.way_id));
}

test.afterEach(async () => {
  await cleanSignup({ accounts: made.map((a) => a.accountId), details: [...details] });
  made.length = 0;
  details.length = 0;
});

let nextAddress = 140;
test.beforeEach(async ({ context }) => {
  // A network address of this test's own, so the per-address limits of other sessions do not meet it.
  const ip = `198.51.100.${nextAddress + randomInt(0, 6)}`;
  nextAddress = nextAddress >= 190 ? 140 : nextAddress + 6;
  await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
});

const ADD = '/api/auth/way/add';
const own = (baseURL: string | undefined) => ({ ...OWN_PAGE, origin: new URL(baseURL!).origin });

test.describe('adding a way with a code', () => {
  test('an email: added masked, the code used up, the full address in no answer', async ({ context, baseURL }) => {
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const to = detailOf('email');
    const code = await plantCode('email', to);

    const response = await context.request.post(ADD, { headers: own(baseURL), data: { way: 'email', to, code } });
    expect(response.status()).toBe(201);
    const text = await response.text();
    expect(text).not.toContain(to);
    expect(text).not.toContain(to.split('@')[0]);
    const body = JSON.parse(text);
    expect(body).toEqual({ ok: true, way: { wayId: expect.any(Number), way: 'email', masked: 'e•••@example.com', createdAt: expect.any(String), lastUsedAt: expect.any(String) } });
    expect(await wayIdsOf(account.accountId)).toHaveLength(2);

    // The same code again: it was used up.
    const again = await context.request.post(ADD, { headers: own(baseURL), data: { way: 'email', to, code } });
    expect(again.status()).toBe(410);
    expect((await again.json()).type).toBe('code_gone');
  });

  test('a number, for an account made by passkey before this step (B29)', async ({ context, baseURL }) => {
    const { account, passkeys } = await passkeyMember(1);
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const to = detailOf('mobile');
    // Written the usual way by a person: 01… without +88.
    const typed = `0${to.slice(4)}`;
    const code = await plantCode('mobile', to);
    const response = await context.request.post(ADD, { headers: own(baseURL), data: { way: 'mobile', to: typed, code } });
    expect(response.status()).toBe(201);
    const body = await response.json();
    expect(body.way).toMatchObject({ way: 'mobile', masked: `01•••••••${to.slice(-2)}` });
    expect(JSON.stringify(body)).not.toContain(typed.slice(2, 9));
    // With a number beside it, the only passkey can now go.
    const removed = await context.request.delete(`/api/auth/passkeys/${passkeys[0]}`, { headers: own(baseURL) });
    expect(removed.status()).toBe(204);
  });

  test('a wrong code says so and adds nothing; the right one still works', async ({ context, baseURL }) => {
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const to = detailOf('email');
    const code = await plantCode('email', to);
    const wrong = await context.request.post(ADD, { headers: own(baseURL), data: { way: 'email', to, code: otherThan(code) } });
    expect(wrong.status()).toBe(422);
    expect(await wrong.json()).toMatchObject({ type: 'wrong_code', triesLeft: 4 });
    expect(await wayIdsOf(account.accountId)).toHaveLength(1);
    // Not six digits: not a try.
    const shape = await context.request.post(ADD, { headers: own(baseURL), data: { way: 'email', to, code: '12ab' } });
    expect(shape.status()).toBe(422);
    expect((await shape.json()).type).toBe('invalid');
    expect((await context.request.post(ADD, { headers: own(baseURL), data: { way: 'email', to, code } })).status()).toBe(201);
  });

  test("another account's address: only the code is spoken of until the right code, then 'sign in with it instead'", async ({ context, baseURL }) => {
    const other = await member();
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const code = await plantCode('email', other.detail);

    // The wrong code is answered exactly as for an address nobody has.
    const nobody = detailOf('email');
    const nobodyCode = await plantCode('email', nobody);
    const wrongTaken = await context.request.post(ADD, { headers: own(baseURL), data: { way: 'email', to: other.detail, code: otherThan(code) } });
    const wrongFree = await context.request.post(ADD, { headers: own(baseURL), data: { way: 'email', to: nobody, code: otherThan(nobodyCode) } });
    expect(wrongTaken.status()).toBe(422);
    expect(await wrongTaken.json()).toEqual(await wrongFree.json());

    const taken = await context.request.post(ADD, { headers: own(baseURL), data: { way: 'email', to: other.detail, code } });
    expect(taken.status()).toBe(409);
    const takenBody = await taken.json();
    expect(takenBody.type).toBe('way_taken');
    expect(JSON.stringify(takenBody)).not.toContain(other.accountId);
    expect(await wayIdsOf(account.accountId)).toHaveLength(1);
    expect(await wayIdsOf(other.accountId)).toHaveLength(1);

    // A refused address (a blocked account's, deleted, B20) is answered the same, after its code.
    const refused = detailOf('email');
    await e2eDb()`insert into app.refused_mark (way, mark, key_version, reason) values ('email', ${markOf('email', refused, e2eContactKeys())}, 1, 'e2e refused')`;
    const refusedCode = await plantCode('email', refused);
    const refusedAnswer = await context.request.post(ADD, { headers: own(baseURL), data: { way: 'email', to: refused, code: refusedCode } });
    expect(refusedAnswer.status()).toBe(409);
    expect(await refusedAnswer.json()).toEqual(takenBody);
  });

  test('its own address again, and more than five ways', async ({ context, baseURL }) => {
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const again = await context.request.post(ADD, { headers: own(baseURL), data: { way: account.way, to: account.detail, code: await plantCode('email', account.detail) } });
    expect(again.status()).toBe(409);
    expect((await again.json()).type).toBe('already_added');

    const keys = e2eContactKeys();
    for (let i = 0; i < 4; i++) {
      const sealed = sealDetail('email', detailOf('email'), keys);
      await e2eDb()`insert into app.account_way (account_id, way, mark, locked, masked) values (${account.accountId}, 'email', ${sealed.mark}, ${sealed.locked}, ${sealed.masked})`;
    }
    const sixth = detailOf('mobile');
    const many = await context.request.post(ADD, { headers: own(baseURL), data: { way: 'mobile', to: sixth, code: await plantCode('mobile', sixth) } });
    expect(many.status()).toBe(409);
    expect((await many.json()).type).toBe('too_many_ways');
    expect(await wayIdsOf(account.accountId)).toHaveLength(5);
  });

  test('signed out, blocked, a bad body, another site: refused, the code kept', async ({ context, baseURL }) => {
    const to = detailOf('email');
    const code = await plantCode('email', to);
    const signedOut = await context.request.post(ADD, { headers: own(baseURL), data: { way: 'email', to, code } });
    expect(signedOut.status()).toBe(401);

    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    for (const data of [{}, { way: 'facebook', to: '1234567890', code }, { way: 'email', to, code, accountId: 'x' }, { way: 'email', to }]) {
      expect((await context.request.post(ADD, { headers: own(baseURL), data })).status(), JSON.stringify(data)).toBe(400);
    }
    for (const headers of [{}, { origin: 'https://elsewhere.example.com' }, { 'sec-fetch-site': 'cross-site' }] as Record<string, string>[]) {
      expect((await context.request.post(ADD, { headers, data: { way: 'email', to, code } })).status(), JSON.stringify(headers)).toBe(403);
    }
    await e2eDb()`update app.account set blocked_at = now(), block_reason = 'e2e block' where account_id = ${account.accountId}`;
    const blocked = await context.request.post(ADD, { headers: own(baseURL), data: { way: 'email', to, code } });
    expect(blocked.status()).toBe(403);
    expect((await blocked.json()).type).toBe('blocked');
    await e2eDb()`update app.account set blocked_at = null, block_reason = null where account_id = ${account.accountId}`;
    // None of those used the code up.
    expect((await context.request.post(ADD, { headers: own(baseURL), data: { way: 'email', to, code } })).status()).toBe(201);
  });
});

test.describe('removing a way, and the last way', () => {
  test('a way goes while another is left; the last way stays', async ({ context, baseURL }) => {
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const to = detailOf('mobile');
    expect((await context.request.post(ADD, { headers: own(baseURL), data: { way: 'mobile', to, code: await plantCode('mobile', to) } })).status()).toBe(201);
    const [first, second] = await wayIdsOf(account.accountId);

    expect((await context.request.delete(`/api/auth/way/${first}`, { headers: own(baseURL) })).status()).toBe(204);
    const last = await context.request.delete(`/api/auth/way/${second}`, { headers: own(baseURL) });
    expect(last.status()).toBe(409);
    expect((await last.json()).type).toBe('last_way');
    expect(await wayIdsOf(account.accountId)).toEqual([second]);
  });

  test("another account's way, a way that does not exist, a bad id: not found", async ({ context, baseURL }) => {
    const other = await member();
    const account = await member();
    await addPasskeys(account.accountId, 1);
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const [theirs] = await wayIdsOf(other.accountId);
    for (const id of [String(theirs), '999999999999', '0', '-1', 'abc', '1.5']) {
      expect((await context.request.delete(`/api/auth/way/${id}`, { headers: own(baseURL) })).status(), id).toBe(404);
    }
    expect(await wayIdsOf(other.accountId)).toEqual([theirs]);
  });

  test('signed out, blocked, another site: refused', async ({ context, baseURL }) => {
    const account = await member();
    await addPasskeys(account.accountId, 1);
    const [wayId] = await wayIdsOf(account.accountId);
    expect((await context.request.delete(`/api/auth/way/${wayId}`, { headers: own(baseURL) })).status()).toBe(401);
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    expect((await context.request.delete(`/api/auth/way/${wayId}`, { headers: { 'sec-fetch-site': 'cross-site' } })).status()).toBe(403);
    await e2eDb()`update app.account set blocked_at = now(), block_reason = 'e2e block' where account_id = ${account.accountId}`;
    const blocked = await context.request.delete(`/api/auth/way/${wayId}`, { headers: own(baseURL) });
    expect(blocked.status()).toBe(403);
    expect((await blocked.json()).type).toBe('blocked');
    expect(await wayIdsOf(account.accountId)).toEqual([wayId]);
  });

  test('passkeys and ways are counted together', async ({ context, baseURL }) => {
    // One passkey, no way: it stays, as before this step.
    const one = await passkeyMember(1);
    await context.addCookies([{ ...one.account.cookie, url: baseURL! }]);
    const stays = await context.request.delete(`/api/auth/passkeys/${one.passkeys[0]}`, { headers: own(baseURL) });
    expect(stays.status()).toBe(409);
    expect((await stays.json()).type).toBe('last_passkey');

    // Two passkeys, no way: one goes, then the other is the last. (A new dm_session replaces the
    // old one; clearing the cookies would drop the preview gate's too.)
    const two = await passkeyMember(2);
    await context.addCookies([{ ...two.account.cookie, url: baseURL! }]);
    expect((await context.request.delete(`/api/auth/passkeys/${two.passkeys[0]}`, { headers: own(baseURL) })).status()).toBe(204);
    expect((await context.request.delete(`/api/auth/passkeys/${two.passkeys[1]}`, { headers: own(baseURL) })).status()).toBe(409);

    // One passkey beside one way: the passkey can go, and then the way is the last.
    const mixed = await member();
    const [credential] = await addPasskeys(mixed.accountId, 1);
    const [wayId] = await wayIdsOf(mixed.accountId);
    await context.addCookies([{ ...mixed.cookie, url: baseURL! }]);
    expect((await context.request.delete(`/api/auth/passkeys/${credential}`, { headers: own(baseURL) })).status()).toBe(204);
    const lastWay = await context.request.delete(`/api/auth/way/${wayId}`, { headers: own(baseURL) });
    expect(lastWay.status()).toBe(409);
    expect((await lastWay.json()).type).toBe('last_way');
  });
});

test.describe('review of part a: a blocked passkey, limits per account', () => {
  test('a blocked account cannot remove a passkey either (403 blocked), and keeps it', async ({ context, baseURL }) => {
    const { account, passkeys } = await passkeyMember(2);
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    await e2eDb()`update app.account set blocked_at = now(), block_reason = 'e2e block' where account_id = ${account.accountId}`;
    const blocked = await context.request.delete(`/api/auth/passkeys/${passkeys[0]}`, { headers: own(baseURL) });
    expect(blocked.status()).toBe(403);
    expect((await blocked.json()).type).toBe('blocked');
    const [{ n }] = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.passkey where account_id = ${account.accountId}`;
    expect(n).toBe(2);
  });

  // Each try from another network address (this card's own, 203.0.113.80–99), so only the
  // account's own count can stop the last one.
  const from = (baseURL: string | undefined, i: number) => {
    const ip = `203.0.113.${80 + (i % 20)}`;
    return { ...own(baseURL), 'x-real-ip': ip, 'x-forwarded-for': ip };
  };

  test(`adding a way: at most ${20} tries an hour per account, whatever the network address`, async ({ context, baseURL }) => {
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const to = detailOf('email');
    for (let i = 0; i < 20; i++) {
      // No code was asked for: each try is answered about the code, and counted.
      const response = await context.request.post(ADD, { headers: from(baseURL, i), data: { way: 'email', to, code: '123456' } });
      expect(response.status(), `try ${i + 1}`).toBe(410);
    }
    const stopped = await context.request.post(ADD, { headers: from(baseURL, 20), data: { way: 'email', to, code: '123456' } });
    expect(stopped.status()).toBe(429);
    expect((await stopped.json()).type).toBe('rate_limited');
    // Another account from the same address is not held back by it.
    const other = await member();
    await context.addCookies([{ ...other.cookie, url: baseURL! }]);
    expect((await context.request.post(ADD, { headers: from(baseURL, 20), data: { way: 'email', to, code: '123456' } })).status()).toBe(410);
  });

  test(`removing a way: the same count per account`, async ({ context, baseURL }) => {
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    for (let i = 0; i < 20; i++) {
      const response = await context.request.delete('/api/auth/way/999999999999', { headers: from(baseURL, i) });
      expect(response.status(), `try ${i + 1}`).toBe(404);
    }
    const stopped = await context.request.delete('/api/auth/way/999999999999', { headers: from(baseURL, 20) });
    expect(stopped.status()).toBe(429);
    expect((await stopped.json()).type).toBe('rate_limited');
  });
});

test.describe('the public name on the account address (B13)', () => {
  test('a name that claims to be DeshMap is refused; an ordinary one is kept', async ({ context, baseURL }) => {
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    for (const displayName of ['DeshMap', 'দেশম্যাপ', 'DeshMap AI', 'Moderator', 'desh map']) {
      const response = await context.request.patch('/api/auth/account', { headers: own(baseURL), data: { displayName } });
      expect(response.status(), displayName).toBe(422);
      expect((await response.json()).type, displayName).toBe('name_reserved');
    }
    const short = await context.request.patch('/api/auth/account', { headers: own(baseURL), data: { displayName: 'x' } });
    expect((await short.json()).type).toBe('name_too_short');
    const kept = await context.request.patch('/api/auth/account', { headers: own(baseURL), data: { displayName: 'e2e রহিম উদ্দিন' } });
    expect(kept.status()).toBe(200);
    expect(await kept.json()).toEqual({ ok: true, displayName: 'e2e রহিম উদ্দিন' });
  });
});
