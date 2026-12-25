// Follows kept on the server (app.follow, db/migrations/150_follow_push.sql): a device that turned
// on alerts, or a signed-in account. Takes the database as an argument, so the web app, the worker
// and the tests (on deshmap_test) share it.
//
// Owner: a device identity, and the account it is signed in to, if any. With an account, the list
// is the account's — every device of it adds to and removes from the same list.

import type { ISql, Sql } from 'postgres';
import { MAX_FOLLOWS, type FollowItem, type FollowKind, type FollowOp } from './types';

export interface FollowOwner {
  identityId: string;
  /** Set while the device is signed in (the contributions feature's accounts). */
  accountId: string | null;
}

interface FollowRow {
  kind: FollowKind;
  target_id: string;
  created_at: Date;
}

function toItems(rows: readonly FollowRow[]): FollowItem[] {
  return rows.map((r) => ({ kind: r.kind, id: r.target_id, since: r.created_at.toISOString() }));
}

/** The owner's follows, newest first. */
export async function listFollows(db: ISql, owner: FollowOwner): Promise<FollowItem[]> {
  const rows = owner.accountId
    ? await db<FollowRow[]>`
        select kind, target_id, min(created_at) as created_at from app.follow
         where account_id = ${owner.accountId} or (identity_id = ${owner.identityId} and account_id is null)
         group by kind, target_id order by 3 desc, 1, 2 limit ${MAX_FOLLOWS}`
    : await db<FollowRow[]>`
        select kind, target_id, created_at from app.follow
         where identity_id = ${owner.identityId} and account_id is null
         order by created_at desc, kind, target_id limit ${MAX_FOLLOWS}`;
  return toItems(rows);
}

export interface ApplyResult {
  items: FollowItem[];
  /** Adds refused because the list was full. */
  refused: number;
}

/**
 * Applies the device's changes in order, in one transaction. Adding something already followed and
 * removing something not followed are no-ops, so a change sent twice does no harm.
 *
 * `byHand`: the ops are the member's own taps (POST /api/follow), not the whole list sent again
 * (alerts, POST /api/push). An add by hand of a place "Keep my area where I am" follows (`auto`)
 * makes that follow the member's own, so turning "here" off or moving on leaves it (C9b). An op
 * marked `resend` (the device's list sent again when it starts syncing) is never by hand (C15 39).
 */
export async function applyFollowOps(db: Sql, owner: FollowOwner, ops: readonly FollowOp[], { byHand = false }: { byHand?: boolean } = {}): Promise<ApplyResult> {
  return db.begin(async (tx) => {
    // One device's requests one after the other: two tabs flushing at once cannot both pass the cap.
    await tx`select pg_advisory_xact_lock(hashtext(${`follow:${owner.accountId ?? owner.identityId}`}))`;
    // An account deleted a moment ago (deleteAccount takes the same lock): write nothing for it.
    if (owner.accountId) {
      const [alive] = await tx`select 1 from app.account where account_id = ${owner.accountId}`;
      if (!alive) return { items: [], refused: 0 };
    }
    let refused = 0;
    for (const op of ops) {
      if (op.op === 'remove') {
        if (owner.accountId) {
          await tx`delete from app.follow where kind = ${op.kind} and target_id = ${op.id}
                     and (account_id = ${owner.accountId} or (identity_id = ${owner.identityId} and account_id is null))`;
        } else {
          await tx`delete from app.follow where identity_id = ${owner.identityId} and account_id is null and kind = ${op.kind} and target_id = ${op.id}`;
        }
        continue;
      }
      const [{ n, has }] = owner.accountId
        ? await tx<{ n: number; has: boolean }[]>`
            select count(*)::int as n, coalesce(bool_or(kind = ${op.kind} and target_id = ${op.id}), false) as has from app.follow
             where account_id = ${owner.accountId} or (identity_id = ${owner.identityId} and account_id is null)`
        : await tx<{ n: number; has: boolean }[]>`
            select count(*)::int as n, coalesce(bool_or(kind = ${op.kind} and target_id = ${op.id}), false) as has from app.follow
             where identity_id = ${owner.identityId} and account_id is null`;
      if (has) {
        // A re-send of the device's list (startSync) is not a tap, even inside a by-hand request.
        if (byHand && !op.resend && owner.accountId) {
          await tx`update app.follow set auto = false where account_id = ${owner.accountId} and kind = ${op.kind} and target_id = ${op.id} and auto`;
        }
        continue;
      }
      if (n >= MAX_FOLLOWS) {
        refused++;
        continue;
      }
      // An account's row may already exist under another of its devices: the unique index on
      // (account_id, kind, target_id) and `has` above keep it single.
      await tx`insert into app.follow (identity_id, kind, target_id, account_id)
               values (${owner.identityId}, ${op.kind}, ${op.id}, ${owner.accountId})
               on conflict do nothing`;
    }
    return { items: await listFollows(tx, owner), refused };
  });
}

/** Forgets everything this device keeps on the server (alerts turned off, not signed in). */
export async function clearDeviceFollows(db: ISql, identityId: string): Promise<number> {
  const result = await db`delete from app.follow where identity_id = ${identityId} and account_id is null`;
  return result.count;
}

/**
 * For the accounts feature, at sign-in: the device's follows become the account's (duplicates of
 * what the account already follows are dropped). Afterwards listFollows({ identityId, accountId })
 * is the account's whole list. Idempotent.
 */
export async function linkIdentityFollows(db: Sql, identityId: string, accountId: string): Promise<void> {
  await db.begin(async (tx) => {
    await tx`delete from app.follow f where f.identity_id = ${identityId} and f.account_id is null
              and exists (select 1 from app.follow a where a.account_id = ${accountId} and a.kind = f.kind and a.target_id = f.target_id)`;
    await tx`update app.follow set account_id = ${accountId} where identity_id = ${identityId} and account_id is null`;
  });
}
