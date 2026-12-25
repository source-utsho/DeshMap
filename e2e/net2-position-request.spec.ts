import { randomInt } from 'node:crypto';
import type { Sql } from '../src/lib/db';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { columnsHolding } from '../src/lib/auth/testing/in-clear';
import { e2eDb } from '../src/lib/contrib/testing/e2e';
import { expect, OWN_PAGE, test } from './fixtures';

// Network step 2 (sign-up), card C8 part a: the address /api/auth/position at request level (B30,
// B32; PLAN §2 m). The button "Where I am now" and its words are part b (e2e/net2-position.spec.ts).
// Run with E2E_NET2=1. The server writes to the live `app` schema: every account here is made by
// this spec (e2eAccount, names "e2e…") and removed by it, and each test sends a made-up network
// address of its own (198.51.100.0/24). The point is made up: a point on the surface of a union's
// outline, computed from pub at run time; nothing in this file is anybody's place.

const PATH = '/api/auth/position';

const made: E2eAccount[] = [];
async function member(): Promise<E2eAccount> {
  const account = await e2eAccount();
  made.push(account);
  return account;
}

test.afterEach(async () => {
  await cleanSignup({ accounts: made.map((a) => a.accountId), details: made.map((a) => ({ way: a.way, detail: a.detail })) });
  made.length = 0;
});

const address = () => `198.51.100.${randomInt(1, 255)}`;

let inland: { lng: number; lat: number; unionId: string; upazilaId: string } | null = null;
async function point(): Promise<{ lng: number; lat: number; unionId: string; upazilaId: string }> {
  if (inland) return inland;
  const [p] = await e2eDb()<{ union_id: string; upazila_id: string; lng: number; lat: number }[]>`
    select u.place_id as union_id, z.place_id as upazila_id, st_x(x.pt) as lng, st_y(x.pt) as lat
      from pub.place u join pub.place z on z.place_id = u.parent_id
      cross join lateral (select st_pointonsurface(st_intersection(u.geom, z.geom)) as pt) x
     where u.tier = 'union' and u.status = 'current' and u.geom is not null
       and z.tier = 'upazila' and z.status = 'current' and z.geom is not null
       and (select count(*) from pub.place o where o.status = 'current' and o.geom is not null
               and o.tier in ('union', 'pourashava', 'upazila', 'city_corporation') and st_intersects(o.geom, x.pt)) = 2
     order by u.place_id desc limit 1`;
  if (!p) throw new Error('no union in pub to place a made-up point in');
  inland = { lng: p.lng, lat: p.lat, unionId: p.union_id, upazilaId: p.upazila_id };
  return inland;
}

/** Six decimals of a coordinate: what would show if it were kept or written anywhere in clear. */
const digits = (x: number) => String(x).slice(0, String(x).indexOf('.') + 7);

const send = (p: { lat: number; lng: number }, extra: Record<string, unknown> = {}) => ({ lat: p.lat, lng: p.lng, accuracy: 14, at: Date.now(), use: 'area', ...extra });

async function stored(accountId: string): Promise<{ locked: Buffer; sent_at: Date }[]> {
  return e2eDb()<{ locked: Buffer; sent_at: Date }[]>`select locked, sent_at from app.member_position where account_id = ${accountId}`;
}

test.describe('a member’s position, the address', () => {
  test.beforeEach(async ({ context }) => {
    const ip = address();
    await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
  });

  test('sets the upazila as the area, follows it, offers the union, keeps one locked row', async ({ context, baseURL }) => {
    const p = await point();
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const headers = { ...OWN_PAGE, origin: new URL(baseURL!).origin };

    const response = await context.request.post(PATH, { headers, data: send(p) });
    expect(response.status()).toBe(200);
    const answer = await response.json();
    expect(answer).toMatchObject({ ok: true, followed: true, area: { placeId: p.upazilaId, tier: 'upazila' }, union: { placeId: p.unionId, tier: 'union' } });
    const text = JSON.stringify(answer);
    expect(text).not.toContain(digits(p.lat));
    expect(text).not.toContain(digits(p.lng));

    const db = e2eDb();
    const [a] = await db<{ area_place_id: string }[]>`select area_place_id from app.account where account_id = ${account.accountId}`;
    expect(a.area_place_id).toBe(p.upazilaId);
    const follows = await db<{ target_id: string }[]>`select target_id from app.follow where account_id = ${account.accountId} and kind = 'place'`;
    expect(follows.map((f) => f.target_id)).toEqual([p.upazilaId]);
    const first = await stored(account.accountId);
    expect(first).toHaveLength(1);

    // A newer one replaces it.
    expect((await context.request.post(PATH, { headers, data: send(p, { accuracy: 30 }) })).status()).toBe(200);
    const second = await stored(account.accountId);
    expect(second).toHaveLength(1);
    expect(second[0].locked.equals(first[0].locked)).toBe(false);
  });

  test('the coordinates are in no address, limit or column', async ({ context, baseURL }) => {
    const p = await point();
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const headers = { ...OWN_PAGE, origin: new URL(baseURL!).origin };
    const sent: string[] = [];
    context.on('request', (r) => {
      if (r.url().includes(PATH)) sent.push(r.url());
    });
    expect((await context.request.post(PATH, { headers, data: send(p) })).status()).toBe(200);
    // Refused ones too: they reach the limits before they are refused.
    expect((await context.request.post(PATH, { headers, data: send(p, { accuracy: 5_000 }) })).status()).toBe(422);

    for (const url of sent) {
      expect(url).not.toContain(digits(p.lat));
      expect(url).not.toContain(digits(p.lng));
    }
    const db = e2eDb() as unknown as Sql;
    // Both limits counted these sends; their keys are the account id and the network address,
    // kept only as keyed hashes (src/lib/http/rate-limit.ts), and the search below covers them too.
    const buckets = await db<{ bucket: string }[]>`select distinct bucket from app.rate_limit where bucket like 'pos:%' and window_start > now() - interval '2 hours'`;
    expect(buckets.map((b) => b.bucket).sort()).toEqual(['pos:acct', 'pos:ip']);
    for (const needle of [digits(p.lat), digits(p.lng)]) {
      // Every column of every table of the live `app` schema, as text and as bytes.
      expect(await columnsHolding(db, needle), needle).toEqual([]);
      expect(await columnsHolding(db, Buffer.from(needle)), `${needle} as bytes`).toEqual([]);
    }
    expect(await columnsHolding(db, account.accountId)).toContain('member_position.account_id');
  });

  test('abroad, at sea, too coarse, too old or malformed: refused, nothing stored', async ({ context, baseURL }) => {
    const p = await point();
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const headers = { ...OWN_PAGE, origin: new URL(baseURL!).origin };
    const cases: [Record<string, unknown>, number, string][] = [
      [send({ lat: 21.0, lng: 90.0 }), 422, 'outside'],
      [send({ lat: 22.5, lng: 80.0 }), 422, 'outside'],
      [send(p, { accuracy: 2_500 }), 422, 'too_coarse'],
      [send(p, { at: Date.now() - 60 * 60_000 }), 422, 'stale'],
      [send(p, { extra: 1 }), 400, 'bad_request'],
      // "Keep my area where I am" is off for this member (C9).
      [send(p, { use: 'here' }), 409, 'here_off'],
      [{ lat: p.lat, lng: p.lng }, 400, 'bad_request'],
    ];
    for (const [data, status, type] of cases) {
      const response = await context.request.post(PATH, { headers, data });
      expect(response.status(), JSON.stringify({ status, type })).toBe(status);
      expect((await response.json()).type).toBe(type);
    }
    expect((await context.request.post(PATH, { headers: { ...headers, 'content-type': 'application/json' }, data: 'not json' })).status()).toBe(400);
    expect(await stored(account.accountId)).toEqual([]);
    const [a] = await e2eDb()<{ area_place_id: string | null }[]>`select area_place_id from app.account where account_id = ${account.accountId}`;
    expect(a.area_place_id).toBeNull();
  });

  test('only for the member signed in on this browser, from DeshMap’s own page', async ({ context, baseURL }) => {
    const p = await point();
    const headers = { ...OWN_PAGE, origin: new URL(baseURL!).origin };
    expect((await context.request.post(PATH, { headers, data: send(p) })).status()).toBe(401);
    expect((await context.request.delete(PATH, { headers })).status()).toBe(401);

    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const tries: Record<string, string>[] = [
      {},
      { origin: 'https://elsewhere.example.com' },
      { 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-site': 'same-site', origin: 'https://elsewhere.example.com' },
    ];
    for (const h of tries) {
      expect((await context.request.post(PATH, { headers: h, data: send(p) })).status(), JSON.stringify(h)).toBe(403);
      expect((await context.request.delete(PATH, { headers: h })).status(), JSON.stringify(h)).toBe(403);
    }
    // The body names no account.
    expect((await context.request.post(PATH, { headers, data: send(p, { accountId: 'someone-else' }) })).status()).toBe(400);
    expect((await context.request.get(PATH, { headers })).status()).toBe(405);
    expect(await stored(account.accountId)).toEqual([]);

    // A blocked member sends nothing that is kept.
    await e2eDb()`update app.account set blocked_at = now(), block_reason = 'e2e block' where account_id = ${account.accountId}`;
    const blocked = await context.request.post(PATH, { headers, data: send(p) });
    expect(blocked.status()).toBe(403);
    expect(await stored(account.accountId)).toEqual([]);
  });

  test('DELETE deletes the stored position and turns "keep" off', async ({ context, baseURL }) => {
    const p = await point();
    const account = await member();
    await context.addCookies([{ ...account.cookie, url: baseURL! }]);
    const headers = { ...OWN_PAGE, origin: new URL(baseURL!).origin };
    expect((await context.request.post(PATH, { headers, data: send(p) })).status()).toBe(200);
    await e2eDb()`update app.account set here_on = true where account_id = ${account.accountId}`;

    const response = await context.request.delete(PATH, { headers });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ ok: true, deleted: true });
    expect(await stored(account.accountId)).toEqual([]);
    const [a] = await e2eDb()<{ here_on: boolean; area_place_id: string }[]>`select here_on, area_place_id from app.account where account_id = ${account.accountId}`;
    // The area chosen stays: only the position goes.
    expect(a).toEqual({ here_on: false, area_place_id: p.upazilaId });
    expect(await (await context.request.delete(PATH, { headers })).json()).toEqual({ ok: true, deleted: false });
  });
});
