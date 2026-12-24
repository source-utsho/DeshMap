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
