// Contact ways in deshmap_test (src/test/db.ts): the stores of network step 2 (docs/specs/
// network-2-sign-up, B18, B21). Every detail here is made up at random, under a key made at random.

import { randomBytes, randomInt } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import type { Sql } from '../db';
import { addPasskey, type NewPasskey } from './accounts';
import { contactKeys, markOf, normaliseMobile, sealDetail, unlock, type Way } from './contact';
import { MAX_WAYS, accountByMark, addWay, createAccountByWay, isRefusedMark, removeWay, waysOf } from './ways';

const db = testSql() as unknown as Sql;
const keys = contactKeys(randomBytes(32).toString('hex'));
const accounts: string[] = [];
const refused: string[] = [];

const tag = () => randomBytes(6).toString('hex');
const email = () => `e2e-${tag()}@example.com`;
const mobile = () => normaliseMobile(`01${randomInt(3, 10)}${String(randomInt(0, 1e8)).padStart(8, '0')}`)!;
const facebookId = () => String(randomInt(1e9, 2 ** 47));
const name = () => `e2e ways ${tag()}`;

async function made(way: Way, detail: string): Promise<string> {
  const result = await createAccountByWay({ displayName: name(), way: sealDetail(way, detail, keys) }, db);
  if (!result.ok) throw new Error(`could not make the account: ${result.reason}`);
  accounts.push(result.accountId);
  return result.accountId;
}

const passkey = (): NewPasskey => ({
  credentialId: `test-ways-${tag()}-${tag()}`,
  publicKey: new Uint8Array([1, 2, 3]),
  counter: 0,
  transports: ['internal'],
  deviceType: 'multiDevice',
  backedUp: true,
  aaguid: null,
});

afterAll(async () => {
  await db`delete from app.account where account_id = any(${accounts})`;
  await db`delete from app.refused_mark where mark = any(${refused})`;
  await db.end({ timeout: 5 });
});

describe('making an account by a way', () => {
  it('makes the account, its way and a passkey handle, and finds it again by the mark', async () => {
    const detail = email();
    const accountId = await made('email', detail);
    const [account] = await db<{ made_by: string; webauthn_user_id: string; here_on: boolean; area_place_id: string | null }[]>`
      select made_by, webauthn_user_id, here_on, area_place_id from app.account where account_id = ${accountId}`;
    expect(account.made_by).toBe('email');
    expect(account.webauthn_user_id).toMatch(/^[A-Za-z0-9_-]{16,86}$/);
    expect(account.here_on).toBe(false);
    expect(account.area_place_id).toBeNull();

    const ways = await waysOf(accountId, db);
    expect(ways).toHaveLength(1);
    expect(ways[0]).toMatchObject({ way: 'email', masked: `e•••@example.com` });
    expect(JSON.stringify(ways)).not.toContain(detail);

    const found = await accountByMark('email', markOf('email', detail, keys), db);
    expect(found).toMatchObject({ accountId, wayId: ways[0].wayId, blocked: false });
    expect(await accountByMark('email', markOf('email', email(), keys), db)).toBeNull();
    // The same detail by another way is another mark.
    expect(await accountByMark('mobile', markOf('email', detail, keys), db)).toBeNull();
  });

  it('refuses a way another account already has, and makes no account then', async () => {
    const detail = mobile();
    await made('mobile', detail);
    const before = (await db<{ n: number }[]>`select count(*)::int as n from app.account`)[0].n;
    const again = await createAccountByWay({ displayName: name(), way: sealDetail('mobile', detail, keys) }, db);
    expect(again).toEqual({ ok: false, reason: 'way_taken' });
    expect((await db<{ n: number }[]>`select count(*)::int as n from app.account`)[0].n).toBeLessThanOrEqual(before);
  });

  it('works inside a caller’s transaction: a taken way undoes only its own part', async () => {
    const taken = email();
    await made('email', taken);
    const fresh = email();
    const answers = await db.begin(async (txn) => {
      const tx = txn as unknown as Sql;
      const refusedOne = await createAccountByWay({ displayName: name(), way: sealDetail('email', taken, keys) }, tx);
      const madeOne = await createAccountByWay({ displayName: name(), way: sealDetail('email', fresh, keys) }, tx);
      return [refusedOne, madeOne];
    });
    expect(answers[0]).toEqual({ ok: false, reason: 'way_taken' });
    expect(answers[1]).toMatchObject({ ok: true });
    if (answers[1].ok) accounts.push(answers[1].accountId);
    expect(await accountByMark('email', markOf('email', fresh, keys), db)).not.toBeNull();
  });

  it('refuses a refused mark, and makes no account then', async () => {
    const detail = facebookId();
    const mark = markOf('facebook', detail, keys);
    refused.push(mark);
    expect(await isRefusedMark('facebook', mark, db)).toBe(false);
    await db`insert into app.refused_mark (way, mark, key_version, reason) values ('facebook', ${mark}, ${keys.version}, 'test')`;
    expect(await isRefusedMark('facebook', mark, db)).toBe(true);
    expect(await isRefusedMark('email', mark, db)).toBe(false);
    expect(await createAccountByWay({ displayName: name(), way: sealDetail('facebook', detail, keys) }, db)).toEqual({ ok: false, reason: 'refused' });
    expect(await accountByMark('facebook', mark, db)).toBeNull();
  });
});

describe('what DeshMap keeps (B21)', () => {
  // Searches every text and bytea column of the step's tables, and of app.account, for each
  // detail and its telling parts, as text and as bytes.
  const TABLES = ['account', 'account_way', 'member_position', 'login_code', 'refused_mark', 'send_count'];

  // A Buffer is looked for in the bytea columns only.
  async function columnsHolding(needle: string | Buffer): Promise<string[]> {
    const columns = await db<{ table_name: string; column_name: string; data_type: string }[]>`
      select table_name, column_name, data_type from information_schema.columns
       where table_schema = 'app' and table_name = any(${TABLES}) and data_type in ('text', 'character varying', 'character', 'bytea', 'jsonb', 'json')`;
    const hits: string[] = [];
    for (const c of columns) {
      if (Buffer.isBuffer(needle) && c.data_type !== 'bytea') continue;
      const id = db(`${c.table_name}`);
      const col = db(`${c.column_name}`);
      const [row] =
        c.data_type === 'bytea'
          ? await db<{ n: number }[]>`select count(*)::int as n from app.${id} where position(${Buffer.from(needle)}::bytea in ${col}) > 0`
          : await db<{ n: number }[]>`select count(*)::int as n from app.${id} where ${col}::text ilike ${'%' + String(needle) + '%'}`;
      if (row.n > 0) hits.push(`${c.table_name}.${c.column_name}`);
    }
    return hits;
  }

  it('no column holds a detail in clear', async () => {
    const e = email();
    const m = mobile();
    const f = facebookId();
    const first = await made('email', e);
    expect(await addWay(first, sealDetail('mobile', m, keys), db)).toMatchObject({ ok: true });
    expect(await addWay(first, sealDetail('facebook', f, keys), db)).toMatchObject({ ok: true });
    const tables = await db<{ table_name: string }[]>`select table_name from information_schema.tables where table_schema = 'app' and table_name = any(${TABLES})`;
    expect(tables.map((t) => t.table_name).sort()).toEqual([...TABLES].sort());

    // The search finds what is there: the mask, as text, and a mark, as the column holds it.
    expect(await columnsHolding(`${e[0]}•••@example.com`)).toContain('account_way.masked');
    expect(await columnsHolding(markOf('mobile', m, keys))).toEqual(['account_way.mark']);
    const [{ locked }] = await db<{ locked: Buffer }[]>`select locked from app.account_way where account_id = ${first} and way = 'email'`;
    expect(await columnsHolding(locked.subarray(1, 13))).toEqual(['account_way.locked']);

    const local = e.slice(0, e.indexOf('@'));
    for (const needle of [e, local, local.slice(4), m, m.slice(3), m.slice(4), `0${m.slice(4)}`, m.slice(-8), f]) {
      expect(await columnsHolding(needle), needle).toEqual([]);
    }
  });

  it('the locked column unlocks to the detail', async () => {
    const e = email();
    const m = mobile();
    const accountId = await made('email', e);
    await addWay(accountId, sealDetail('mobile', m, keys), db);
    const rows = await db<{ way: Way; locked: Buffer; mark: string }[]>`select way, locked, mark from app.account_way where account_id = ${accountId} order by way_id`;
    expect(rows.map((r) => unlock(r.way, r.locked, keys))).toEqual([e, m]);
    expect(rows[0].locked[0]).toBe(keys.version);
    expect(rows.map((r) => r.mark)).toEqual([markOf('email', e, keys), markOf('mobile', m, keys)]);
  });

  it('the database refuses a clear value where a locked one belongs', async () => {
    const accountId = await made('email', email());
    await expect(db`insert into app.account_way (account_id, way, mark, locked, masked) values (${accountId}, 'email', ${'x'.repeat(43)}, ${Buffer.alloc(10)}, null)`).rejects.toThrow();
  });
});

describe('adding and removing ways (B18)', () => {
  it('adds up to MAX_WAYS, refuses one taken by another account, and says when it is already this one', async () => {
    const e = email();
    const accountId = await made('email', e);
    expect(await addWay(accountId, sealDetail('email', e, keys), db)).toEqual({ ok: false, reason: 'already_added' });
    const otherDetail = mobile();
    await made('mobile', otherDetail);
    expect(await addWay(accountId, sealDetail('mobile', otherDetail, keys), db)).toEqual({ ok: false, reason: 'way_taken' });
    for (let i = 1; i < MAX_WAYS; i++) expect(await addWay(accountId, sealDetail('email', email(), keys), db)).toMatchObject({ ok: true });
    expect(await waysOf(accountId, db)).toHaveLength(MAX_WAYS);
    expect(await addWay(accountId, sealDetail('email', email(), keys), db)).toEqual({ ok: false, reason: 'too_many' });
  });

  it('refuses a refused mark', async () => {
    const accountId = await made('email', email());
    const detail = mobile();
    const mark = markOf('mobile', detail, keys);
    refused.push(mark);
    await db`insert into app.refused_mark (way, mark, key_version, reason) values ('mobile', ${mark}, ${keys.version}, 'test')`;
    expect(await addWay(accountId, sealDetail('mobile', detail, keys), db)).toEqual({ ok: false, reason: 'refused' });
  });

  it('keeps the last way, counting passkeys too', async () => {
    const accountId = await made('email', email());
    const [only] = await waysOf(accountId, db);
    expect(await removeWay(accountId, only.wayId, db)).toBe('last');
    await addPasskey(accountId, passkey(), db);
    expect(await removeWay(accountId, only.wayId, db)).toBe('removed');
    expect(await waysOf(accountId, db)).toEqual([]);
    expect(await removeWay(accountId, only.wayId, db)).toBe('not_found');
  });

  it('never removes another account’s way', async () => {
    const a = await made('email', email());
    const b = await made('email', email());
    await addWay(b, sealDetail('mobile', mobile(), keys), db);
    const [wayOfB] = await waysOf(b, db);
    expect(await removeWay(a, wayOfB.wayId, db)).toBe('not_found');
    expect(await waysOf(b, db)).toHaveLength(2);
  });

  it('counts under a lock: two removals at once leave one way', async () => {
    const accountId = await made('email', email());
    await addWay(accountId, sealDetail('mobile', mobile(), keys), db);
    const [x, y] = await waysOf(accountId, db);
    const answers = await Promise.all([removeWay(accountId, x.wayId, db), removeWay(accountId, y.wayId, db)]);
    expect(answers.sort()).toEqual(['last', 'removed']);
    expect(await waysOf(accountId, db)).toHaveLength(1);
  });

  it('a blocked account can neither add nor remove a way', async () => {
    const accountId = await made('email', email());
    await addWay(accountId, sealDetail('mobile', mobile(), keys), db);
    await db`update app.account set blocked_at = now(), block_reason = 'test' where account_id = ${accountId}`;
    expect(await addWay(accountId, sealDetail('email', email(), keys), db)).toEqual({ ok: false, reason: 'blocked' });
    const [first] = await waysOf(accountId, db);
    expect(await removeWay(accountId, first.wayId, db)).toBe('blocked');
    const [{ mark }] = await db<{ mark: string }[]>`select mark from app.account_way where way_id = ${first.wayId}`;
    // Sign-in still finds it, and says it is blocked: the route decides what a blocked member may do.
    expect(await accountByMark(first.way, mark, db)).toMatchObject({ accountId, blocked: true });
  });
});
