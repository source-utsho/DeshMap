// The ways an account signs in by besides its passkeys: email addresses, mobile numbers, a Facebook
// identity (docs/specs/network-2-sign-up, B17, B18, B21), in app.account_way
// (db/migrations/161_signup.sql). Only marks, locked forms and masks come in (./contact
// sealDetail); only masks go out. Nothing here unlocks a detail. Each way says what proved it
// (proved_by, migration 162; the rules in ./proved): a real code for an address takes it back from a
// way that was only claimed (C16 A1).

import 'server-only';
import { sql as defaultSql, type Sql } from '../db';
import { newIdentityId } from '../identity/token';
import { setHere } from './area';
import type { SealedDetail, Way } from './contact';
import { maySignInByProof, takesBack } from './proved';
import { newWebauthnUserId } from './webauthn';

/** At most this many ways per account (passkeys are not counted here). */
export const MAX_WAYS = 5;

/** A way as the account page shows it: masked, never the detail. */
export interface ContactWay {
  wayId: number;
  way: Way;
  masked: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export async function waysOf(accountId: string, db: Sql = defaultSql): Promise<ContactWay[]> {
  const rows = await db<{ way_id: string; way: Way; masked: string | null; created_at: Date; last_used_at: Date | null }[]>`
    select way_id::text as way_id, way, masked, created_at, last_used_at from app.account_way where account_id = ${accountId} order by way_id`;
  return rows.map((r) => ({ wayId: Number(r.way_id), way: r.way, masked: r.masked, createdAt: r.created_at.toISOString(), lastUsedAt: r.last_used_at?.toISOString() ?? null }));
}

/** A sealed way with what proved it: the sender that carried the code, or `facebook`. */
export type ProvedDetail = SealedDetail & { provedBy?: string | null };

export interface MarkHolder {
  accountId: string;
  wayId: number;
  blocked: boolean;
  /** What proved the way (null: made before migration 162). */
  provedBy: string | null;
}

/** The account a mark belongs to, for sign-in after a right code (or Facebook's yes). */
export async function accountByMark(way: Way, mark: string, db: Sql = defaultSql): Promise<MarkHolder | null> {
  const [row] = await db<{ account_id: string; way_id: string; blocked: boolean; proved_by: string | null }[]>`
    select w.account_id, w.way_id::text as way_id, a.blocked_at is not null as blocked, w.proved_by
      from app.account_way w join app.account a using (account_id)
     where w.way = ${way} and w.mark = ${mark}`;
  return row ? { accountId: row.account_id, wayId: Number(row.way_id), blocked: row.blocked, provedBy: row.proved_by } : null;
}

/** Notes that a way was just used to sign in (the account page says when). */
export async function wayUsed(wayId: number, db: Sql = defaultSql): Promise<void> {
  await db`update app.account_way set last_used_at = now() where way_id = ${wayId}`;
}

/** A way that a blocked account, deleted, left behind (B20): it may not make or join an account. */
export async function isRefusedMark(way: Way, mark: string, db: Sql = defaultSql): Promise<boolean> {
  const [row] = await db<{ refused: boolean }[]>`select exists (select 1 from app.refused_mark where way = ${way} and mark = ${mark}) as refused`;
  return row.refused;
}

/**
 * Runs `fn` in a transaction of its own, or, when `db` is already a transaction (a route that also
 * starts the session in it), in a savepoint: a refused insert then undoes only this part.
 */
function atomically<T>(db: Sql, fn: (tx: Sql) => Promise<T>): Promise<T> {
  const inner = db as unknown as { savepoint?: (f: (tx: unknown) => Promise<T>) => Promise<T> };
  if (typeof inner.savepoint === 'function') return inner.savepoint((tx) => fn(tx as Sql));
  return db.begin((tx) => fn(tx as unknown as Sql)) as Promise<T>;
}

const UNIQUE_VIOLATION = '23505';
const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === UNIQUE_VIOLATION;

async function insertWay(accountId: string, way: ProvedDetail, db: Sql): Promise<number> {
  const [row] = await db<{ way_id: string }[]>`
    insert into app.account_way (account_id, way, mark, locked, masked, last_used_at, proved_by)
    values (${accountId}, ${way.way}, ${way.mark}, ${way.locked}, ${way.masked}, now(), ${way.provedBy ?? null})
    returning way_id::text as way_id`;
  return Number(row.way_id);
}

export type CreateByWay = { ok: true; accountId: string; wayId: number } | { ok: false; reason: 'way_taken' | 'refused' };

/**
 * A new account with its first way, in one transaction (PLAN §2 d: no account without a name).
 * It gets a WebAuthn user handle at birth, so "add a passkey" works on it as on any (§2 b). Pass a
 * transaction as `db` to make the session in the same one (a savepoint is used then).
 */
export async function createAccountByWay(input: { displayName: string; way: ProvedDetail }, db: Sql = defaultSql): Promise<CreateByWay> {
  const { way } = input;
  try {
    return await atomically(db, async (tx) => {
      if (await isRefusedMark(way.way, way.mark, tx)) return { ok: false, reason: 'refused' } as const;
      const accountId = newIdentityId();
      await tx`insert into app.account (account_id, display_name, webauthn_user_id, made_by)
               values (${accountId}, ${input.displayName}, ${newWebauthnUserId()}, ${way.way})`;
      const wayId = await insertWay(accountId, way, tx);
      return { ok: true, accountId, wayId } as const;
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, reason: 'way_taken' };
    throw e;
  }
}

export type AddWay = { ok: true; wayId: number } | { ok: false; reason: 'already_added' | 'way_taken' | 'refused' | 'too_many' | 'blocked' | 'not_found' };

/**
 * Adds a way to an account, after the person proved it is theirs (a right code, Facebook's yes).
 * The account row is locked, so the count holds against a second add at the same moment. A
 * blocked account changes nothing (B18, PLAN §2 o). The account's own way proved only by a claim
 * (`screen`, `file`, nothing recorded) and now proved by a real code is upgraded in place, not
 * refused as already added (C16 A1); another account's claimed way is the route's to take back
 * first (takeBackWay), outside this account's lock.
 */
export async function addWay(accountId: string, way: ProvedDetail, db: Sql = defaultSql): Promise<AddWay> {
  try {
    return await atomically(db, async (tx) => {
      const [account] = await tx<{ blocked: boolean }[]>`select blocked_at is not null as blocked from app.account where account_id = ${accountId} for update`;
      if (!account) return { ok: false, reason: 'not_found' } as const;
      if (account.blocked) return { ok: false, reason: 'blocked' } as const;
      const [owner] = await tx<{ account_id: string; way_id: string; proved_by: string | null }[]>`
        select account_id, way_id::text as way_id, proved_by from app.account_way where way = ${way.way} and mark = ${way.mark}`;
      if (owner && owner.account_id === accountId && takesBack(way.way, owner.proved_by, way.provedBy)) {
        await tx`update app.account_way set proved_by = ${way.provedBy!}, last_used_at = now() where way_id = ${owner.way_id}`;
        return { ok: true, wayId: Number(owner.way_id) } as const;
      }
      if (owner) return { ok: false, reason: owner.account_id === accountId ? 'already_added' : 'way_taken' } as const;
      if (await isRefusedMark(way.way, way.mark, tx)) return { ok: false, reason: 'refused' } as const;
      const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from app.account_way where account_id = ${accountId}`;
      if (n >= MAX_WAYS) return { ok: false, reason: 'too_many' } as const;
      return { ok: true, wayId: await insertWay(accountId, way, tx) } as const;
    });
  } catch (e) {
    // Another account took the same way between the check and the insert.
    if (isUniqueViolation(e)) return { ok: false, reason: 'way_taken' };
    throw e;
  }
}

/**
 * Removes one way of an account. "The last way" (PLAN §2 o): one rule over passkeys and ways, so
 * a way goes only while passkeys + ways is at least 2, counted with the account row locked.
 */
export async function removeWay(accountId: string, wayId: number, db: Sql = defaultSql): Promise<'removed' | 'last' | 'not_found' | 'blocked'> {
  return atomically(db, async (tx) => {
    const [account] = await tx<{ blocked: boolean }[]>`select blocked_at is not null as blocked from app.account where account_id = ${accountId} for update`;
    if (!account) return 'not_found' as const;
    const [row] = await tx<{ ways: number; passkeys: number; mine: boolean }[]>`
      select (select count(*)::int from app.account_way where account_id = ${accountId}) as ways,
             (select count(*)::int from app.passkey where account_id = ${accountId}) as passkeys,
             exists (select 1 from app.account_way where account_id = ${accountId} and way_id = ${wayId}) as mine`;
    if (!row.mine) return 'not_found' as const;
    if (account.blocked) return 'blocked' as const;
    if (row.ways + row.passkeys < 2) return 'last' as const;
    await tx`delete from app.account_way where account_id = ${accountId} and way_id = ${wayId}`;
    return 'removed' as const;
  });
}

export type ProofOutcome = { kind: 'refused' } | ({ kind: 'member' } & MarkHolder) | { kind: 'weaker' } | { kind: 'new' };

/**
 * Who a right proof of a way leads to (code/check, after the right code): a refused mark (B20); the
 * member who holds it; or a new person, who goes on to the name step. A real code for a way only
 * claimed takes the way back first (takeBackWay) and is then a new person's, answered exactly as for
 * an address nobody holds: nothing tells them an earlier claim existed. `weaker`: a code that only
 * claims (screen, file) for a way really proved signs in to nothing (maySignInByProof, as at
 * join/finish); the route answers it as a code that is gone.
 */
export async function settleProof(way: Way, mark: string, provedBy: string, db: Sql = defaultSql): Promise<ProofOutcome> {
  if (await isRefusedMark(way, mark, db)) return { kind: 'refused' };
  let holder = await accountByMark(way, mark, db);
  if (holder && takesBack(way, holder.provedBy, provedBy)) {
    await takeBackWay(way, mark, provedBy, {}, db);
    holder = await accountByMark(way, mark, db);
  }
  if (holder && !maySignInByProof(way, holder.provedBy, provedBy)) return { kind: 'weaker' };
  return holder ? { kind: 'member', ...holder } : { kind: 'new' };
}

/**
 * Takes a way back from the account that only claimed it, after a real code (`by`) proved the
 * address (C16 A1, review M1). In one transaction, under the account's locks (the follow lock, then
 * the row, as every change of an account takes them, ./area): the way row goes; every session of
 * the account ends, so whoever claimed it is signed out everywhere; and if the account is left with
 * no way and no passkey, nobody can sign in to it, so it keeps nothing private: its stored position
 * and "Keep my area where I am" go (setHere off: the "here now" place and its `auto` follow too).
 * The account itself, its name and the rest stay. `keepAccount` is never taken from (the member who
 * proved it in way/add: that is addWay's upgrade). True when a way was taken back.
 *
 * One line goes to the server's log, for the audit: the kind of way, what had proved it, the sender
 * that took it back, the account and what ended; never the address or its mark.
 */
export async function takeBackWay(way: Way, mark: string, by: string, opts: { keepAccount?: string } = {}, db: Sql = defaultSql): Promise<boolean> {
  const [held] = await db<{ account_id: string; proved_by: string | null }[]>`
    select account_id, proved_by from app.account_way where way = ${way} and mark = ${mark}`;
  if (!held || held.account_id === opts.keepAccount || !takesBack(way, held.proved_by, by)) return false;
  const accountId = held.account_id;
  const taken = await atomically(db, async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`follow:${accountId}`}))`;
    await tx`select 1 from app.account where account_id = ${accountId} for update`;
    // Read again under the lock: it may have been removed, upgraded or moved meanwhile.
    const [row] = await tx<{ way_id: string; proved_by: string | null }[]>`
      select way_id::text as way_id, proved_by from app.account_way where way = ${way} and mark = ${mark} and account_id = ${accountId} for update`;
    if (!row || !takesBack(way, row.proved_by, by)) return null;
    await tx`delete from app.account_way where way_id = ${row.way_id}`;
    const ended = await tx`delete from app.session where account_id = ${accountId}`;
    const [{ left }] = await tx<{ left: number }[]>`
      select (select count(*)::int from app.account_way where account_id = ${accountId})
           + (select count(*)::int from app.passkey where account_id = ${accountId}) as left`;
    if (left === 0) await setHere({ accountId }, { on: false }, tx);
    return { was: row.proved_by, sessions: ended.count, emptied: left === 0 };
  });
  if (!taken) return false;
  console.info(
    `[auth] way taken back: a ${way} way proved by ${taken.was ?? 'nothing recorded'} was proved by ${by}; ` +
      `account ${accountId}: ${taken.sessions} session(s) ended${taken.emptied ? ', no way or passkey left: position and "keep" deleted' : ''}`,
  );
  return true;
}
