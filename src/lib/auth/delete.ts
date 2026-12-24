// Deleting an account (docs/specs/network-2-sign-up, B19, B20; PLAN §2 p, the table of what
// happens to each app table). One transaction: either all of it happens or none.
//
// What the person sent and was approved stays, as part of the public picture of a work, but with
// nothing that leads back to them: its account goes, and the device identity it carried is swapped
// for a new one that no cookie holds (else the person's other devices would still list the items
// as theirs). What a device owns and no account column names (correction requests, push
// subscriptions, the device's own identity and its block) is not touched (PLAN Risks 7).
//
// A blocked account leaves its marks in app.refused_mark first, so deleting and joining again does
// not undo a block (B20). Marks only: the locked details go with the account.

import 'server-only';
import { withdrawOwn } from '../contrib/store';
import { sql as defaultSql, type Sql } from '../db';
import { newIdentityId } from '../identity/token';

export type DeleteAccount =
  | {
      ok: true;
      /** Items still waiting that were withdrawn. */
      withdrawn: number;
      /** Marks written to app.refused_mark (only when the account was blocked). */
      refused: number;
      /** The identity the account's items were moved to; null when it had sent nothing. */
      detachedTo: string | null;
    }
  | { ok: false; reason: 'not_found' };

/**
 * Copies a blocked account's marks to app.refused_mark: way, mark, the key version that made it
 * (the first byte of the locked form, sealed together with the mark) and a fixed reason. The
 * moderator's own block reason is free text that may name somebody, so it is not copied.
 * A mark already refused stays as it was.
 */
async function refuseMarksOf(accountId: string, tx: Sql): Promise<number> {
  const rows = await tx`
    insert into app.refused_mark (way, mark, key_version, reason)
    select way, mark, get_byte(locked, 0), 'blocked' from app.account_way where account_id = ${accountId}
    on conflict (way, mark) do nothing`;
  return rows.count;
}

/**
 * Deletes an account and everything that is only its own, as PLAN §2 p says, row by row. The
 * route then ends the session on this browser (endSession) and the browser clears its follow list.
 */
export async function deleteAccount(accountId: string, db: Sql = defaultSql): Promise<DeleteAccount> {
  return db.begin(async (txRaw) => {
    const tx = txRaw as unknown as Sql;
    // The follow code writes an account's follows under this lock (applyFollowOps): a follow being
    // added now is finished before the follow rows are deleted below, and one that comes after the
    // deletion finds no account. Taken first, before the account row, so the two never wait on
    // each other in the opposite order.
    await tx`select pg_advisory_xact_lock(hashtext(${`follow:${accountId}`}))`;
    const [account] = await tx<{ blocked: boolean }[]>`
      select blocked_at is not null as blocked from app.account where account_id = ${accountId} for update`;
    if (!account) return { ok: false, reason: 'not_found' } as const;

    const refused = account.blocked ? await refuseMarksOf(accountId, tx) : 0;

    // A code on its way to one of these ways is keyed by its mark: it goes too.
    await tx`delete from app.login_code c using app.account_way w where w.account_id = ${accountId} and c.way = w.way and c.mark = w.mark`;

    // Waiting items are withdrawn by the author's own statement (an open report's position goes).
    const waiting = await tx<{ id: string }[]>`
      select contribution_id::text as id from app.contribution where account_id = ${accountId} and status = 'pending' for update`;
    let withdrawn = 0;
    for (const { id } of waiting) if (await withdrawOwn(id, { identityId: null, accountId }, tx)) withdrawn += 1;

    // Every item of the account, its photos and the moderators' record of them move to one new
    // identity. The log rows of those items are moved too when they name only the device (a photo
    // taken down, an item rejected by a block): else they would tie the item to the device.
    const items = (await tx<{ id: string }[]>`select contribution_id::text as id from app.contribution where account_id = ${accountId}`).map((r) => r.id);
    const [{ logged }] = await tx<{ logged: boolean }[]>`select exists (select 1 from app.moderation_log where account_id = ${accountId}) as logged`;
    let detachedTo: string | null = null;
    if (items.length || logged) {
      detachedTo = newIdentityId();
      await tx`insert into app.identity (identity_id) values (${detachedTo})`;
      await tx`update app.contribution set identity_id = ${detachedTo}, account_id = null where contribution_id = any(${items}::bigint[])`;
      await tx`update app.media set identity_id = ${detachedTo} where contribution_id = any(${items}::bigint[])`;
      await tx`
        update app.moderation_log set account_id = null, identity_id = case when identity_id is null then null else ${detachedTo} end
         where account_id = ${accountId} or contribution_id = any(${items}::bigint[])`;
    }

    // app.follow.account_id has no foreign key: its rows go by hand, the "here now" one too.
    await tx`delete from app.follow where account_id = ${accountId}`;

    // The account row; its ways, stored position, passkeys, sessions and ceremonies go with it
    // (on delete cascade).
    await tx`delete from app.account where account_id = ${accountId}`;
    return { ok: true, withdrawn, refused, detachedTo } as const;
  }) as Promise<DeleteAccount>;
}
