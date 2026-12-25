// How a way was proved, in deshmap_test (src/test/db.ts): network step 2, card C16 A1 (review M1),
// migration 162. Inside the private preview the `screen` sender shows the code on the screen, so a
// way it proved says nothing about who holds the address; the first code a real sender carries to
// that address takes the way back. Every address is made up at random, under a key made at random;
// the senders are the test's own settings, nothing is sent.

import { randomBytes, randomInt } from 'node:crypto';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { testSql } from '../../test/db';
import type { Sql } from '../db';
import { createIdentity } from '../identity';
import { addPasskey, type NewPasskey } from './accounts';
import { CODE_TTL_SEC, checkCode, codeHash, newCode, requestCode } from './code';
import { contactKeys, markOf, normaliseMobile, sealDetail, type Way } from './contact';
import { storePosition } from './position';
import { createSessionRow } from './session';
import { accountByMark, addWay, createAccountByWay, settleProof, takeBackWay, waysOf } from './ways';

const db = testSql() as unknown as Sql;
const contactKey = randomBytes(32).toString('hex');
const keys = contactKeys(contactKey);
const accounts: string[] = [];
const identities: string[] = [];
const marks: string[] = [];
const days: string[] = [];

const tag = () => randomBytes(6).toString('hex');
const email = () => `e2e-${tag()}@example.com`;
const mobile = () => normaliseMobile(`01${randomInt(3, 10)}${String(randomInt(0, 1e8)).padStart(8, '0')}`)!;
const PLACE = 'U-9000000162';

const passkey = (): NewPasskey => ({
  credentialId: `test-proved-${tag()}-${tag()}`,
  publicKey: new Uint8Array([1, 2, 3]),
  counter: 0,
  transports: ['internal'],
  deviceType: 'multiDevice',
  backedUp: true,
  aaguid: null,
});

/** An account whose first way was proved by `provedBy` (undefined: made before migration 162). */
async function accountBy(way: Way, detail: string, provedBy?: string): Promise<{ accountId: string; mark: string }> {
  const sealed = sealDetail(way, detail, keys);
  const made = await createAccountByWay({ displayName: `e2e proved ${tag()}`, way: { ...sealed, provedBy } }, db);
  if (!made.ok) throw new Error(made.reason);
  accounts.push(made.accountId);
  return { accountId: made.accountId, mark: sealed.mark };
}

const provedOf = async (way: Way, mark: string) =>
  (await db<{ proved_by: string | null }[]>`select proved_by from app.account_way where way = ${way} and mark = ${mark}`)[0]?.proved_by;

/** A signed-in device, a stored position and "Keep my area where I am" on with its place followed `auto`. */
async function inUse(accountId: string): Promise<void> {
  const identity = (await createIdentity(db)).identityId;
  identities.push(identity);
  await createSessionRow(accountId, identity, db);
  await createSessionRow(accountId, null, db);
  await storePosition(accountId, { lat: 23.5, lng: 90.25, accuracy: 20, at: Date.now() }, { db, keys });
  await db`update app.account set here_on = true, here_place_id = ${PLACE}, here_set_at = now() where account_id = ${accountId}`;
  await db`insert into app.follow (identity_id, kind, target_id, account_id, auto) values (${identity}, 'place', ${PLACE}, ${accountId}, true)`;
}

async function stateOf(accountId: string) {
  const [row] = await db<{ sessions: number; position: number; here_on: boolean; here_place_id: string | null; auto: number; ways: number; account: number }[]>`
    select (select count(*)::int from app.session where account_id = ${accountId}) as sessions,
           (select count(*)::int from app.member_position where account_id = ${accountId}) as position,
           coalesce((select here_on from app.account where account_id = ${accountId}), false) as here_on,
           (select here_place_id from app.account where account_id = ${accountId}) as here_place_id,
           (select count(*)::int from app.follow where account_id = ${accountId} and auto) as auto,
           (select count(*)::int from app.account_way where account_id = ${accountId}) as ways,
           (select count(*)::int from app.account where account_id = ${accountId}) as account`;
  return row;
}

/** A code for `to` as requestCode leaves it for `transport`, written straight (no sender, no limits). */
async function plantCode(way: Exclude<Way, 'facebook'>, to: string, transport: string): Promise<string> {
  const code = newCode();
  const mark = markOf(way, to, keys);
  marks.push(mark);
  await db`insert into app.login_code (way, mark, code_hash, tries, created_at, expires_at)
           values (${way}, ${mark}, ${codeHash(mark, code, keys, transport)}, 0, now(), now() + make_interval(secs => ${CODE_TTL_SEC}))
           on conflict (way, mark) do update set code_hash = excluded.code_hash, tries = 0, created_at = now(), expires_at = excluded.expires_at`;
  return code;
}

const env = (sms: string, mail = 'file') => ({ DESHMAP_CONTACT_KEY: contactKey, DESHMAP_SMS_TRANSPORT: sms, DESHMAP_EMAIL_TRANSPORT: mail, DESHMAP_PREVIEW_KEY: 'a preview key' });

afterAll(async () => {
  await db`delete from app.account where account_id = any(${accounts})`;
  await db`delete from app.identity where identity_id = any(${identities})`;
  await db`delete from app.login_code where mark = any(${marks})`;
  await db`delete from app.send_count where day = any(${days}::date[]) and transport = 'screen'`;
  await db.end({ timeout: 5 });
});

describe('every way says what proved it', () => {
  it('the join, an added way and Facebook write it; a way made without it says nothing', async () => {
    const first = await accountBy('mobile', mobile(), 'alphasms');
    expect(await provedOf('mobile', first.mark)).toBe('alphasms');
    const mail = sealDetail('email', email(), keys);
    expect(await addWay(first.accountId, { ...mail, provedBy: 'postmark' }, db)).toMatchObject({ ok: true });
    expect(await provedOf('email', mail.mark)).toBe('postmark');
    const fb = sealDetail('facebook', String(randomInt(1e9, 2 ** 47)), keys);
    expect(await addWay(first.accountId, { ...fb, provedBy: 'facebook' }, db)).toMatchObject({ ok: true });
    expect(await provedOf('facebook', fb.mark)).toBe('facebook');
    const old = await accountBy('email', email());
    expect(await provedOf('email', old.mark)).toBeNull();
    expect(await accountByMark('mobile', first.mark, db)).toMatchObject({ accountId: first.accountId, provedBy: 'alphasms' });
  });

  it('a right code says which sender carried it, and a code the screen showed is no texted code', async () => {
    const number = mobile();
    const texted = await plantCode('mobile', number, 'alphasms');
    expect(await checkCode('mobile', number, texted, { db, keys, env: env('alphasms') })).toMatchObject({ ok: true, transport: 'alphasms' });

    // Shown on the screen, then the server is switched to a real sender before it is typed.
    const other = mobile();
    marks.push(markOf('mobile', other, keys));
    // On a made-up day long ago, so the day's count it adds to is this test's own (removed after).
    const now = new Date(Date.UTC(2003, 0, 1) + randomInt(0, 3000) * 86_400_000 + 2 * 3600_000);
    days.push(new Date(now.getTime() + 6 * 3600_000).toISOString().slice(0, 10));
    const shown = await requestCode('mobile', other, { db, keys, now, env: env('screen') });
    if (!shown.ok || !shown.shown) throw new Error('no code shown');
    const soon = new Date(now.getTime() + 5_000);
    expect(await checkCode('mobile', other, shown.shown, { db, keys, now: soon, env: env('alphasms') })).toMatchObject({ ok: false, why: 'wrong_code' });
    expect(await checkCode('mobile', other, shown.shown, { db, keys, now: soon, env: env('screen') })).toMatchObject({ ok: true, transport: 'screen' });
  });

  it('a way that is not set up any more checks no code and counts no try', async () => {
    const number = mobile();
    const code = await plantCode('mobile', number, 'screen');
    expect(await checkCode('mobile', number, code, { db, keys, env: { DESHMAP_CONTACT_KEY: contactKey } })).toEqual({ ok: false, why: 'not_set_up' });
    expect(await checkCode('mobile', number, code, { db, keys, env: env('screen') })).toMatchObject({ ok: true });
  });
});

describe('a real code for an address someone only claimed (code/check)', () => {
  it('takes the way back: sessions end, and an account left with no way keeps no position and no "keep"', async () => {
    const number = mobile();
    const squat = await accountBy('mobile', number, 'screen');
    await inUse(squat.accountId);
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    let lines: string[];
    try {
      expect(await settleProof('mobile', squat.mark, 'alphasms', db)).toEqual({ kind: 'new' });
      lines = info.mock.calls.map((c) => c.join(' '));
    } finally {
      info.mockRestore();
    }
    expect(await stateOf(squat.accountId)).toEqual({ sessions: 0, position: 0, here_on: false, here_place_id: null, auto: 0, ways: 0, account: 1 });
    expect(await accountByMark('mobile', squat.mark, db)).toBeNull();
    // One line for the audit log, without the number or its mark.
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/taken back/);
    expect(lines[0]).not.toContain(squat.mark);
    expect(lines[0]).not.toContain(number.slice(-8));
  });

  it('answers exactly as for an address nobody holds', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      const held = await accountBy('email', email(), 'file');
      const nobody = sealDetail('email', email(), keys);
      expect(await settleProof('email', held.mark, 'postmark', db)).toEqual(await settleProof('email', nobody.mark, 'postmark', db));
    } finally {
      info.mockRestore();
    }
  });

  it('an account left with another way or a passkey keeps its position and "keep"; its sessions end all the same', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      const withWay = await accountBy('mobile', mobile(), 'screen');
      expect(await addWay(withWay.accountId, { ...sealDetail('email', email(), keys), provedBy: 'postmark' }, db)).toMatchObject({ ok: true });
      await inUse(withWay.accountId);
      expect(await settleProof('mobile', withWay.mark, 'alphasms', db)).toEqual({ kind: 'new' });
      expect(await stateOf(withWay.accountId)).toEqual({ sessions: 0, position: 1, here_on: true, here_place_id: PLACE, auto: 1, ways: 1, account: 1 });

      const withKey = await accountBy('mobile', mobile(), 'screen');
      await addPasskey(withKey.accountId, passkey(), db);
      await inUse(withKey.accountId);
      expect(await settleProof('mobile', withKey.mark, 'alphasms', db)).toEqual({ kind: 'new' });
      expect(await stateOf(withKey.accountId)).toMatchObject({ sessions: 0, position: 1, here_on: true, ways: 0 });
    } finally {
      info.mockRestore();
    }
  });

  it('a way made before migration 162 (nothing recorded) or by the file sender is taken back too', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      const old = await accountBy('mobile', mobile());
      expect(await settleProof('mobile', old.mark, 'alphasms', db)).toEqual({ kind: 'new' });
      const filed = await accountBy('email', email(), 'file');
      expect(await settleProof('email', filed.mark, 'postmark', db)).toEqual({ kind: 'new' });
    } finally {
      info.mockRestore();
    }
  });

  it('a screen code for a claimed way, a real code for a real way, and Facebook sign in as before and change nothing', async () => {
    const shown = await accountBy('mobile', mobile(), 'screen');
    expect(await settleProof('mobile', shown.mark, 'screen', db)).toMatchObject({ kind: 'member', accountId: shown.accountId });
    expect(await provedOf('mobile', shown.mark)).toBe('screen');

    const real = await accountBy('mobile', mobile(), 'alphasms');
    expect(await settleProof('mobile', real.mark, 'alphasms', db)).toMatchObject({ kind: 'member', accountId: real.accountId });
    // A code that only claims never signs in to a way really proved (fix round): the route answers
    // it as a code that is gone.
    expect(await settleProof('mobile', real.mark, 'screen', db)).toEqual({ kind: 'weaker' });
    expect(await settleProof('mobile', real.mark, 'file', db)).toEqual({ kind: 'weaker' });
    expect(await provedOf('mobile', real.mark)).toBe('alphasms');

    // A Facebook way made before migration 162: Facebook proved it, and it stays.
    const fb = await accountBy('facebook', String(randomInt(1e9, 2 ** 47)));
    expect(await settleProof('facebook', fb.mark, 'facebook', db)).toMatchObject({ kind: 'member', accountId: fb.accountId });
    expect(await provedOf('facebook', fb.mark)).toBeNull();
  });
});

describe('a real code for an address someone only claimed (way/add)', () => {
  it("the same account's own screen-proved way is upgraded, not refused as already added", async () => {
    const number = mobile();
    const mine = await accountBy('mobile', number, 'screen');
    const [way] = await waysOf(mine.accountId, db);
    const again = sealDetail('mobile', number, keys);
    // A second right code by the screen leaves it as it is.
    expect(await addWay(mine.accountId, { ...again, provedBy: 'screen' }, db)).toEqual({ ok: false, reason: 'already_added' });
    expect(await provedOf('mobile', mine.mark)).toBe('screen');
    // A texted code upgrades it, in place.
    expect(await addWay(mine.accountId, { ...again, provedBy: 'alphasms' }, db)).toEqual({ ok: true, wayId: way.wayId });
    expect(await provedOf('mobile', mine.mark)).toBe('alphasms');
    expect(await waysOf(mine.accountId, db)).toHaveLength(1);
    // And now it is real: another texted code is "already added" again.
    expect(await addWay(mine.accountId, { ...again, provedBy: 'alphasms' }, db)).toEqual({ ok: false, reason: 'already_added' });
  });

  it("another account's claimed way is taken back first, then added to the member who proved it", async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      const number = mobile();
      const squat = await accountBy('mobile', number, 'screen');
      await inUse(squat.accountId);
      const member = await accountBy('email', email(), 'postmark');
      // The holder itself is never taken from (that is the upgrade above).
      expect(await takeBackWay('mobile', squat.mark, 'alphasms', { keepAccount: squat.accountId }, db)).toBe(false);
      expect(await takeBackWay('mobile', squat.mark, 'screen', { keepAccount: member.accountId }, db)).toBe(false);
      expect(await takeBackWay('mobile', squat.mark, 'alphasms', { keepAccount: member.accountId }, db)).toBe(true);
      expect(await addWay(member.accountId, { ...sealDetail('mobile', number, keys), provedBy: 'alphasms' }, db)).toMatchObject({ ok: true });
      expect(await accountByMark('mobile', squat.mark, db)).toMatchObject({ accountId: member.accountId, provedBy: 'alphasms' });
      expect(await stateOf(squat.accountId)).toMatchObject({ sessions: 0, position: 0, here_on: false, ways: 0 });
    } finally {
      info.mockRestore();
    }
  });
});
