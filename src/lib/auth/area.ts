// A member's area (network step 2, docs/specs/network-2-sign-up/PLAN.md §2 l; SPEC B15, B16): the
// place they chose, kept on the account as a place id (pub is rebuilt nightly, so no foreign key,
// and a stored id that stopped being current is read as what it became). Choosing it follows it;
// unfollowing later does not clear it, and clearing it does not unfollow. DeshMap opens on it
// (startPlaceOf → src/app/page.tsx → HomeShell's restore effect).
//
// Places are read from the live pub (getPlace); the account and its follows go to `db`, so the
// integration tests write to deshmap_test.

import 'server-only';
import { getPlace } from '../data';
import { sql as defaultSql, type Sql } from '../db';
import { MAX_FOLLOWS } from '../follow/types';
import type { FollowOwner } from '../follow/store';
import { isPlaceId } from '../ids';
import type { LastPlace } from '../map/last-place';

/** What an area can be (B15): a district, upazila, union, city corporation or municipality. */
export const AREA_TIERS = ['district', 'upazila', 'union', 'city_corporation', 'pourashava'] as const;
export type AreaTier = (typeof AREA_TIERS)[number];

export function isAreaTier(tier: unknown): tier is AreaTier {
  return typeof tier === 'string' && (AREA_TIERS as readonly string[]).includes(tier);
}

/**
 * The place an id stands for today, as the map's "last place" holds it, if it can be an area: a
 * place that is no longer current means its successor (as the map route reads an address).
 */
export async function areaPlace(placeId: string | null | undefined): Promise<LastPlace | null> {
  if (!placeId || !isPlaceId(placeId)) return null;
  let place = await getPlace(placeId);
  if (place && place.status !== 'current' && place.successorId) place = await getPlace(place.successorId);
  if (!place || place.status !== 'current' || !isAreaTier(place.tier)) return null;
  return { placeId: place.placeId, tier: place.tier, nameBn: place.nameBn, nameEn: place.nameEn, bbox: place.bbox };
}

/** The member's area, or null (none chosen, or the place is gone from pub). */
export async function areaOf(accountId: string, db: Sql = defaultSql): Promise<LastPlace | null> {
  const [row] = await db<{ area_place_id: string | null }[]>`select area_place_id from app.account where account_id = ${accountId}`;
  return areaPlace(row?.area_place_id);
}

/**
 * Where DeshMap opens for this member on a bare address (B16): the "here now" place while "Keep
 * my area where I am" is on and has one (B31, filled by C9), else the area. Null for none.
 */
export async function startPlaceOf(accountId: string, db: Sql = defaultSql): Promise<LastPlace | null> {
  const [row] = await db<{ area_place_id: string | null; here_on: boolean; here_place_id: string | null }[]>`
    select area_place_id, here_on, here_place_id from app.account where account_id = ${accountId}`;
  if (!row) return null;
  const here = row.here_on && row.here_place_id ? await areaPlace(row.here_place_id) : null;
  return here ?? areaPlace(row.area_place_id);
}

export type SetArea =
  | { ok: true; area: LastPlace | null; followed: boolean }
  | { ok: false; reason: 'not_a_place' | 'not_found' | 'blocked' };

/** In a transaction of its own, or in a savepoint when `db` already is one. */
function atomically<T>(db: Sql, fn: (tx: Sql) => Promise<T>): Promise<T> {
  const inner = db as unknown as { savepoint?: (f: (tx: unknown) => Promise<T>) => Promise<T> };
  if (typeof inner.savepoint === 'function') return inner.savepoint((tx) => fn(tx as Sql));
  return db.begin((tx) => fn(tx as unknown as Sql)) as Promise<T>;
}

/**
 * Sets the area (a place id) or clears it (null), and follows a new area in the same transaction
 * (B15). The follow is written as one made by hand: one that "here now" made (`auto`, C9) becomes
 * a hand-made one, so moving on never removes the area's follow. At the cap of follows the area is
 * kept and not followed (`followed: false`). `owner.identityId` is the device the follow row is
 * written under (app.follow needs one), as for every follow of a signed-in account.
 */
export async function setArea(owner: FollowOwner & { accountId: string }, placeId: string | null, db: Sql = defaultSql): Promise<SetArea> {
  const area = placeId === null ? null : await areaPlace(placeId);
  if (placeId !== null && !area) return { ok: false, reason: 'not_a_place' };
  const { accountId, identityId } = owner;
  return atomically(db, async (tx) => {
    // The same lock as the follow store's (src/lib/follow/store.ts): the cap holds against a device
    // flushing its follows at the same moment.
    await tx`select pg_advisory_xact_lock(hashtext(${`follow:${accountId}`}))`;
    const [account] = await tx<{ blocked: boolean }[]>`select blocked_at is not null as blocked from app.account where account_id = ${accountId} for update`;
    if (!account) return { ok: false, reason: 'not_found' } as const;
    if (account.blocked) return { ok: false, reason: 'blocked' } as const;
    await tx`update app.account set area_place_id = ${area?.placeId ?? null} where account_id = ${accountId}`;
    if (!area) return { ok: true, area: null, followed: false } as const;

    const [{ n, has }] = await tx<{ n: number; has: boolean }[]>`
      select count(*)::int as n, coalesce(bool_or(kind = 'place' and target_id = ${area.placeId}), false) as has from app.follow
       where account_id = ${accountId} or (identity_id = ${identityId} and account_id is null)`;
    if (has) {
      await tx`update app.follow set auto = false where account_id = ${accountId} and kind = 'place' and target_id = ${area.placeId} and auto`;
      return { ok: true, area, followed: true } as const;
    }
    if (n >= MAX_FOLLOWS) return { ok: true, area, followed: false } as const;
    await tx`insert into app.follow (identity_id, kind, target_id, account_id) values (${identityId}, 'place', ${area.placeId}, ${accountId}) on conflict do nothing`;
    return { ok: true, area, followed: true } as const;
  });
}

/** "Keep my area where I am" (B31): whether it is on, the "here now" place and when it was set. */
export interface Here {
  on: boolean;
  place: LastPlace | null;
  setAt: string | null;
}

/** The member's "here now" state; off and empty for an account that is not there. */
export async function hereOf(accountId: string, db: Sql = defaultSql): Promise<Here> {
  const [row] = await db<{ here_on: boolean; here_place_id: string | null; here_set_at: Date | null }[]>`
    select here_on, here_place_id, here_set_at from app.account where account_id = ${accountId}`;
  if (!row?.here_on) return { on: false, place: null, setAt: null };
  return { on: true, place: await areaPlace(row.here_place_id), setAt: row.here_set_at?.toISOString() ?? null };
}

export type SetHere =
  | { ok: true; on: boolean; place: LastPlace | null; followed: boolean; deleted?: boolean }
  | { ok: false; reason: 'not_a_place' | 'not_found' | 'blocked' | 'here_off' };

/**
 * "Keep my area where I am" (B31, B34; PLAN §2 n), in one transaction each:
 * - `{ on: true }`: turned on by the member. Nothing else changes until a position comes.
 * - `{ placeId }`: the place a position sent for it lies in (refused unless it is on). It becomes
 *   the "here now" place and is followed, marked `auto`; every other `auto` follow of the account
 *   goes, so they never pile up. A place already followed is left as it is (a follow made by hand,
 *   or the area's, is never marked and so never removed). At the cap the place is kept, not followed.
 * - `{ on: false }`: turned off. The stored position is deleted, the place cleared and the `auto`
 *   follows deleted, in the same transaction; allowed when blocked (deleting is never refused).
 * The account row is locked first, so a position arriving while it is turned off is either kept and
 * then deleted, or refused: never kept after "off".
 */
export async function setHere(owner: { accountId: string; identityId?: string }, change: { on: boolean } | { placeId: string }, db: Sql = defaultSql): Promise<SetHere> {
  const { accountId, identityId } = owner;
  // A follow row needs the device it is written under; on and off write none.
  if ('placeId' in change && !identityId) throw new Error('setHere: a place needs the device (identityId)');
  const place = 'placeId' in change ? await areaPlace(change.placeId) : null;
  if ('placeId' in change && !place) return { ok: false, reason: 'not_a_place' };
  return atomically(db, async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`follow:${accountId}`}))`;
    const [account] = await tx<{ blocked: boolean; here_on: boolean }[]>`
      select blocked_at is not null as blocked, here_on from app.account where account_id = ${accountId} for update`;
    if (!account) return { ok: false, reason: 'not_found' } as const;

    if ('on' in change && !change.on) {
      const [{ deleted }] = await tx<{ deleted: number }[]>`
        with gone as (delete from app.member_position where account_id = ${accountId} returning 1)
        select count(*)::int as deleted from gone`;
      await tx`delete from app.follow where account_id = ${accountId} and kind = 'place' and auto`;
      await tx`update app.account set here_on = false, here_place_id = null, here_set_at = null where account_id = ${accountId}`;
      return { ok: true, on: false, place: null, followed: false, deleted: deleted > 0 } as const;
    }
    if (account.blocked) return { ok: false, reason: 'blocked' } as const;
    if ('on' in change) {
      await tx`update app.account set here_on = true where account_id = ${accountId}`;
      return { ok: true, on: true, place: null, followed: false } as const;
    }
    if (!account.here_on) return { ok: false, reason: 'here_off' } as const;

    const here = place!;
    await tx`delete from app.follow where account_id = ${accountId} and kind = 'place' and auto and target_id <> ${here.placeId}`;
    await tx`update app.account set here_place_id = ${here.placeId}, here_set_at = now() where account_id = ${accountId}`;
    const [{ n, has }] = await tx<{ n: number; has: boolean }[]>`
      select count(*)::int as n, coalesce(bool_or(kind = 'place' and target_id = ${here.placeId}), false) as has from app.follow
       where account_id = ${accountId} or (identity_id = ${identityId!} and account_id is null)`;
    if (has) return { ok: true, on: true, place: here, followed: true } as const;
    if (n >= MAX_FOLLOWS) return { ok: true, on: true, place: here, followed: false } as const;
    await tx`insert into app.follow (identity_id, kind, target_id, account_id, auto) values (${identityId!}, 'place', ${here.placeId}, ${accountId}, true) on conflict do nothing`;
    return { ok: true, on: true, place: here, followed: true } as const;
  });
}
