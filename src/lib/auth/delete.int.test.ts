// Deleting an account in deshmap_test (src/test/db.ts): network step 2, B19 and B20, and the table
// of PLAN §2 p row by row. Every detail, position and id here is made up at random, under a contact
// key made at random; the test removes only the rows it made.

import { randomBytes, randomInt } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { storeUpload } from '../contrib/media';
import { createContribution, listForRecords, moderate, setBlocked } from '../contrib/store';
import { makeJpeg } from '../contrib/testing/images';
import { sql as live, type Sql } from '../db';
import { applyFollowOps } from '../follow/store';
import { createIdentity } from '../identity';
import { cleanPosts, seedComment, seedMember, seedPost } from '../posts/testing';
import { addPasskey, type NewPasskey } from './accounts';
import { setHere } from './area';
import { insertChallenge } from './challenge';
import { contactKeys, KEY_VERSION, lock, normaliseMobile, sealDetail, type SealedDetail, type Way } from './contact';
import { deleteAccount } from './delete';
import { storePosition } from './position';
import { createSessionRow } from './session';
import { hashToken } from './tokens';
import { addWay, createAccountByWay, isRefusedMark, removeWay } from './ways';

const db = testSql() as unknown as Sql;
const keys = contactKeys(randomBytes(32).toString('hex'));
const fakeLocate = async () => ({ unionId: 'X-1', upazilaId: 'U-1', districtId: 'D-1' });

const tag = () => randomBytes(6).toString('hex');
const RECORD = `T-c12a${tag()}`;
const PLACE = `UN-c12a${tag()}`;
const ACTOR = `test-c12a-${tag()}`;

// What this file made, for afterAll: never anything found by a pattern another session could match.
const accounts: string[] = [];
const identities: string[] = [];
const marks: string[] = [];
const posts: string[] = [];
let dir: string;

const detailOf: Record<Way, () => string> = {
  email: () => `e2e-${tag()}@example.com`,
  mobile: () => normaliseMobile(`01${randomInt(3, 10)}${String(randomInt(0, 1e8)).padStart(8, '0')}`)!,
  facebook: () => String(randomInt(1e9, 2 ** 47)),
};
const randomPoint = () => ({ lng: 88 + Math.random() * 4, lat: 21 + Math.random() * 4 });

function sealed(way: Way, detail = detailOf[way]()): { detail: string; seal: SealedDetail } {
  const seal = sealDetail(way, detail, keys);
  marks.push(seal.mark);
  return { detail, seal };
}

async function newIdentity(): Promise<string> {
  const id = (await createIdentity(db)).identityId;
  identities.push(id);
  return id;
}

/** An account with an email, a number and a Facebook identity. */
async function member(): Promise<{ accountId: string; ways: Record<Way, { detail: string; seal: SealedDetail }> }> {
  const ways = { email: sealed('email'), mobile: sealed('mobile'), facebook: sealed('facebook') };
  const made = await createAccountByWay({ displayName: `e2e delete ${tag()}`, way: ways.email.seal }, db);
  if (!made.ok) throw new Error(`could not make the account: ${made.reason}`);
  accounts.push(made.accountId);
  expect(await addWay(made.accountId, ways.mobile.seal, db)).toMatchObject({ ok: true });
  expect(await addWay(made.accountId, ways.facebook.seal, db)).toMatchObject({ ok: true });
  return { accountId: made.accountId, ways };
}

const passkey = (): NewPasskey => ({
  credentialId: `test-c12a-${tag()}-${tag()}`,
  publicKey: new Uint8Array([1, 2, 3]),
  counter: 0,
  transports: ['internal'],
  deviceType: 'multiDevice',
  backedUp: true,
  aaguid: null,
});

async function photoSet(identityId: string, accountId: string): Promise<{ id: string; mediaId: string }> {
  const up = await storeUpload(await makeJpeg(600, 600), identityId, db, dir);
  const id = await createContribution({ identityId, accountId, recordId: RECORD, item: { kind: 'photos', photos: [{ mediaId: up.mediaId, tag: 'during' }] } }, db);
  return { id, mediaId: up.mediaId };
}

async function openReport(identityId: string, accountId: string): Promise<string> {
  const up = await storeUpload(await makeJpeg(600, 600), identityId, db, dir);
  const p = randomPoint();
  return createContribution(
    { identityId, accountId, recordId: null, item: { kind: 'open', photos: [{ mediaId: up.mediaId, tag: 'during' }], shows: 'drain', placeId: PLACE, roadCode: null, position: { ...p, accuracy: 10 } } },
    db,
  );
}

/**
 * Every column of every app table that holds `needle`: as text in text and json columns, as bytes
 * in bytea columns (a Buffer is looked for in bytea columns only).
 */
async function holders(needle: string | Buffer): Promise<string[]> {
  const columns = await db<{ table_name: string; column_name: string; data_type: string }[]>`
    select c.table_name, c.column_name, c.data_type
      from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
     where c.table_schema = 'app' and t.table_type = 'BASE TABLE'
       and c.data_type in ('text', 'character varying', 'character', 'bytea', 'jsonb', 'json')`;
  const hits: string[] = [];
  for (const c of columns) {
    const isBytes = c.data_type === 'bytea';
    if (Buffer.isBuffer(needle) !== isBytes) continue;
    const table = db(c.table_name);
    const col = db(c.column_name);
    const [row] = isBytes
      ? await db<{ n: number }[]>`select count(*)::int as n from app.${table} where position(${needle as Buffer}::bytea in ${col}) > 0`
      : await db<{ n: number }[]>`select count(*)::int as n from app.${table} where strpos(${col}::text, ${needle as string}) > 0`;
    if (row.n > 0) hits.push(`${c.table_name}.${c.column_name}`);
  }
  return hits.sort();
}

const count = async (q: Promise<{ n: number }[]>) => (await q)[0].n;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'deshmap-delete-'));
});

afterAll(async () => {
  const contributions = (await db<{ id: string }[]>`select contribution_id::text as id from app.contribution where identity_id = any(${identities}) or record_id = ${RECORD} or place_id = ${PLACE}`).map((r) => r.id);
  await db`delete from app.moderation_log where contribution_id = any(${contributions}::bigint[]) or identity_id = any(${identities}) or actor = ${ACTOR}`;
  await db`delete from app.contribution where contribution_id = any(${contributions}::bigint[])`;
  await db`delete from app.media where identity_id = any(${identities})`;
  await db`delete from app.correction_request where identity_id = any(${identities})`;
  await cleanPosts({ posts, accounts }, db);
  await db`delete from app.account where account_id = any(${accounts})`;
  await db`delete from app.refused_mark where mark = any(${marks})`;
  await db`delete from app.identity where identity_id = any(${identities})`;
  await rm(dir, { recursive: true, force: true });
  await db.end({ timeout: 5 });
});

describe('deleting an account (B19, PLAN §2 p)', () => {
  it('holds the table of decision p row by row', async () => {
    const { accountId, ways } = await member();
    const phone = await newIdentity(); // the device the member used
    const other = await newIdentity(); // somebody else's device

    // What an account has: a passkey, a stored position, a session, a ceremony under way, follows.
    await addPasskey(accountId, passkey(), db);
    const position = lock('position', JSON.stringify(randomPoint()), keys);
    await db`insert into app.member_position (account_id, locked) values (${accountId}, ${position})`;
    const token = await createSessionRow(accountId, phone, db);
    await insertChallenge({ purpose: 'add_passkey', challenge: tag(), accountId, webauthnUserId: null, displayName: null }, db);
    await db`insert into app.follow (identity_id, kind, target_id, account_id) values (${phone}, 'work', ${RECORD}, ${accountId})`;
    await db`insert into app.follow (identity_id, kind, target_id, account_id, auto) values (${phone}, 'place', ${PLACE}, ${accountId}, true)`;
    await db`insert into app.follow (identity_id, kind, target_id) values (${other}, 'work', ${RECORD})`;

    // What it sent: an approved photo set, a waiting report, a waiting open report with a position.
    const approved = await photoSet(phone, accountId);
    await moderate({ contributionId: approved.id, action: 'approve', reason: null, actor: ACTOR }, fakeLocate, db);
    const waiting = await createContribution({ identityId: phone, accountId, recordId: RECORD, item: { kind: 'report', category: 'stopped', text: 'কাজ বন্ধ, কেউ আসে না' } }, db);
    const waitingOpen = await openReport(phone, accountId);
    const othersItem = await createContribution({ identityId: other, accountId: null, recordId: RECORD, item: { kind: 'report', category: 'stopped', text: 'অন্য কারও খবর' } }, db);

    // What belongs to the device, not the account (Risks 7).
    await db`insert into app.correction_request (identity_id, record_id, topic, role, message, lang) values (${phone}, ${RECORD}, 'place', 'resident', 'জায়গাটা ভুল দেখানো', 'bn')`;
    await db`insert into app.push_subscription (endpoint, p256dh, auth, identity_id) values (${`https://push.example.com/${tag()}`}, ${randomBytes(65).toString('base64url')}, ${randomBytes(16).toString('base64url')}, ${phone})`;

    const lockedWays = await db<{ locked: Buffer }[]>`select locked from app.account_way where account_id = ${accountId}`;
    expect(lockedWays).toHaveLength(3);
    expect(await holders(accountId)).toEqual(expect.arrayContaining(['account.account_id', 'contribution.account_id', 'moderation_log.account_id', 'follow.account_id', 'session.account_id']));

    const result = await deleteAccount(accountId, db);
    expect(result).toMatchObject({ ok: true, withdrawn: 2, refused: 0 });
    if (!result.ok) return;
    expect(result.detachedTo).not.toBeNull();
    identities.push(result.detachedTo!);

    // app.account; app.account_way, member_position, passkey, session, auth_challenge (cascade).
    for (const t of ['account', 'account_way', 'member_position', 'passkey', 'session', 'auth_challenge'] as const) {
      expect(await count(db`select count(*)::int as n from app.${db(t)} where account_id = ${accountId}`), t).toBe(0);
    }
    expect(await count(db`select count(*)::int as n from app.session where token_hash = ${hashToken(token)}`)).toBe(0);
    // app.follow: this account's, the auto one too; somebody else's stays.
    expect(await count(db`select count(*)::int as n from app.follow where identity_id = ${phone}`)).toBe(0);
    expect(await count(db`select count(*)::int as n from app.follow where identity_id = ${other}`)).toBe(1);

    // app.contribution: waiting ones withdrawn (the open report's position goes too); approved stays.
    const items = await db<{ id: string; status: string; account_id: string | null; identity_id: string; lng: number | null; lat: number | null }[]>`
      select contribution_id::text as id, status, account_id, identity_id, lng, lat from app.contribution where contribution_id = any(${[approved.id, waiting, waitingOpen]}::bigint[])`;
    const byId = new Map(items.map((i) => [i.id, i]));
    expect(byId.get(approved.id)?.status).toBe('approved');
    expect(byId.get(waiting)?.status).toBe('withdrawn');
    expect(byId.get(waitingOpen)).toMatchObject({ status: 'withdrawn', lng: null, lat: null });
    for (const i of items) expect(i).toMatchObject({ account_id: null, identity_id: result.detachedTo });
    const [others] = await db<{ status: string; identity_id: string }[]>`select status, identity_id from app.contribution where contribution_id = ${othersItem}`;
    expect(others).toEqual({ status: 'pending', identity_id: other });

    // The new identity: a row of its own that no cookie or session holds.
    expect(await count(db`select count(*)::int as n from app.identity where identity_id = ${result.detachedTo}`)).toBe(1);
    expect(await count(db`select count(*)::int as n from app.session where identity_id = ${result.detachedTo}`)).toBe(0);

    // app.media of those contributions: moved to the same identity.
    const media = await db<{ identity_id: string }[]>`select identity_id from app.media where contribution_id = any(${[approved.id, waiting, waitingOpen]}::bigint[])`;
    expect(media).toHaveLength(2);
    for (const m of media) expect(m.identity_id).toBe(result.detachedTo);

    // app.moderation_log: the moderator's record stays, with neither the account nor the device.
    const log = await db<{ action: string; account_id: string | null; identity_id: string | null }[]>`
      select action, account_id, identity_id from app.moderation_log where contribution_id = ${approved.id}`;
    expect(log).toEqual([{ action: 'approve', account_id: null, identity_id: result.detachedTo }]);

    // app.refused_mark: nothing (the account was not blocked).
    for (const w of Object.values(ways)) expect(await isRefusedMark(w.seal.way, w.seal.mark, db)).toBe(false);

    // app.correction_request, push_subscription: not touched.
    expect(await count(db`select count(*)::int as n from app.correction_request where identity_id = ${phone}`)).toBe(1);
    expect(await count(db`select count(*)::int as n from app.push_subscription where identity_id = ${phone}`)).toBe(1);

    // No row of any app table holds the account id, its marks, its locked details or its position;
    // the device's identity is left only on what belongs to the device.
    expect(await holders(accountId)).toEqual([]);
    for (const w of Object.values(ways)) expect(await holders(w.seal.mark), w.seal.way).toEqual([]);
    for (const { locked } of lockedWays) expect(await holders(locked)).toEqual([]);
    expect(await holders(position)).toEqual([]);
    expect(await holders(phone)).toEqual(['correction_request.identity_id', 'identity.identity_id', 'push_subscription.identity_id']);

    // The approved photo set is still shown to everyone.
    const shown = await listForRecords([RECORD], { identityId: other, accountId: null }, db);
    expect(shown.approved.map((c) => c.id)).toContain(approved.id);
    expect(shown.approved.find((c) => c.id === approved.id)?.photos?.map((p) => p.mediaId)).toEqual([approved.mediaId]);
  });

  it('makes no identity row for an account that sent nothing, and a second delete finds nothing', async () => {
    const { accountId } = await member();
    const result = await deleteAccount(accountId, db);
    expect(result).toEqual({ ok: true, withdrawn: 0, refused: 0, detachedTo: null });
    expect(await deleteAccount(accountId, db)).toEqual({ ok: false, reason: 'not_found' });
    expect(await holders(accountId)).toEqual([]);
  });
});

describe('an account that posted (network step 3, migration 170)', () => {
  // What the foreign keys do by themselves. Card 32 builds the member's choice on them (C64): delete
  // it all, or leave it up without the name and without the stored spots.
  it('leaves its posts, photos and comments without it, and takes its likes and notices along', async () => {
    const { accountId } = await member();
    const other = await seedMember({}, db);
    accounts.push(other);
    const own = await seedPost({ accountId, photos: [{}, {}] }, db);
    const theirs = await seedPost({ accountId: other }, db);
    posts.push(own.postId, theirs.postId);
    const ownComment = await seedComment({ postId: theirs.postId, accountId }, db);
    const theirComment = await seedComment({ postId: own.postId, accountId: other }, db);
    await db`insert into app.post_like (post_id, account_id) values (${theirs.postId}, ${accountId}), (${own.postId}, ${other})`;
    await db`insert into app.member_notice (account_id, kind, post_id) values (${accountId}, 'hidden', ${own.postId}), (${other}, 'hidden', ${theirs.postId})`;
    // Every table of the step that names an account (src/lib/legal/facts.ts POSTS_ON_DELETE).
    const naming = ['member_notice.account_id', 'post.account_id', 'post_comment.account_id', 'post_like.account_id', 'post_photo.account_id'];
    expect(await holders(accountId)).toEqual(expect.arrayContaining(naming));

    expect(await deleteAccount(accountId, db)).toMatchObject({ ok: true });
    expect(await holders(accountId)).toEqual([]);

    // Still there, under nobody's name; the photos are not in the trash.
    expect(await db`select account_id from app.post where post_id = ${own.postId}`).toEqual([{ account_id: null }]);
    expect(await db`select account_id from app.post_comment where comment_id = ${ownComment}`).toEqual([{ account_id: null }]);
    expect(await db`select account_id from app.post_photo where post_id = ${own.postId}`).toEqual([{ account_id: null }, { account_id: null }]);
    expect(await count(db`select count(*)::int as n from app.photo_trash where stored_name = any(${own.photos.map((p) => p.storedName)})`)).toBe(0);
    // Gone: its like and its notice. The other member's stay.
    expect(await db`select account_id from app.post_like where post_id = any(${[own.postId, theirs.postId]})`).toEqual([{ account_id: other }]);
    expect(await db`select account_id from app.member_notice where post_id = any(${[own.postId, theirs.postId]})`).toEqual([{ account_id: other }]);
    expect(await db`select account_id from app.post_comment where comment_id = ${theirComment}`).toEqual([{ account_id: other }]);
  });
});

describe('"Keep my area where I am" on, then the account deleted (C9b)', () => {
  it('leaves no stored position and no `auto` follow', async () => {
    const { accountId } = await member();
    const identityId = await newIdentity();
    const [{ place_id: upazila }] = await live<{ place_id: string }[]>`
      select place_id from pub.place where status = 'current' and tier = 'upazila' order by place_id limit 1`;
    expect(await setHere({ accountId }, { on: true }, db)).toMatchObject({ ok: true, on: true });
    expect(await setHere({ accountId, identityId }, { placeId: upazila }, db)).toMatchObject({ ok: true, followed: true });
    await storePosition(accountId, { ...randomPoint(), accuracy: 30, at: Date.now() }, { db, keys });
    const before = await db<{ n: number }[]>`
      select (select count(*)::int from app.member_position where account_id = ${accountId})
           + (select count(*)::int from app.follow where account_id = ${accountId} and auto) as n`;
    expect(before[0].n).toBe(2);

    expect(await deleteAccount(accountId, db)).toMatchObject({ ok: true });
    const [{ positions }] = await db<{ positions: number }[]>`select count(*)::int as positions from app.member_position where account_id = ${accountId}`;
    expect(positions).toBe(0);
    const [{ follows }] = await db<{ follows: number }[]>`
      select count(*)::int as follows from app.follow where account_id = ${accountId} or (identity_id = ${identityId} and kind = 'place' and target_id = ${upazila})`;
    expect(follows).toBe(0);
    expect(await holders(accountId)).toEqual([]);
  });
});

describe('a blocked person (B20)', () => {
  it('blocked, deleted, refused again by each way', async () => {
    const { accountId, ways } = await member();
    const phone = await newIdentity();
    const fresh = await member();
    const sent = await createContribution({ identityId: phone, accountId, recordId: RECORD, item: { kind: 'report', category: 'stopped', text: 'একটা খবর পাঠালাম' } }, db);
    const reason = `test block ${tag()}`;
    expect(await setBlocked({ identityId: phone, block: true, reason, actor: ACTOR }, db)).toBe(1);

    // A blocked account changes nothing: it can neither add nor remove a way (PLAN §2 o).
    const [{ way_id: wayId }] = await db<{ way_id: string }[]>`select way_id::text as way_id from app.account_way where account_id = ${accountId} and way = 'mobile'`;
    expect(await addWay(accountId, sealed('email').seal, db)).toEqual({ ok: false, reason: 'blocked' });
    expect(await removeWay(accountId, Number(wayId), db)).toBe('blocked');

    const lockedWays = await db<{ locked: Buffer }[]>`select locked from app.account_way where account_id = ${accountId}`;
    const result = await deleteAccount(accountId, db);
    expect(result).toMatchObject({ ok: true, withdrawn: 0, refused: 3 });
    if (result.ok && result.detachedTo) identities.push(result.detachedTo);
    // The rejection the block wrote named only the device: it moves to the new identity too.
    const rejected = await db<{ action: string; identity_id: string | null; account_id: string | null }[]>`
      select action, identity_id, account_id from app.moderation_log where contribution_id = ${sent}`;
    expect(rejected).toEqual([{ action: 'reject', identity_id: result.ok ? result.detachedTo : null, account_id: null }]);

    // app.refused_mark holds the marks only: way, mark, key version, the moderator's reason.
    const refused = await db<Record<string, unknown>[]>`select * from app.refused_mark where mark = any(${Object.values(ways).map((w) => w.seal.mark)})`;
    expect(refused).toHaveLength(3);
    // The reason is a fixed word: the moderator's own text (which may name somebody) is not copied.
    for (const row of refused) {
      expect(Object.keys(row).sort()).toEqual(['created_at', 'key_version', 'mark', 'reason', 'way']);
      expect(row.key_version).toBe(KEY_VERSION);
      expect(row.reason).toBe('blocked');
    }
    expect(await holders(reason)).not.toContain('refused_mark.reason');
    for (const { locked } of lockedWays) expect(await holders(locked)).toEqual([]);
    for (const w of Object.values(ways)) expect(await holders(w.seal.mark), w.seal.way).toEqual(['refused_mark.mark']);
    // The device stays blocked: deleting the account does not undo the block.
    expect(await count(db`select count(*)::int as n from app.identity where identity_id = ${phone} and blocked_at is not null`)).toBe(1);

    // Joining again by each way, or adding it to another account, is refused (sealed afresh: a new
    // locked form, the same mark).
    for (const way of ['email', 'mobile', 'facebook'] as const) {
      const again = sealDetail(way, ways[way].detail, keys);
      expect(again.locked.equals(ways[way].seal.locked)).toBe(false);
      expect(await isRefusedMark(way, again.mark, db)).toBe(true);
      expect(await createAccountByWay({ displayName: `e2e again ${tag()}`, way: again }, db), way).toEqual({ ok: false, reason: 'refused' });
      expect(await addWay(fresh.accountId, again, db), way).toEqual({ ok: false, reason: 'refused' });
    }
  });

  it('a blocked account deleted twice over the same marks keeps one refused row each', async () => {
    // A second account cannot hold the same marks (unique way, mark), so the refusal is written
    // once per mark; the copy tolerates a mark already refused (written by an earlier deletion).
    const { accountId, ways } = await member();
    await db`insert into app.refused_mark (way, mark, key_version, reason) values ('email', ${ways.email.seal.mark}, ${KEY_VERSION}, 'earlier')`;
    await db`update app.account set blocked_at = now(), block_reason = 'test' where account_id = ${accountId}`;
    expect(await deleteAccount(accountId, db)).toMatchObject({ ok: true, refused: 2 });
    expect(await count(db`select count(*)::int as n from app.refused_mark where mark = any(${Object.values(ways).map((w) => w.seal.mark)})`)).toBe(3);
  });
});

describe('from the review of part a', () => {
  it('a follow added at the same moment cannot outlive the account', async () => {
    // The follow code holds the lock follow:<account> while it writes (applyFollowOps). A deletion
    // that starts meanwhile waits for it, then deletes the row it wrote.
    const { accountId } = await member();
    const phone = await newIdentity();
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let written!: () => void;
    const wrote = new Promise<void>((r) => (written = r));
    const follow = db.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtext(${`follow:${accountId}`}))`;
      await tx`insert into app.follow (identity_id, kind, target_id, account_id) values (${phone}, 'work', ${RECORD}, ${accountId})`;
      written();
      await held;
    });
    await wrote;
    let settled = false;
    const deleting = deleteAccount(accountId, db).then((r) => ((settled = true), r));
    await new Promise((r) => setTimeout(r, 300));
    expect(settled).toBe(false);
    release();
    await follow;
    expect(await deleting).toMatchObject({ ok: true });
    expect(await count(db`select count(*)::int as n from app.follow where account_id = ${accountId}`)).toBe(0);

    // The other order: a follow that took the lock after the deletion finds no account and writes
    // nothing for it.
    const after = await applyFollowOps(db, { identityId: phone, accountId }, [{ op: 'add', kind: 'place', id: PLACE, at: new Date().toISOString() }]);
    expect(after).toEqual({ items: [], refused: 0 });
    expect(await count(db`select count(*)::int as n from app.follow where account_id = ${accountId} or identity_id = ${phone}`)).toBe(0);
  });

  it('deletes the codes on their way to its ways, and nobody else\'s', async () => {
    const { accountId, ways } = await member();
    const other = sealed('email');
    const code = (mark: string, way: 'email' | 'mobile') =>
      db`insert into app.login_code (way, mark, code_hash, expires_at) values (${way}, ${mark}, ${randomBytes(32).toString('hex')}, now() + interval '10 minutes')`;
    await code(ways.email.seal.mark, 'email');
    await code(ways.mobile.seal.mark, 'mobile');
    await code(other.seal.mark, 'email');
    expect(await deleteAccount(accountId, db)).toMatchObject({ ok: true });
    expect(await count(db`select count(*)::int as n from app.login_code where mark = any(${[ways.email.seal.mark, ways.mobile.seal.mark]})`)).toBe(0);
    expect(await count(db`select count(*)::int as n from app.login_code where mark = ${other.seal.mark}`)).toBe(1);
    await db`delete from app.login_code where mark = ${other.seal.mark}`;
  });
});
