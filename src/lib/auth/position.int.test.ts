// A member's position (network step 2, B30, B32; PLAN §2 m): stored locked in deshmap_test
// (src/test/db.ts), its place found in the live `pub`. Accounts are made up here; every point is
// made up (a point on the surface of a union's outline, computed at run time, or plainly in the sea).

import { randomBytes } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { testDatabaseUrl, testSql } from '../../test/db';
import { nearestPlace, placeAtPoint } from '../contrib/places';
import { sql as live, type Sql } from '../db';
import { createIdentity } from '../identity';
import { contactKeys, unlock } from './contact';
import { setArea, setHere } from './area';
import { deletePosition, placeOfPosition, positionInfo, receivePosition, storePosition, type Position } from './position';
import { columnsHolding } from './testing/in-clear';

vi.mock('../contrib/places', async (importOriginal) => {
  const places = await importOriginal<typeof import('../contrib/places')>();
  return { ...places, placeAtPoint: vi.fn(places.placeAtPoint), nearestPlace: vi.fn(places.nearestPlace) };
});

const db = testSql() as unknown as Sql;
// Room for a request, a delete and the test's own blocking transaction at once (C16 A3).
const wide = postgres(testDatabaseUrl(), { max: 6, onnotice: () => {} }) as unknown as Sql;
const keys = contactKeys(randomBytes(32).toString('hex'));
const accounts: string[] = [];
const identities: string[] = [];

/** Made up, with digits nobody would write by chance; inside Bangladesh's box. */
const ODD: Position = { lat: 23.4567891234, lng: 90.1234567891, accuracy: 17.25, at: Date.now() };
/** The Bay of Bengal, inside the box but in no place. */
const SEA = { lat: 21.0, lng: 90.0 };

let inland: { lng: number; lat: number; unionId: string; upazilaId: string; districtId: string };

async function account(): Promise<{ accountId: string; identityId: string }> {
  const accountId = randomBytes(16).toString('base64url');
  await db`insert into app.account (account_id, display_name, webauthn_user_id) values (${accountId}, ${`e2e position ${randomBytes(3).toString('hex')}`}, ${randomBytes(32).toString('base64url')})`;
  accounts.push(accountId);
  const identity = await createIdentity(db);
  identities.push(identity.identityId);
  return { accountId, identityId: identity.identityId };
}

async function rows(accountId: string): Promise<{ locked: Buffer; sent_at: Date }[]> {
  return db<{ locked: Buffer; sent_at: Date }[]>`select locked, sent_at from app.member_position where account_id = ${accountId}`;
}

const body = (p: { lat: number; lng: number }, extra: Record<string, unknown> = {}) => ({ lat: p.lat, lng: p.lng, accuracy: 12, at: Date.now(), use: 'area', ...extra });

beforeAll(async () => {
  // A point inside exactly one union (or pourashava) and one upazila (or city corporation).
  const [p] = await live<{ union_id: string; upazila_id: string; district_id: string; lng: number; lat: number }[]>`
    select u.place_id as union_id, z.place_id as upazila_id, z.district_id, st_x(x.pt) as lng, st_y(x.pt) as lat
      from pub.place u join pub.place z on z.place_id = u.parent_id
      cross join lateral (select st_pointonsurface(st_intersection(u.geom, z.geom)) as pt) x
     where u.tier = 'union' and u.status = 'current' and u.geom is not null
       and z.tier = 'upazila' and z.status = 'current' and z.geom is not null
       and (select count(*) from pub.place o where o.status = 'current' and o.geom is not null
               and o.tier in ('union', 'pourashava', 'upazila', 'city_corporation') and st_intersects(o.geom, x.pt)) = 2
     order by u.place_id limit 1`;
  if (!p) throw new Error('no union in pub to place a made-up point in');
  inland = { lng: p.lng, lat: p.lat, unionId: p.union_id, upazilaId: p.upazila_id, districtId: p.district_id };
  const [sea] = await live<{ n: number }[]>`select count(*)::int as n from pub.place where geom is not null and st_intersects(geom, st_setsrid(st_makepoint(${SEA.lng}, ${SEA.lat}), 4326))`;
  if (sea.n !== 0) throw new Error('the sea point lies in a place: choose another');
});

afterAll(async () => {
  await db`delete from app.follow where account_id = any(${accounts}::text[])`;
  await db`delete from app.account where account_id = any(${accounts}::text[])`;
  await db`delete from app.identity where identity_id = any(${identities}::text[])`;
  await wide.end({ timeout: 5 });
  await db.end({ timeout: 5 });
});

describe('the stored position (B32)', () => {
  it('unlocks to what was sent, and only as a position', async () => {
    const { accountId } = await account();
    await storePosition(accountId, ODD, { db, keys });
    const [row] = await rows(accountId);
    expect(row.locked[0]).toBe(keys.version);
    expect(JSON.parse(unlock('position', row.locked, keys))).toEqual(ODD);
    expect(() => unlock('email', row.locked, keys)).toThrow();
    expect(await positionInfo(accountId, db)).toEqual({ sentAt: row.sent_at.toISOString() });
  });

  it('a newer one replaces it: one row, no track', async () => {
    const { accountId } = await account();
    await storePosition(accountId, ODD, { db, keys });
    const [first] = await rows(accountId);
    const later: Position = { lat: 24.1, lng: 89.9, accuracy: 40, at: Date.now() + 1_000 };
    await storePosition(accountId, later, { db, keys });
    const after = await rows(accountId);
    expect(after).toHaveLength(1);
    expect(JSON.parse(unlock('position', after[0].locked, keys))).toEqual(later);
    expect(after[0].sent_at.getTime()).toBeGreaterThanOrEqual(first.sent_at.getTime());
    expect(after[0].locked.equals(first.locked)).toBe(false);
  });

  it('no column holds the coordinates in clear', async () => {
    const owner = await account();
    await storePosition(owner.accountId, ODD, { db, keys });
    // The search finds what is there: the account id as text, the locked bytes as bytes.
    expect(await columnsHolding(db, owner.accountId)).toContain('member_position.account_id');
    const [{ locked }] = await rows(owner.accountId);
    expect(await columnsHolding(db, locked.subarray(1, 13))).toEqual(['member_position.locked']);

    for (const needle of ['23.4567891', '90.1234567', '4567891234', '1234567891', '23.45678', '90.12345']) {
      expect(await columnsHolding(db, needle), needle).toEqual([]);
      expect(await columnsHolding(db, Buffer.from(needle)), `${needle} as bytes`).toEqual([]);
    }

    // And through the whole receive, with the made-up inland point: area, follow, position.
    const other = await account();
    expect(await receivePosition(other, body(inland), { db, keys })).toMatchObject({ ok: true });
    for (const value of [inland.lat, inland.lng]) {
      const needle = String(value).slice(0, String(value).indexOf('.') + 7);
      expect(await columnsHolding(db, needle), needle).toEqual([]);
      expect(await columnsHolding(db, Buffer.from(needle)), `${needle} as bytes`).toEqual([]);
    }
  });

  it('deleting it leaves no row, and turns "keep my area where I am" off', async () => {
    const { accountId } = await account();
    await db`update app.account set here_on = true where account_id = ${accountId}`;
    await storePosition(accountId, ODD, { db, keys });
    expect(await deletePosition(accountId, db)).toBe(true);
    expect(await rows(accountId)).toEqual([]);
    expect(await positionInfo(accountId, db)).toBeNull();
    const [a] = await db<{ here_on: boolean }[]>`select here_on from app.account where account_id = ${accountId}`;
    expect(a.here_on).toBe(false);
    expect(await deletePosition(accountId, db)).toBe(false);
  });

  it('goes with the account', async () => {
    const { accountId } = await account();
    await storePosition(accountId, ODD, { db, keys });
    await db`delete from app.account where account_id = ${accountId}`;
    expect(await rows(accountId)).toEqual([]);
  });
});

describe('a point just outside every outline (network step 3, C12)', () => {
  /** 300 m south of the southernmost point of an outline on the coast or the border, where no outline is. */
  let edge: { lng: number; lat: number };
  /** The upazila or city corporation nearest to it, looked for in another way than the code does. */
  let nearest: { place_id: string; district_id: string; metres: number };
  beforeAll(async () => {
    const [p] = await live<{ lng: number; lat: number }[]>`
      select st_x(x.pt) as lng, st_y(x.pt) as lat
        from (select geom from pub.place where tier = 'upazila' and status = 'current' and st_ymin(geom) > 20.7 order by st_ymin(geom) limit 12) z
        cross join lateral (select st_translate(d.geom, 0, -300 / 110600.0) as pt from st_dumppoints(z.geom) d order by st_y(d.geom) limit 1) x
       where not exists (select 1 from pub.place o where o.geom is not null and st_intersects(o.geom, x.pt))
       limit 1`;
    if (!p) throw new Error('no edge in pub to place a made-up point at');
    edge = p;
    [nearest] = await live<{ place_id: string; district_id: string; metres: number }[]>`
      select place_id, district_id, st_distance(geom::geography, st_setsrid(st_makepoint(${p.lng}, ${p.lat}), 4326)::geography) as metres
        from pub.place where tier in ('upazila', 'city_corporation') and status = 'current' and geom is not null order by metres limit 1`;
  });
  const placed = (point: { lng: number; lat: number }, nearM?: number) => placeOfPosition({ ...point, accuracy: 10, at: Date.now() }, live, nearM === undefined ? {} : { nearM });
  const nowhere = { unionId: null, upazilaId: null, districtId: null };

  it('has the nearest upazila within the distance asked for, and no union', async () => {
    expect(nearest.metres).toBeGreaterThan(20);
    expect(nearest.metres).toBeLessThan(310);
    const found = { unionId: null, upazilaId: nearest.place_id, districtId: nearest.district_id };
    expect(await placed(edge, nearest.metres + 2)).toEqual(found);
    expect(await placed(edge, nearest.metres - 2)).toEqual(nowhere);
    expect(await placed(edge, 5_000)).toEqual(found);
    expect(await placed(SEA, 5_000)).toEqual(nowhere);
  });

  it('has none when nobody asked for the nearest: a member’s area stays as it was (B30)', async () => {
    expect(await placed(edge)).toEqual(nowhere);
  });

  it('changes nothing for a point that an outline holds', async () => {
    expect(await placed(inland, 5_000)).toEqual({ unionId: inland.unionId, upazilaId: inland.upazilaId, districtId: inland.districtId });
  });
});

describe('receiving a position for the area (B30)', () => {
  it('finds the place on the server', async () => {
    expect(await placeOfPosition({ ...inland, accuracy: 10, at: Date.now() })).toEqual({
      unionId: inland.unionId,
      upazilaId: inland.upazilaId,
      districtId: inland.districtId,
    });
    expect(await placeOfPosition({ ...SEA, accuracy: 10, at: Date.now() })).toEqual({ unionId: null, upazilaId: null, districtId: null });
    // The server has been told to write no values into its log by the time the point is sent, to either lookup.
    const told: unknown[] = [];
    const look = async (tx?: Sql) => {
      told.push(...(await tx!`select current_setting('log_parameter_max_length') as slow, current_setting('log_parameter_max_length_on_error') as failed`));
      return { unionId: null, upazilaId: null, districtId: null };
    };
    vi.mocked(placeAtPoint).mockImplementationOnce((_lng, _lat, tx) => look(tx));
    vi.mocked(nearestPlace).mockImplementationOnce((_lng, _lat, _metres, tx) => look(tx));
    await placeOfPosition(ODD, undefined, { nearM: 1 });
    expect(told).toEqual([{ slow: '0', failed: '0' }, { slow: '0', failed: '0' }]);
  });

  it('sets the upazila as the area, follows it, offers the union and keeps the position', async () => {
    const owner = await account();
    const result = await receivePosition(owner, body(inland), { db, keys });
    expect(result).toMatchObject({
      ok: true,
      use: 'area',
      followed: true,
      area: { placeId: inland.upazilaId, tier: 'upazila' },
      union: { placeId: inland.unionId, tier: 'union' },
    });
    const [a] = await db<{ area_place_id: string }[]>`select area_place_id from app.account where account_id = ${owner.accountId}`;
    expect(a.area_place_id).toBe(inland.upazilaId);
    const follows = await db<{ target_id: string }[]>`select target_id from app.follow where account_id = ${owner.accountId} and kind = 'place'`;
    expect(follows.map((f) => f.target_id)).toEqual([inland.upazilaId]);
    const [row] = await rows(owner.accountId);
    expect(JSON.parse(unlock('position', row.locked, keys))).toMatchObject({ lat: inland.lat, lng: inland.lng, accuracy: 12 });
    // The answer carries places, never the point.
    expect(JSON.stringify(result)).not.toContain(String(inland.lat).slice(0, 7));
    expect(JSON.stringify(result)).not.toContain(String(inland.lng).slice(0, 7));
  });

  it('abroad, at sea, too coarse, too old or malformed: nothing stored, nothing changed', async () => {
    const owner = await account();
    const cases: [unknown, string][] = [
      [body(SEA), 'outside'],
      [body({ lat: 22.5, lng: 80.0 }), 'outside'],
      [body(inland, { accuracy: 2_500 }), 'too_coarse'],
      [body(inland, { at: Date.now() - 60 * 60_000 }), 'stale'],
      [body(inland, { extra: true }), 'invalid'],
      [body(inland, { use: 'elsewhere' }), 'invalid'],
      // "Keep my area where I am" is off.
      [body(inland, { use: 'here' }), 'here_off'],
    ];
    for (const [input, reason] of cases) {
      expect(await receivePosition(owner, input, { db, keys }), reason).toEqual({ ok: false, reason });
    }
    expect(await rows(owner.accountId)).toEqual([]);
    const [a] = await db<{ area_place_id: string | null }[]>`select area_place_id from app.account where account_id = ${owner.accountId}`;
    expect(a.area_place_id).toBeNull();
    expect(await db`select 1 from app.follow where account_id = ${owner.accountId}`).toHaveLength(0);
  });

  it('a blocked or missing account changes nothing', async () => {
    const owner = await account();
    await db`update app.account set blocked_at = now(), block_reason = 'test' where account_id = ${owner.accountId}`;
    expect(await receivePosition(owner, body(inland), { db, keys })).toEqual({ ok: false, reason: 'blocked' });
    expect(await rows(owner.accountId)).toEqual([]);
    const ghost = { accountId: randomBytes(16).toString('base64url'), identityId: owner.identityId };
    expect(await receivePosition(ghost, body(inland), { db, keys })).toEqual({ ok: false, reason: 'not_found' });
  });
});

describe('receiving a position for "here now" (B31)', () => {
  it('while on: the upazila becomes the "here now" place, followed `auto`; the area stays; one locked row', async () => {
    const owner = await account();
    const [other] = await live<{ place_id: string }[]>`select place_id from pub.place where tier = 'district' and status = 'current' and place_id <> ${inland.districtId} order by place_id limit 1`;
    await setArea(owner, other.place_id, db);
    await setHere(owner, { on: true }, db);
    const result = await receivePosition(owner, body(inland, { use: 'here' }), { db, keys });
    expect(result).toMatchObject({ ok: true, use: 'here', followed: true, here: { placeId: inland.upazilaId, tier: 'upazila' } });
    expect(JSON.stringify(result)).not.toContain(String(inland.lat).slice(0, 7));
    expect(JSON.stringify(result)).not.toContain(String(inland.lng).slice(0, 7));
    const [a] = await db<{ area_place_id: string; here_place_id: string }[]>`select area_place_id, here_place_id from app.account where account_id = ${owner.accountId}`;
    expect(a).toEqual({ area_place_id: other.place_id, here_place_id: inland.upazilaId });
    const follows = await db<{ target_id: string; auto: boolean }[]>`select target_id, auto from app.follow where account_id = ${owner.accountId} and kind = 'place' order by auto`;
    expect(follows).toEqual([
      { target_id: other.place_id, auto: false },
      { target_id: inland.upazilaId, auto: true },
    ]);
    expect(await receivePosition(owner, body(inland, { use: 'here', accuracy: 40 }), { db, keys })).toMatchObject({ ok: true, use: 'here' });
    expect(await rows(owner.accountId)).toHaveLength(1);
  });

  it('off deletes it, in the same call: no row, and no column holds the coordinates', async () => {
    const owner = await account();
    await setHere(owner, { on: true }, db);
    expect(await receivePosition(owner, body(inland, { use: 'here' }), { db, keys })).toMatchObject({ ok: true });
    expect(await rows(owner.accountId)).toHaveLength(1);
    expect(await setHere(owner, { on: false }, db)).toMatchObject({ ok: true, on: false, deleted: true });
    expect(await rows(owner.accountId)).toEqual([]);
    for (const needle of [String(inland.lat).slice(0, 8), String(inland.lng).slice(0, 8)]) {
      expect(await columnsHolding(db, needle), needle).toEqual([]);
    }
    expect(await db`select 1 from app.follow where account_id = ${owner.accountId}`).toHaveLength(0);
    // Off: the next one is refused and nothing is kept.
    expect(await receivePosition(owner, body(inland, { use: 'here' }), { db, keys })).toEqual({ ok: false, reason: 'here_off' });
    expect(await rows(owner.accountId)).toEqual([]);
  });

  it('the account page\'s delete also turns it off and clears the "here now" place', async () => {
    const owner = await account();
    await setHere(owner, { on: true }, db);
    await receivePosition(owner, body(inland, { use: 'here' }), { db, keys });
    expect(await deletePosition(owner.accountId, db)).toBe(true);
    const [a] = await db<{ here_on: boolean; here_place_id: string | null }[]>`select here_on, here_place_id from app.account where account_id = ${owner.accountId}`;
    expect(a).toEqual({ here_on: false, here_place_id: null });
    expect(await db`select 1 from app.follow where account_id = ${owner.accountId}`).toHaveLength(0);
  });
});

/** Waits until a statement of this database matching `like` waits for a lock (another statement holds it). */
async function waitingOn(like: string): Promise<void> {
  for (let i = 0; i < 200; i++) {
    const [{ n }] = await db<{ n: number }[]>`
      select count(*)::int as n from pg_stat_activity
       where datname = current_database() and wait_event_type = 'Lock' and query ilike ${like}`;
    if (n > 0) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`nothing waited on ${like}`);
}

/**
 * The client `db`, and every transaction begun on it, with one change: the statement that writes
 * app.member_position first says it is there (`reached`) and waits for `gate`.
 */
function heldAtStore(db: Sql, gate: Promise<void>, reached: () => void): Sql {
  return new Proxy(db, {
    apply(target, self, args: unknown[]) {
      const text = Array.isArray(args[0]) ? (args[0] as string[]).join('') : '';
      if (!text.includes('insert into app.member_position')) return Reflect.apply(target, self, args);
      reached();
      return gate.then(() => Reflect.apply(target, self, args));
    },
    get(target, prop) {
      if (prop === 'begin') return (fn: (tx: Sql) => unknown) => target.begin((tx) => fn(heldAtStore(tx as unknown as Sql, gate, reached)));
      const value = Reflect.get(target, prop);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as Sql;
}

/** A transaction of the test's own, held open until `release` is called. */
function holding(work: (tx: Sql) => Promise<unknown>): { ready: Promise<void>; release: () => void; done: Promise<unknown> } {
  let release!: () => void;
  let ready!: () => void;
  const readyP = new Promise<void>((r) => (ready = r));
  const gate = new Promise<void>((r) => (release = r));
  let failed: unknown = null;
  const done = wide
    .begin(async (tx) => {
      await work(tx as unknown as Sql);
      ready();
      await gate;
      // Rolled back: the blocker leaves nothing behind.
      throw new Error('rollback');
    })
    .catch((e) => {
      if (!(e instanceof Error && e.message === 'rollback')) failed = e;
      ready();
    });
  return { ready: readyP.then(() => { if (failed) throw failed; }), release, done };
}

// Review m5: "Where I am now" stored the position outside the account lock, so "Delete it" pressed
// in between left a position stored after the member deleted it.
describe('"Where I am now" and "Delete it" at the same moment (C16 A3)', () => {
  it('a delete pressed while a position is being kept waits for it, and then leaves none', async () => {
    const owner = await account();
    // The test holds the store back at the moment it is about to write (`reached`), until `open`.
    let open!: () => void;
    let reached!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const atStore = new Promise<void>((r) => (reached = r));
    const received = receivePosition(owner, body(inland), { db: heldAtStore(wide, gate, reached), keys });
    await atStore;
    let deleteDone = false;
    const deleted = deletePosition(owner.accountId, wide).then((r) => ((deleteDone = true), r));
    // The delete cannot finish while the position is half kept: it waits for the account.
    await new Promise((r) => setTimeout(r, 300));
    const finishedEarly = deleteDone;
    open();
    expect(await received).toMatchObject({ ok: true, use: 'area' });
    await deleted;
    expect(finishedEarly).toBe(false);
    expect(await rows(owner.accountId)).toEqual([]);
  });

  it('a position that comes while a delete is under way is kept after it (the newer press wins)', async () => {
    const owner = await account();
    await storePosition(owner.accountId, ODD, { db, keys });
    // The test holds the delete back: it locks the stored row, so the delete waits on it.
    const blocker = holding((tx) => tx`select 1 from app.member_position where account_id = ${owner.accountId} for update`);
    await blocker.ready;
    const deleted = deletePosition(owner.accountId, wide);
    await waitingOn('%delete from app.member_position%');
    const received = receivePosition(owner, body(inland), { db: wide, keys });
    await new Promise((r) => setTimeout(r, 300));
    blocker.release();
    await blocker.done;
    expect(await deleted).toBe(true);
    expect(await received).toMatchObject({ ok: true, use: 'area' });
    const [row] = await rows(owner.accountId);
    expect(JSON.parse(unlock('position', row.locked, keys))).toMatchObject({ lat: inland.lat, lng: inland.lng });
  });
});
