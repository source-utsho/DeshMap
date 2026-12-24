// The member's area (network step 2, PLAN §2 l; B15, B16): places read from the live `pub`, the
// account and its follows written to deshmap_test (src/test/db.ts). Accounts are made up here.

import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { sql as live, type Sql } from '../db';
import { MAX_FOLLOWS } from '../follow/types';
import { createIdentity } from '../identity';
import { AREA_TIERS, areaOf, setArea, startPlaceOf } from './area';

const db = testSql() as unknown as Sql;
const accounts: string[] = [];
const identities: string[] = [];

/** One current place of each tier, from the live pub (ids survive the nightly rebuild, but are not fixed here). */
const places: Record<string, string> = {};
let moved: { placeId: string; successorId: string } | null = null;

async function account(): Promise<{ accountId: string; identityId: string }> {
  const accountId = randomBytes(16).toString('base64url');
  await db`insert into app.account (account_id, display_name, webauthn_user_id) values (${accountId}, ${`e2e area ${randomBytes(3).toString('hex')}`}, ${randomBytes(32).toString('base64url')})`;
  accounts.push(accountId);
  const identity = await createIdentity(db);
  identities.push(identity.identityId);
  return { accountId, identityId: identity.identityId };
}

async function placeFollows(accountId: string): Promise<{ target_id: string; auto: boolean }[]> {
  return db<{ target_id: string; auto: boolean }[]>`select target_id, auto from app.follow where account_id = ${accountId} and kind = 'place' order by target_id`;
}

beforeAll(async () => {
  const rows = await live<{ tier: string; place_id: string }[]>`
    select distinct on (tier) tier, place_id from pub.place where status = 'current' order by tier, place_id`;
  for (const r of rows) places[r.tier] = r.place_id;
  const [m] = await live<{ place_id: string; successor_id: string }[]>`
    select p.place_id, p.successor_id from pub.place p join pub.place s on s.place_id = p.successor_id
     where p.status <> 'current' and s.status = 'current' and s.tier <> 'national' order by p.place_id limit 1`;
  moved = m ? { placeId: m.place_id, successorId: m.successor_id } : null;
});

afterAll(async () => {
  await db`delete from app.follow where account_id = any(${accounts}::text[])`;
  await db`delete from app.account where account_id = any(${accounts}::text[])`;
  await db`delete from app.identity where identity_id = any(${identities}::text[])`;
  await db.end({ timeout: 5 });
});

describe('setting the area', () => {
  it('stores the place and follows it, in one go', async () => {
    const owner = await account();
    const result = await setArea(owner, places.upazila, db);
    expect(result).toMatchObject({ ok: true, followed: true, area: { placeId: places.upazila, tier: 'upazila' } });
    expect(await areaOf(owner.accountId, db)).toMatchObject({ placeId: places.upazila, tier: 'upazila' });
    expect(await placeFollows(owner.accountId)).toEqual([{ target_id: places.upazila, auto: false }]);
  });

  it('takes every tier an area can be, and nothing else', async () => {
    expect([...AREA_TIERS].sort()).toEqual(['city_corporation', 'district', 'pourashava', 'union', 'upazila']);
    const owner = await account();
    for (const tier of AREA_TIERS) {
      expect(await setArea(owner, places[tier], db), tier).toMatchObject({ ok: true, area: { placeId: places[tier], tier } });
    }
    for (const id of [places.division, 'BD', 'U-99999999', 'not a place', '<script>']) {
      expect(await setArea(owner, id, db), id).toEqual({ ok: false, reason: 'not_a_place' });
    }
    // A refused place leaves the last good one as it was.
    expect((await areaOf(owner.accountId, db))?.placeId).toBe(places[AREA_TIERS[AREA_TIERS.length - 1]]);
  });

  it('stores what a place that is no longer current became', async () => {
    if (!moved) return; // a pub with no merged places: nothing to check
    const owner = await account();
    const result = await setArea(owner, moved.placeId, db);
    expect(result).toMatchObject({ ok: true, area: { placeId: moved.successorId } });
    const [row] = await db<{ area_place_id: string }[]>`select area_place_id from app.account where account_id = ${owner.accountId}`;
    expect(row.area_place_id).toBe(moved.successorId);
  });

  it('a place already followed is not followed twice, and a follow "here now" made becomes one made by hand', async () => {
    const owner = await account();
    await db`insert into app.follow (identity_id, kind, target_id, account_id, auto) values (${owner.identityId}, 'place', ${places.district}, ${owner.accountId}, true)`;
    expect(await setArea(owner, places.district, db)).toMatchObject({ ok: true, followed: true });
    expect(await placeFollows(owner.accountId)).toEqual([{ target_id: places.district, auto: false }]);
  });

  it('a follow the device made before signing in counts as the account\'s', async () => {
    const owner = await account();
    await db`insert into app.follow (identity_id, kind, target_id) values (${owner.identityId}, 'place', ${places.union})`;
    expect(await setArea(owner, places.union, db)).toMatchObject({ ok: true, followed: true });
    const [{ n }] = await db<{ n: number }[]>`select count(*)::int as n from app.follow where identity_id = ${owner.identityId} and target_id = ${places.union}`;
    expect(n).toBe(1);
  });

  it('at the cap of follows the area is kept and not followed', async () => {
    const owner = await account();
    const filler = Array.from({ length: MAX_FOLLOWS }, (_, i) => `T-${900000000 + i}`);
    await db`insert into app.follow (identity_id, kind, target_id, account_id)
             select ${owner.identityId}, 'work', t, ${owner.accountId} from unnest(${filler}::text[]) t`;
    expect(await setArea(owner, places.upazila, db)).toMatchObject({ ok: true, followed: false, area: { placeId: places.upazila } });
    expect(await placeFollows(owner.accountId)).toEqual([]);
    expect((await areaOf(owner.accountId, db))?.placeId).toBe(places.upazila);
  });

  it('clearing the area does not unfollow, and unfollowing does not clear the area', async () => {
    const owner = await account();
    await setArea(owner, places.upazila, db);
    expect(await setArea(owner, null, db)).toEqual({ ok: true, area: null, followed: false });
    expect(await areaOf(owner.accountId, db)).toBeNull();
    expect(await placeFollows(owner.accountId)).toHaveLength(1);

    await setArea(owner, places.district, db);
    await db`delete from app.follow where account_id = ${owner.accountId} and target_id = ${places.district}`;
    expect((await areaOf(owner.accountId, db))?.placeId).toBe(places.district);
  });

  it('refuses an account that is not there, or blocked', async () => {
    const ghost = { accountId: randomBytes(16).toString('base64url'), identityId: (await account()).identityId };
    expect(await setArea(ghost, places.upazila, db)).toEqual({ ok: false, reason: 'not_found' });
    const owner = await account();
    await db`update app.account set blocked_at = now(), block_reason = 'e2e test' where account_id = ${owner.accountId}`;
    expect(await setArea(owner, places.upazila, db)).toEqual({ ok: false, reason: 'blocked' });
    expect(await areaOf(owner.accountId, db)).toBeNull();
  });
});

describe('the place DeshMap opens on', () => {
  it('is nothing for an account without an area, or no account', async () => {
    const owner = await account();
    expect(await startPlaceOf(owner.accountId, db)).toBeNull();
    expect(await startPlaceOf(randomBytes(16).toString('base64url'), db)).toBeNull();
  });

  it('is the area, with what the map needs to move there', async () => {
    const owner = await account();
    await setArea(owner, places.upazila, db);
    const start = await startPlaceOf(owner.accountId, db);
    expect(start).toMatchObject({ placeId: places.upazila, tier: 'upazila' });
    expect(start!.nameBn.length).toBeGreaterThan(0);
    expect(start!.nameEn.length).toBeGreaterThan(0);
    expect(start!.bbox).toHaveLength(4);
    // Only what the map's "last place" holds: never a position of the member.
    expect(Object.keys(start!).sort()).toEqual(['bbox', 'nameBn', 'nameEn', 'placeId', 'tier']);
  });

  it('is the "here now" place while that is on and set, else the area', async () => {
    const owner = await account();
    await setArea(owner, places.upazila, db);
    await db`update app.account set here_on = true, here_place_id = ${places.union}, here_set_at = now() where account_id = ${owner.accountId}`;
    expect((await startPlaceOf(owner.accountId, db))?.placeId).toBe(places.union);
    await db`update app.account set here_on = false where account_id = ${owner.accountId}`;
    expect((await startPlaceOf(owner.accountId, db))?.placeId).toBe(places.upazila);
    await db`update app.account set here_on = true, here_place_id = null where account_id = ${owner.accountId}`;
    expect((await startPlaceOf(owner.accountId, db))?.placeId).toBe(places.upazila);
  });

  it('is what a stored place became after a rebuild, and nothing when it is gone', async () => {
    const owner = await account();
    if (moved) {
      await db`update app.account set area_place_id = ${moved.placeId} where account_id = ${owner.accountId}`;
      expect((await startPlaceOf(owner.accountId, db))?.placeId).toBe(moved.successorId);
    }
    await db`update app.account set area_place_id = 'U-99999999' where account_id = ${owner.accountId}`;
    expect(await startPlaceOf(owner.accountId, db)).toBeNull();
  });
});
