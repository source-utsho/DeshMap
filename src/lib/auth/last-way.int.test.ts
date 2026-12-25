// "The last way" (docs/specs/network-2-sign-up PLAN §2 o, SPEC B18) and adding a way after a code
// (B18, B29), in deshmap_test (src/test/db.ts). One rule over passkeys and contact ways: a passkey
// or a way goes only while passkeys + ways is at least 2, counted with the account row locked, so
// removing a passkey and removing a way at the same moment can never leave an account with none.
// Every detail is made up at random, under a contact key made at random.

import { randomBytes, randomInt } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import { testDatabaseUrl, testSql } from '../../test/db';
import type { Sql } from '../db';
import { addPasskey, createAccount, listPasskeys, removePasskey, type NewPasskey } from './accounts';
import { CODE_TTL_SEC, checkCode, codeHash, newCode } from './code';
import { contactKeys, markOf, normaliseMobile, sealDetail, type Way } from './contact';
import { addWay, createAccountByWay, MAX_WAYS, removeWay, waysOf } from './ways';
import { newWebauthnUserId } from './webauthn';

const db = testSql() as unknown as Sql;
// Parallel removals need connections of their own: the shared client has two.
const wide = postgres(testDatabaseUrl(), { max: 8, onnotice: () => {} }) as unknown as Sql;
const keys = contactKeys(randomBytes(32).toString('hex'));
const accounts: string[] = [];
const marks: string[] = [];

const tag = () => randomBytes(6).toString('hex');
const email = () => `e2e-${tag()}@example.com`;
const mobile = () => normaliseMobile(`01${randomInt(3, 10)}${String(randomInt(0, 1e8)).padStart(8, '0')}`)!;
const passkey = (): NewPasskey => ({
  credentialId: `test-lastway-${tag()}-${tag()}`,
  publicKey: new Uint8Array([1, 2, 3]),
  counter: 0,
  transports: ['internal'],
  deviceType: 'multiDevice',
  backedUp: true,
  aaguid: null,
});

/** An account made by passkey, as before this step (B29): passkeys, no way. */
async function passkeyAccount(n: number): Promise<{ accountId: string; credentials: string[] }> {
  const keysMade = Array.from({ length: n }, passkey);
  const accountId = await createAccount({ displayName: `e2e lastway ${tag()}`, webauthnUserId: newWebauthnUserId(), passkey: keysMade[0] }, db);
  accounts.push(accountId);
  for (const p of keysMade.slice(1)) await addPasskey(accountId, p, db);
  return { accountId, credentials: keysMade.map((p) => p.credentialId) };
}

/** An account made by email (no passkey), with its way's id. */
async function emailAccount(): Promise<{ accountId: string; wayId: number; detail: string }> {
  const detail = email();
  const result = await createAccountByWay({ displayName: `e2e lastway ${tag()}`, way: sealDetail('email', detail, keys) }, db);
  if (!result.ok) throw new Error(result.reason);
  accounts.push(result.accountId);
  return { accountId: result.accountId, wayId: result.wayId, detail };
}

async function addEmail(accountId: string): Promise<number> {
  const result = await addWay(accountId, sealDetail('email', email(), keys), db);
  if (!result.ok) throw new Error(result.reason);
  return result.wayId;
}

async function countOf(accountId: string): Promise<number> {
  return (await listPasskeys(accountId, db)).length + (await waysOf(accountId, db)).length;
}

/** The senders these checks run under (the code's hash is bound to its sender, C16 A1). */
const TRANSPORT = { mobile: 'screen', email: 'file' } as const;
const env = { DESHMAP_SMS_TRANSPORT: TRANSPORT.mobile, DESHMAP_EMAIL_TRANSPORT: TRANSPORT.email };

/** A code for `to` as C2's requestCode leaves it, written straight (no sender, no limits). */
async function plantCode(way: Exclude<Way, 'facebook'>, to: string): Promise<string> {
  const code = newCode();
  const mark = markOf(way, to, keys);
  marks.push(mark);
  await db`insert into app.login_code (way, mark, code_hash, tries, created_at, expires_at)
           values (${way}, ${mark}, ${codeHash(mark, code, keys, TRANSPORT[way])}, 0, now(), now() + make_interval(secs => ${CODE_TTL_SEC}))
           on conflict (way, mark) do update set code_hash = excluded.code_hash, tries = 0, created_at = now(), expires_at = excluded.expires_at`;
  return code;
}

afterAll(async () => {
  await db`delete from app.account where account_id = any(${accounts})`;
  await db`delete from app.login_code where mark = any(${marks})`;
  await wide.end({ timeout: 5 });
  await db.end({ timeout: 5 });
});

describe('removing a passkey counts the ways too', () => {
  it('one passkey and no way: the passkey stays (as before this step)', async () => {
    const { accountId, credentials } = await passkeyAccount(1);
    expect(await removePasskey(accountId, credentials[0], db)).toBe('last');
    expect(await countOf(accountId)).toBe(1);
  });

  it('two passkeys and no way: one goes, the other stays', async () => {
    const { accountId, credentials } = await passkeyAccount(2);
    expect(await removePasskey(accountId, credentials[0], db)).toBe('removed');
    expect(await removePasskey(accountId, credentials[1], db)).toBe('last');
    expect((await listPasskeys(accountId, db)).map((p) => p.credentialId)).toEqual([credentials[1]]);
  });

  it('one passkey and one way: the passkey can go, then the way is the last', async () => {
    const { accountId, credentials } = await passkeyAccount(1);
    const wayId = await addEmail(accountId);
    expect(await removePasskey(accountId, credentials[0], db)).toBe('removed');
    expect(await removeWay(accountId, wayId, db)).toBe('last');
    expect(await countOf(accountId)).toBe(1);
  });

  it('one passkey and one way: the way can go, then the passkey is the last', async () => {
    const { accountId, credentials } = await passkeyAccount(1);
    const wayId = await addEmail(accountId);
    expect(await removeWay(accountId, wayId, db)).toBe('removed');
    expect(await removePasskey(accountId, credentials[0], db)).toBe('last');
    expect(await countOf(accountId)).toBe(1);
  });

  it("another account's passkey is not found", async () => {
    const a = await passkeyAccount(2);
    const b = await passkeyAccount(2);
    expect(await removePasskey(a.accountId, b.credentials[0], db)).toBe('not_found');
    expect(await removePasskey('no-such-account-xxxxxx', a.credentials[0], db)).toBe('not_found');
    expect(await countOf(b.accountId)).toBe(2);
  });

  it('a blocked account keeps its passkeys, as it keeps its ways (PLAN §2 o)', async () => {
    const { accountId, credentials } = await passkeyAccount(2);
    await addEmail(accountId);
    await db`update app.account set blocked_at = now(), block_reason = 'test block' where account_id = ${accountId}`;
    expect(await removePasskey(accountId, credentials[0], db)).toBe('blocked');
    expect(await countOf(accountId)).toBe(3);
    // Another account's passkey is still "not found" for a blocked account: nothing is told about it.
    const other = await passkeyAccount(2);
    expect(await removePasskey(accountId, other.credentials[0], db)).toBe('not_found');
    // With the sign-up switch off the address keeps step 1's behaviour (blocked or not, it removes).
    expect(await removePasskey(accountId, credentials[0], db, { allowBlocked: true })).toBe('removed');
    expect(await countOf(accountId)).toBe(2);
  });
});

describe('at the same moment', () => {
  it('a passkey and the only way removed in parallel: exactly one goes, every time', async () => {
    for (let i = 0; i < 12; i++) {
      const { accountId, credentials } = await passkeyAccount(1);
      const wayId = await addEmail(accountId);
      const results = await Promise.all([removePasskey(accountId, credentials[0], wide), removeWay(accountId, wayId, wide)]);
      expect(results.filter((r) => r === 'removed')).toHaveLength(1);
      expect(results.filter((r) => r === 'last')).toHaveLength(1);
      expect(await countOf(accountId)).toBe(1);
    }
  });

  it('two passkeys removed in parallel, no way: one stays', async () => {
    for (let i = 0; i < 6; i++) {
      const { accountId, credentials } = await passkeyAccount(2);
      const results = await Promise.all(credentials.map((c) => removePasskey(accountId, c, wide)));
      expect(results.sort()).toEqual(['last', 'removed']);
      expect(await countOf(accountId)).toBe(1);
    }
  });

  it('two ways of an account made by email, removed in parallel: one stays', async () => {
    for (let i = 0; i < 6; i++) {
      const { accountId, wayId } = await emailAccount();
      const second = await addEmail(accountId);
      const results = await Promise.all([removeWay(accountId, wayId, wide), removeWay(accountId, second, wide)]);
      expect(results.sort()).toEqual(['last', 'removed']);
      expect(await countOf(accountId)).toBe(1);
    }
  });
});

describe('adding at the same moment', () => {
  it(`several adds at once to an account with MAX_WAYS - 1 ways: exactly one is added`, async () => {
    for (let i = 0; i < 4; i++) {
      const { accountId } = await emailAccount();
      for (let n = 1; n < MAX_WAYS - 1; n++) await addEmail(accountId);
      expect(await waysOf(accountId, db)).toHaveLength(MAX_WAYS - 1);
      const results = await Promise.all(Array.from({ length: 6 }, () => addWay(accountId, sealDetail('email', email(), keys), wide)));
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok).map((r) => !r.ok && r.reason)).toEqual(Array(5).fill('too_many'));
      expect(await waysOf(accountId, db)).toHaveLength(MAX_WAYS);
    }
  });

  it('two accounts add the same address at once: exactly one gets it, the other hears "taken"', async () => {
    for (let i = 0; i < 6; i++) {
      const a = await passkeyAccount(1);
      const b = await passkeyAccount(1);
      const sealed = sealDetail('email', email(), keys);
      const results = await Promise.all([addWay(a.accountId, sealed, wide), addWay(b.accountId, sealed, wide)]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.find((r) => !r.ok)).toEqual({ ok: false, reason: 'way_taken' });
      const [{ n }] = await db<{ n: number }[]>`select count(*)::int as n from app.account_way where mark = ${sealed.mark}`;
      expect(n).toBe(1);
    }
  });

  it('one account adds the same address twice at once: one row, the other hears "already added"', async () => {
    for (let i = 0; i < 6; i++) {
      const { accountId } = await passkeyAccount(1);
      const sealed = sealDetail('mobile', mobile(), keys);
      const results = await Promise.all([addWay(accountId, sealed, wide), addWay(accountId, sealed, wide)]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.find((r) => !r.ok)).toEqual({ ok: false, reason: 'already_added' });
      expect(await waysOf(accountId, db)).toHaveLength(1);
    }
  });
});

describe('adding a way after a right code (the steps of POST /api/auth/way/add)', () => {
  it('an account made by passkey adds a number with a code, and can then drop the passkey (B29)', async () => {
    const { accountId, credentials } = await passkeyAccount(1);
    const number = mobile();
    const code = await plantCode('mobile', number);
    const checked = await checkCode('mobile', number, code, { db, keys, env });
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const added = await addWay(accountId, checked.sealed, db);
    expect(added.ok).toBe(true);
    const ways = await waysOf(accountId, db);
    expect(ways).toEqual([expect.objectContaining({ way: 'mobile', masked: `01•••••••${number.slice(-2)}` })]);
    expect(JSON.stringify(ways)).not.toContain(number.slice(3));
    expect(await removePasskey(accountId, credentials[0], db)).toBe('removed');
  });

  it("another account's address: taken, known only after the right code", async () => {
    const other = await emailAccount();
    const { accountId } = await passkeyAccount(1);
    const code = await plantCode('email', other.detail);
    const wrong = code === '000000' ? '000001' : '000000';
    expect(await checkCode('email', other.detail, wrong, { db, keys, env })).toMatchObject({ ok: false, why: 'wrong_code' });
    const checked = await checkCode('email', other.detail, code, { db, keys, env });
    if (!checked.ok) throw new Error(checked.why);
    expect(await addWay(accountId, checked.sealed, db)).toEqual({ ok: false, reason: 'way_taken' });
    expect(await waysOf(accountId, db)).toEqual([]);
    // The code was used up: a second try with it finds nothing.
    expect(await checkCode('email', other.detail, code, { db, keys, env })).toMatchObject({ ok: false, why: 'code_gone' });
  });
});
