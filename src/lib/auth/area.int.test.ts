// The member's area (network step 2, PLAN §2 l; B15, B16): places read from the live `pub`, the
// account and its follows written to deshmap_test (src/test/db.ts). Accounts are made up here.

import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testSql } from '../../test/db';
import { sql as live, type Sql } from '../db';
import { applyFollowOps } from '../follow/store';
import { MAX_FOLLOWS } from '../follow/types';
import { createIdentity } from '../identity';
import { contactKeys } from './contact';
import { AREA_TIERS, areaOf, hereOf, setArea, setHere, startPlaceOf } from './area';
import { storePosition } from './position';
import { columnsHolding } from './testing/in-clear';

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

describe('"Keep my area where I am": the "here now" place (B31, B34)', () => {
  const keys = contactKeys(randomBytes(32).toString('hex'));
  /** Made up, with digits nobody would write by chance. */
  const ODD = { lat: 23.6789012345, lng: 90.5432109876, accuracy: 21.5, at: Date.now() };
  async function here(accountId: string) {
    const [row] = await db<{ here_on: boolean; here_place_id: string | null; here_set_at: Date | null }[]>`
      select here_on, here_place_id, here_set_at from app.account where account_id = ${accountId}`;
    return row;
  }

  it('is off until the member turns it on, and a place is refused while off', async () => {
    const owner = await account();
    expect(await hereOf(owner.accountId, db)).toEqual({ on: false, place: null, setAt: null });
    expect(await setHere(owner, { placeId: places.upazila }, db)).toEqual({ ok: false, reason: 'here_off' });
    expect(await placeFollows(owner.accountId)).toEqual([]);
    expect(await setHere(owner, { on: true }, db)).toEqual({ ok: true, on: true, place: null, followed: false });
    expect(await hereOf(owner.accountId, db)).toEqual({ on: true, place: null, setAt: null });
  });

  it('on: the place is stored with its time and followed `auto`; the area stays as it was', async () => {
    const owner = await account();
    await setArea(owner, places.district, db);
    await setHere(owner, { on: true }, db);
    const result = await setHere(owner, { placeId: places.upazila }, db);
    expect(result).toMatchObject({ ok: true, on: true, followed: true, place: { placeId: places.upazila, tier: 'upazila' } });
    const row = await here(owner.accountId);
    expect(row.here_place_id).toBe(places.upazila);
    expect(Date.now() - row.here_set_at!.getTime()).toBeLessThan(60_000);
    expect(await hereOf(owner.accountId, db)).toMatchObject({ on: true, place: { placeId: places.upazila }, setAt: row.here_set_at!.toISOString() });
    expect(await placeFollows(owner.accountId)).toEqual(
      [
        { target_id: places.district, auto: false },
        { target_id: places.upazila, auto: true },
      ].sort((a, b) => a.target_id.localeCompare(b.target_id)),
    );
    expect((await areaOf(owner.accountId, db))?.placeId).toBe(places.district);
    expect((await startPlaceOf(owner.accountId, db))?.placeId).toBe(places.upazila);
  });

  it('a new place replaces it and the old `auto` follow is gone; the same place again changes nothing but the time', async () => {
    const owner = await account();
    await setHere(owner, { on: true }, db);
    await setHere(owner, { placeId: places.upazila }, db);
    await setHere(owner, { placeId: places.union }, db);
    expect(await placeFollows(owner.accountId)).toEqual([{ target_id: places.union, auto: true }]);
    expect((await here(owner.accountId)).here_place_id).toBe(places.union);
    const before = (await here(owner.accountId)).here_set_at!;
    expect(await setHere(owner, { placeId: places.union }, db)).toMatchObject({ ok: true, followed: true });
    expect(await placeFollows(owner.accountId)).toEqual([{ target_id: places.union, auto: true }]);
    expect((await here(owner.accountId)).here_set_at!.getTime()).toBeGreaterThanOrEqual(before.getTime());
  });

  it('an old place followed by hand stays when the member moves on', async () => {
    const owner = await account();
    await db`insert into app.follow (identity_id, kind, target_id, account_id) values (${owner.identityId}, 'place', ${places.upazila}, ${owner.accountId})`;
    await setHere(owner, { on: true }, db);
    expect(await setHere(owner, { placeId: places.upazila }, db)).toMatchObject({ ok: true, followed: true });
    expect(await placeFollows(owner.accountId)).toEqual([{ target_id: places.upazila, auto: false }]);
    await setHere(owner, { placeId: places.union }, db);
    expect(await placeFollows(owner.accountId)).toEqual(
      [
        { target_id: places.union, auto: true },
        { target_id: places.upazila, auto: false },
      ].sort((a, b) => a.target_id.localeCompare(b.target_id)),
    );
  });

  it('the hand-chosen area stays followed when it was also "here", whichever came first', async () => {
    const first = await account();
    await setArea(first, places.upazila, db);
    await setHere(first, { on: true }, db);
    await setHere(first, { placeId: places.upazila }, db);
    await setHere(first, { placeId: places.union }, db);
    expect((await placeFollows(first.accountId)).find((f) => f.target_id === places.upazila)).toEqual({ target_id: places.upazila, auto: false });

    const second = await account();
    await setHere(second, { on: true }, db);
    await setHere(second, { placeId: places.upazila }, db);
    await setArea(second, places.upazila, db);
    await setHere(second, { placeId: places.union }, db);
    expect((await placeFollows(second.accountId)).find((f) => f.target_id === places.upazila)).toEqual({ target_id: places.upazila, auto: false });
    await setHere(second, { on: false }, db);
    expect(await placeFollows(second.accountId)).toEqual([{ target_id: places.upazila, auto: false }]);
  });

  it('at the cap of follows the place is kept and not followed', async () => {
    const owner = await account();
    const filler = Array.from({ length: MAX_FOLLOWS }, (_, i) => `T-${910000000 + i}`);
    await db`insert into app.follow (identity_id, kind, target_id, account_id)
             select ${owner.identityId}, 'work', t, ${owner.accountId} from unnest(${filler}::text[]) t`;
    await setHere(owner, { on: true }, db);
    expect(await setHere(owner, { placeId: places.upazila }, db)).toMatchObject({ ok: true, followed: false, place: { placeId: places.upazila } });
    expect(await placeFollows(owner.accountId)).toEqual([]);
    expect((await here(owner.accountId)).here_place_id).toBe(places.upazila);
  });

  it('off clears the place, the `auto` follow and the stored position, in the same call; follows by hand stay', async () => {
    const owner = await account();
    await setArea(owner, places.district, db);
    await setHere(owner, { on: true }, db);
    await setHere(owner, { placeId: places.upazila }, db);
    await storePosition(owner.accountId, ODD, { db, keys });
    expect(await setHere(owner, { on: false }, db)).toEqual({ ok: true, on: false, place: null, followed: false, deleted: true });
    expect(await here(owner.accountId)).toEqual({ here_on: false, here_place_id: null, here_set_at: null });
    expect(await placeFollows(owner.accountId)).toEqual([{ target_id: places.district, auto: false }]);
    const [{ n }] = await db<{ n: number }[]>`select count(*)::int as n from app.member_position where account_id = ${owner.accountId}`;
    expect(n).toBe(0);
    // No position is left anywhere: not in clear, and not locked either (the row is gone).
    for (const needle of [String(ODD.lat).slice(0, 9), String(ODD.lng).slice(0, 9)]) {
      expect(await columnsHolding(db, needle)).toEqual([]);
    }
    expect(await columnsHolding(db, owner.accountId)).not.toContain('member_position.account_id');
    expect((await startPlaceOf(owner.accountId, db))?.placeId).toBe(places.district);
    // Off again: nothing to delete.
    expect(await setHere(owner, { on: false }, db)).toMatchObject({ ok: true, on: false, deleted: false });
  });

  it('a blocked member cannot turn it on or move it, but can turn it off; a missing account is refused', async () => {
    const owner = await account();
    await setHere(owner, { on: true }, db);
    await setHere(owner, { placeId: places.upazila }, db);
    await db`update app.account set blocked_at = now(), block_reason = 'e2e test' where account_id = ${owner.accountId}`;
    expect(await setHere(owner, { on: true }, db)).toEqual({ ok: false, reason: 'blocked' });
    expect(await setHere(owner, { placeId: places.union }, db)).toEqual({ ok: false, reason: 'blocked' });
    expect((await here(owner.accountId)).here_place_id).toBe(places.upazila);
    expect(await setHere(owner, { on: false }, db)).toMatchObject({ ok: true, on: false });
    expect(await placeFollows(owner.accountId)).toEqual([]);

    const ghost = { accountId: randomBytes(16).toString('base64url'), identityId: owner.identityId };
    expect(await setHere(ghost, { on: true }, db)).toEqual({ ok: false, reason: 'not_found' });
    expect(await setHere(ghost, { on: false }, db)).toEqual({ ok: false, reason: 'not_found' });
  });

  it('a follow by hand of the place "here" follows makes it the member\'s own: off and moving on leave it (C9b)', async () => {
    const at = new Date().toISOString();
    // Off.
    const owner = await account();
    await setHere(owner, { on: true }, db);
    await setHere(owner, { placeId: places.upazila }, db);
    expect(await placeFollows(owner.accountId)).toEqual([{ target_id: places.upazila, auto: true }]);
    await applyFollowOps(db, owner, [{ op: 'add', kind: 'place', id: places.upazila, at }], { byHand: true });
    expect(await placeFollows(owner.accountId)).toEqual([{ target_id: places.upazila, auto: false }]);
    await setHere(owner, { on: false }, db);
    expect(await placeFollows(owner.accountId)).toEqual([{ target_id: places.upazila, auto: false }]);

    // Moving on to another place.
    const mover = await account();
    await setHere(mover, { on: true }, db);
    await setHere(mover, { placeId: places.upazila }, db);
    await applyFollowOps(db, mover, [{ op: 'add', kind: 'place', id: places.upazila, at }], { byHand: true });
    await setHere(mover, { placeId: places.union }, db);
    expect(await placeFollows(mover.accountId)).toEqual(
      [{ target_id: places.upazila, auto: false }, { target_id: places.union, auto: true }].sort((a, b) => a.target_id.localeCompare(b.target_id)),
    );
  });

  it('the whole list sent again (alerts, a device syncing) is not a follow by hand: the `auto` mark stays', async () => {
    const at = new Date().toISOString();
    const owner = await account();
    await setHere(owner, { on: true }, db);
    await setHere(owner, { placeId: places.upazila }, db);
    await applyFollowOps(db, owner, [{ op: 'add', kind: 'place', id: places.upazila, at }]);
    expect(await placeFollows(owner.accountId)).toEqual([{ target_id: places.upazila, auto: true }]);
    await setHere(owner, { on: false }, db);
    expect(await placeFollows(owner.accountId)).toEqual([]);
  });

  it('a device that starts syncing again re-sends its list as re-sends: an automatic follow stays automatic (C15 item 39)', async () => {
    const at = new Date().toISOString();
    const owner = await account();
    await setHere(owner, { on: true }, db);
    await setHere(owner, { placeId: places.upazila }, db);
    // POST /api/follow passes byHand; the op itself says it is the list sent again.
    await applyFollowOps(db, owner, [{ op: 'add', kind: 'place', id: places.upazila, at, resend: true }], { byHand: true });
    expect(await placeFollows(owner.accountId)).toEqual([{ target_id: places.upazila, auto: true }]);
    await setHere(owner, { on: false }, db);
    expect(await placeFollows(owner.accountId)).toEqual([]);
  });

  it('refuses what cannot be an area', async () => {
    const owner = await account();
    await setHere(owner, { on: true }, db);
    for (const id of [places.division, 'BD', 'U-99999999', '<script>']) {
      expect(await setHere(owner, { placeId: id }, db), id).toEqual({ ok: false, reason: 'not_a_place' });
    }
    expect((await here(owner.accountId)).here_place_id).toBeNull();
  });
});
