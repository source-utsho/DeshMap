// The ways an account signs in by besides its passkeys: email addresses, mobile numbers, a Facebook
// identity (docs/specs/network-2-sign-up, B17, B18, B21), in app.account_way
// (db/migrations/161_signup.sql). Only marks, locked forms and masks come in (./contact
// sealDetail); only masks go out. Nothing here unlocks a detail.

import 'server-only';
import { sql as defaultSql, type Sql } from '../db';
import { newIdentityId } from '../identity/token';
import type { SealedDetail, Way } from './contact';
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

/** The account a mark belongs to, for sign-in after a right code (or Facebook's yes). */
export async function accountByMark(way: Way, mark: string, db: Sql = defaultSql): Promise<{ accountId: string; wayId: number; blocked: boolean } | null> {
  const [row] = await db<{ account_id: string; way_id: string; blocked: boolean }[]>`
    select w.account_id, w.way_id::text as way_id, a.blocked_at is not null as blocked
      from app.account_way w join app.account a using (account_id)
     where w.way = ${way} and w.mark = ${mark}`;
  return row ? { accountId: row.account_id, wayId: Number(row.way_id), blocked: row.blocked } : null;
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

async function insertWay(accountId: string, way: SealedDetail, db: Sql): Promise<number> {
  const [row] = await db<{ way_id: string }[]>`
    insert into app.account_way (account_id, way, mark, locked, masked, last_used_at)
    values (${accountId}, ${way.way}, ${way.mark}, ${way.locked}, ${way.masked}, now())
    returning way_id::text as way_id`;
  return Number(row.way_id);
}

export type CreateByWay = { ok: true; accountId: string; wayId: number } | { ok: false; reason: 'way_taken' | 'refused' };

/**
 * A new account with its first way, in one transaction (PLAN §2 d: no account without a name).
 * It gets a WebAuthn user handle at birth, so "add a passkey" works on it as on any (§2 b). Pass a
 * transaction as `db` to make the session in the same one (a savepoint is used then).
 */
export async function createAccountByWay(input: { displayName: string; way: SealedDetail }, db: Sql = defaultSql): Promise<CreateByWay> {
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
 * blocked account changes nothing (B18, PLAN §2 o).
 */
export async function addWay(accountId: string, way: SealedDetail, db: Sql = defaultSql): Promise<AddWay> {
  try {
    return await atomically(db, async (tx) => {
      const [account] = await tx<{ blocked: boolean }[]>`select blocked_at is not null as blocked from app.account where account_id = ${accountId} for update`;
      if (!account) return { ok: false, reason: 'not_found' } as const;
      if (account.blocked) return { ok: false, reason: 'blocked' } as const;
      const [owner] = await tx<{ account_id: string }[]>`select account_id from app.account_way where way = ${way.way} and mark = ${way.mark}`;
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
