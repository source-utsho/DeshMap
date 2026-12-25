import type { BrowserContext, Page, Request } from '@playwright/test';
import type { Sql } from '../src/lib/db';
import { cleanSignup, e2eAccount, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { columnsHolding } from '../src/lib/auth/testing/in-clear';
import { closeE2eDb, e2eDb } from '../src/lib/contrib/testing/e2e';
import { expect, mapReady, OWN_PAGE, test } from './fixtures';

// Network step 2 (sign-up), card C9 part a: "Keep my area where I am" without its toggle's screen
// (SPEC B31, B34, B35; PLAN §2 n). The address /api/auth/here, the here-now sender a member with the
// toggle on gets on the map, and that nobody else's browser sends a position. The toggle itself is
// part b. Run with E2E_NET2=1. The server writes to the live `app` schema: every account here is
// made by this spec (e2eAccount, names "e2e…") and removed by it; the network addresses are made up
// (203.0.113.18x); the points are made up (a point on the surface of a union's outline, computed
// from pub at run time) and the browser's position is Playwright's fake one, never the machine's.

const HERE = '/api/auth/here';
const POSITION = '/api/auth/position';
/** In the here-now module only (HERE_EVENT): seen in a script the browser loaded = it was loaded. */
const MARK = 'dm-here-now';

const made: E2eAccount[] = [];
async function member(context: BrowserContext, baseURL: string, areaPlaceId: string | null = null): Promise<E2eAccount> {
  const account = await e2eAccount({ areaPlaceId });
  made.push(account);
  await context.addCookies([
    { ...account.cookie, url: baseURL },
    { name: 'lang', value: 'en', url: baseURL },
  ]);
  return account;
}

test.afterEach(async () => {
  await cleanSignup({ accounts: made.map((a) => a.accountId), details: made.map((a) => ({ way: a.way, detail: a.detail })) });
  made.length = 0;
});
test.afterAll(async () => closeE2eDb());

let n = 0;
test.beforeEach(async ({ context }) => {
  const ip = `203.0.113.${180 + (n++ % 10)}`;
  await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
});

interface Point {
  lng: number;
  lat: number;
  unionId: string;
  upazilaId: string;
  districtId: string;
  upazilaEn: string;
}
const points: Record<'one' | 'far', Point | null> = { one: null, far: null };
/** Two made-up points in unions of two upazilas of different districts. */
async function point(which: 'one' | 'far'): Promise<Point> {
  const done = points[which];
  if (done) return done;
  const not = which === 'far' ? (await point('one')).districtId : '';
  const rows = await e2eDb()<{ union_id: string; upazila_id: string; district_id: string; name_en: string; lng: number; lat: number }[]>`
    select u.place_id as union_id, z.place_id as upazila_id, z.parent_id as district_id, z.name_en, st_x(x.pt) as lng, st_y(x.pt) as lat
      from pub.place u join pub.place z on z.place_id = u.parent_id
      cross join lateral (select st_pointonsurface(st_intersection(u.geom, z.geom)) as pt) x
     where u.tier = 'union' and u.status = 'current' and u.geom is not null
       and z.tier = 'upazila' and z.status = 'current' and z.geom is not null and z.parent_id <> ${not}
       and (select count(*) from pub.place o where o.status = 'current' and o.geom is not null
               and o.tier in ('union', 'pourashava', 'upazila', 'city_corporation') and st_intersects(o.geom, x.pt)) = 2
     order by u.place_id ${which === 'one' ? e2eDb()`desc` : e2eDb()`asc`} limit 1`;
  const p = rows[0];
  if (!p) throw new Error('no union in pub to place a made-up point in');
  points[which] = { lng: p.lng, lat: p.lat, unionId: p.union_id, upazilaId: p.upazila_id, districtId: p.district_id, upazilaEn: p.name_en };
  return points[which]!;
}
/** `m` metres north of a point. */
const north = (p: { lng: number; lat: number }, m: number) => ({ longitude: p.lng, latitude: p.lat + m / 111_195, accuracy: 15 });

/** Six decimals of a coordinate: what would show if it were kept or written anywhere in clear. */
const digits = (x: number) => String(x).slice(0, String(x).indexOf('.') + 7);
const send = (p: { lat: number; lng: number }, use = 'here') => ({ lat: p.lat, lng: p.lng, accuracy: 14, at: Date.now(), use });
const own = (baseURL: string) => ({ ...OWN_PAGE, origin: new URL(baseURL).origin });

async function account(accountId: string) {
  const [a] = await e2eDb()<{ here_on: boolean; here_place_id: string | null; area_place_id: string | null }[]>`
    select here_on, here_place_id, area_place_id from app.account where account_id = ${accountId}`;
  return a;
}
async function placeFollows(accountId: string) {
  return e2eDb()<{ target_id: string; auto: boolean }[]>`
    select target_id, auto from app.follow where account_id = ${accountId} and kind = 'place' order by target_id`;
}
async function stored(accountId: string) {
  return e2eDb()`select 1 from app.member_position where account_id = ${accountId}`;
}

/** Everything the page sends and every script it loads, to look into afterwards. */
function watch(page: Page) {
  const requests: Request[] = [];
  const scripts: Promise<string>[] = [];
  let answers = 0;
  page.on('request', (r) => void requests.push(r));
  page.on('response', (r) => {
    if (r.request().resourceType() === 'script') scripts.push(r.text().catch(() => ''));
  });
  page.on('requestfinished', (r) => {
    if (new URL(r.url()).pathname === POSITION) answers++;
  });
  return {
    positions: () => requests.filter((r) => new URL(r.url()).pathname === POSITION),
    /** Waits until `count` positions have been answered and the sender has set its next read. */
    answered: async (count: number) => {
      await expect.poll(() => answers, { timeout: 30_000 }).toBe(count);
      await page.waitForTimeout(500);
    },
    loaded: async () => (await Promise.all(scripts)).some((s) => s.includes(MARK)),
    holds: (needle: string) => requests.some((r) => r.url().includes(needle) || (r.postData() ?? '').includes(needle)),
  };
}

const placeParam = (page: Page) => new URL(page.url()).searchParams.get('place');

test.describe('the address /api/auth/here', () => {
  test('only for the member signed in on this browser, from DeshMap’s own page, with a strict body', async ({ context, baseURL }) => {
    const headers = own(baseURL!);
    expect((await context.request.post(HERE, { headers, data: { on: true } })).status()).toBe(401);
    expect((await context.request.get(HERE, { headers })).status()).toBe(401);
    const m = await member(context, baseURL!);
    const tries: Record<string, string>[] = [{}, { origin: 'https://elsewhere.example.com' }, { 'sec-fetch-site': 'cross-site' }];
    for (const h of tries) {
      expect((await context.request.post(HERE, { headers: h, data: { on: true } })).status(), JSON.stringify(h)).toBe(403);
    }
    for (const data of [{}, { on: 'yes' }, { on: true, lat: 23.5 }, { on: true, accountId: 'someone-else' }]) {
      const r = await context.request.post(HERE, { headers, data });
      expect(r.status(), JSON.stringify(data)).toBe(400);
    }
    // GET answers only whether it is on for the member signed in here (card C15c, docs/handoff/91c):
    // no place, no time, no position, never cached.
    const asked = await context.request.get(HERE, { headers });
    expect(asked.status()).toBe(200);
    expect(asked.headers()['cache-control']).toContain('no-store');
    expect(await asked.json()).toEqual({ on: false });
    expect((await account(m.accountId)).here_on).toBe(false);

    // Blocked: cannot turn it on, can turn it off.
    await e2eDb()`update app.account set blocked_at = now(), block_reason = 'e2e block' where account_id = ${m.accountId}`;
    const blocked = await context.request.post(HERE, { headers, data: { on: true } });
    expect(blocked.status()).toBe(403);
    expect((await blocked.json()).type).toBe('blocked');
    // A blocked member's sender is told to stop, even with the flag still on.
    await e2eDb()`update app.account set here_on = true where account_id = ${m.accountId}`;
    expect(await (await context.request.get(HERE, { headers })).json()).toEqual({ on: false });
    expect((await context.request.post(HERE, { headers, data: { on: false } })).status()).toBe(200);
  });

  test('on, a position for "here now", then off: no position left in any column, the auto follow gone, the area’s follow kept', async ({ context, baseURL }) => {
    const p = await point('one');
    const far = await point('far');
    const headers = own(baseURL!);
    const m = await member(context, baseURL!, far.upazilaId);

    // Off: refused, nothing kept.
    const refused = await context.request.post(POSITION, { headers, data: send(p) });
    expect(refused.status()).toBe(409);
    expect((await refused.json()).type).toBe('here_off');
    expect(await stored(m.accountId)).toHaveLength(0);

    expect(await (await context.request.post(HERE, { headers, data: { on: true } })).json()).toEqual({ ok: true, on: true });
    expect(await (await context.request.get(HERE, { headers })).json()).toEqual({ on: true });
    const r = await context.request.post(POSITION, { headers, data: send(p) });
    expect(r.status()).toBe(200);
    const answer = await r.json();
    expect(answer).toMatchObject({ ok: true, followed: true, here: { placeId: p.upazilaId, tier: 'upazila' } });
    expect(JSON.stringify(answer)).not.toContain(digits(p.lat));
    expect(await account(m.accountId)).toEqual({ here_on: true, here_place_id: p.upazilaId, area_place_id: far.upazilaId });
    expect(await placeFollows(m.accountId)).toEqual([{ target_id: p.upazilaId, auto: true }]);
    expect(await stored(m.accountId)).toHaveLength(1);
    // The member's area, followed by hand (as choosing it does), under the same device.
    const [{ identity_id }] = await e2eDb()<{ identity_id: string }[]>`select identity_id from app.follow where account_id = ${m.accountId} limit 1`;
    await e2eDb()`insert into app.follow (identity_id, kind, target_id, account_id) values (${identity_id}, 'place', ${far.upazilaId}, ${m.accountId})`;

    const off = await context.request.post(HERE, { headers, data: { on: false } });
    expect(await off.json()).toEqual({ ok: true, on: false, deleted: true });
    expect(await (await context.request.get(HERE, { headers })).json()).toEqual({ on: false });
    expect(await stored(m.accountId)).toHaveLength(0);
    expect(await account(m.accountId)).toEqual({ here_on: false, here_place_id: null, area_place_id: far.upazilaId });
    expect(await placeFollows(m.accountId)).toEqual([{ target_id: far.upazilaId, auto: false }]);
    const db = e2eDb() as unknown as Sql;
    for (const needle of [digits(p.lat), digits(p.lng)]) {
      expect(await columnsHolding(db, needle), needle).toEqual([]);
      expect(await columnsHolding(db, Buffer.from(needle)), `${needle} as bytes`).toEqual([]);
    }
    expect(await columnsHolding(db, m.accountId)).not.toContain('member_position.account_id');
    // Off again: nothing to delete; and positions are refused again.
    expect(await (await context.request.post(HERE, { headers, data: { on: false } })).json()).toEqual({ ok: true, on: false, deleted: false });
    expect((await context.request.post(POSITION, { headers, data: send(p) })).status()).toBe(409);
    expect(await stored(m.accountId)).toHaveLength(0);
  });
});

test.describe('the here-now sender on the map', () => {
  test('on, with the position already allowed: one position on opening, the upazila on the map, the feed and the follows', async ({ page, context, baseURL, viewport }) => {
    const p = await point('one');
    const m = await member(context, baseURL!);
    expect((await context.request.post(HERE, { headers: own(baseURL!), data: { on: true } })).status()).toBe(200);
    await context.grantPermissions(['geolocation'], { origin: new URL(baseURL!).origin });
    await context.setGeolocation(north(p, 0));
    const seen = watch(page);

    await page.goto('/');
    await expect.poll(() => placeParam(page), { timeout: 30_000 }).toBe(p.upazilaId);
    await expect(page.getByTestId('place-title')).toContainText(p.upazilaEn);
    expect(seen.positions()).toHaveLength(1);
    expect(seen.positions()[0].postDataJSON()).toMatchObject({ use: 'here', accuracy: 15 });
    expect(await seen.loaded()).toBe(true);
    expect(await account(m.accountId)).toMatchObject({ here_on: true, here_place_id: p.upazilaId });
    expect(await placeFollows(m.accountId)).toEqual([{ target_id: p.upazilaId, auto: true }]);

    await mapReady(page);
    const wide = (viewport?.width ?? 0) >= 1024;
    await page.getByTestId(wide ? 'sheet-feed-link' : 'rail-stories').click();
    await expect(page.getByTestId('now-view')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
    await expect(page.getByTestId('now-heading')).toContainText(p.upazilaEn.slice(0, 4));

    await page.goto('/following');
    await expect(page.getByTestId('following')).toContainText(p.upazilaEn, { timeout: 30_000 });
    // No sideways scroll on the phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test('100 m sends nothing; 300 m a minute later sends one; a far point replaces the place', async ({ page, context, baseURL }) => {
    const p = await point('one');
    const far = await point('far');
    const m = await member(context, baseURL!);
    expect((await context.request.post(HERE, { headers: own(baseURL!), data: { on: true } })).status()).toBe(200);
    await context.grantPermissions(['geolocation'], { origin: new URL(baseURL!).origin });
    await context.setGeolocation(north(p, 0));
    await page.clock.install({ time: Date.now() });
    const seen = watch(page);
    await page.goto('/');
    await seen.answered(1);
    await expect.poll(() => placeParam(page), { timeout: 30_000 }).toBe(p.upazilaId);

    await context.setGeolocation(north(p, 100));
    await page.clock.fastForward('01:05');
    await page.waitForTimeout(1_500);
    expect(seen.positions()).toHaveLength(1);

    await context.setGeolocation(north(p, 300));
    await page.clock.fastForward('01:05');
    await seen.answered(2);
    // Not sooner than a minute after the last, however far.
    await context.setGeolocation(north(far, 0));
    await page.clock.fastForward('00:20');
    await page.waitForTimeout(1_500);
    expect(seen.positions()).toHaveLength(2);

    await page.clock.fastForward('01:00');
    await seen.answered(3);
    await expect.poll(async () => (await account(m.accountId)).here_place_id, { timeout: 15_000 }).toBe(far.upazilaId);
    // The map was on the old "here now" place, which the member did not move away from: it follows.
    await expect.poll(() => placeParam(page), { timeout: 30_000 }).toBe(far.upazilaId);
    expect(await placeFollows(m.accountId)).toEqual([{ target_id: far.upazilaId, auto: true }]);
    expect(await stored(m.accountId)).toHaveLength(1);
  });

  test('a place the member chose stays on the map when a new "here now" place comes', async ({ page, context, baseURL }) => {
    const p = await point('one');
    const far = await point('far');
    const m = await member(context, baseURL!);
    expect((await context.request.post(HERE, { headers: own(baseURL!), data: { on: true } })).status()).toBe(200);
    await context.grantPermissions(['geolocation'], { origin: new URL(baseURL!).origin });
    await context.setGeolocation(north(p, 0));
    await page.clock.install({ time: Date.now() });
    const seen = watch(page);
    await page.goto('/');
    await seen.answered(1);
    await expect.poll(() => placeParam(page), { timeout: 30_000 }).toBe(p.upazilaId);
    // The member moves the map themselves: up to the district.
    await page.getByTestId('place-up').first().click();
    await expect.poll(() => placeParam(page), { timeout: 30_000 }).toBe(p.districtId);
    await context.setGeolocation(north(far, 0));
    await page.clock.fastForward('01:05');
    await seen.answered(2);
    await expect.poll(async () => (await account(m.accountId)).here_place_id, { timeout: 15_000 }).toBe(far.upazilaId);
    await page.waitForTimeout(1_500);
    expect(placeParam(page)).toBe(p.districtId);
    // Kept for the next visit (a new tab: DeshMap opens its start place once per visit): it opens there.
    const next = await context.newPage();
    await next.goto('/');
    await expect.poll(() => placeParam(next), { timeout: 30_000 }).toBe(far.upazilaId);
    await next.close();
  });

  test('the position not allowed yet: never asked for, nothing sent', async ({ page, context, baseURL }) => {
    const p = await point('one');
    const m = await member(context, baseURL!);
    expect((await context.request.post(HERE, { headers: own(baseURL!), data: { on: true } })).status()).toBe(200);
    await context.addInitScript(() => {
      const w = window as unknown as { __asked: number };
      w.__asked = 0;
      const geo = navigator.geolocation;
      geo.getCurrentPosition = () => void w.__asked++;
      geo.watchPosition = () => (w.__asked++, 0);
    });
    const seen = watch(page);
    await page.goto(`/?place=${p.upazilaId}`);
    await mapReady(page);
    await expect.poll(() => seen.loaded(), { timeout: 30_000 }).toBe(true);
    await page.waitForTimeout(2_000);
    expect(await page.evaluate(() => (window as unknown as { __asked: number }).__asked)).toBe(0);
    expect(seen.positions()).toHaveLength(0);
    expect(await stored(m.accountId)).toHaveLength(0);
  });
});

test.describe('nobody else sends a position (B35)', () => {
  for (const who of ['a visitor', 'a member with it off'] as const) {
    test(`${who}: "near me" and the live map send no position, and the sender is not loaded`, async ({ page, context, baseURL }) => {
      const p = await point('one');
      if (who !== 'a visitor') await member(context, baseURL!);
      await context.grantPermissions(['geolocation'], { origin: new URL(baseURL!).origin });
      await context.setGeolocation(north(p, 0));
      const seen = watch(page);
      await page.goto('/');
      await mapReady(page);
      await page.getByTestId('near-me').click();
      await expect(page.getByTestId('near-me')).not.toHaveAttribute('data-live', /^(off|locating)$/, { timeout: 30_000 });
      await page.waitForTimeout(2_000);
      expect(seen.positions()).toHaveLength(0);
      for (const needle of [digits(p.lat), digits(p.lng), String(p.lat).slice(0, 7), String(p.lng).slice(0, 7)]) {
        expect(seen.holds(needle), needle).toBe(false);
      }
      expect(await seen.loaded()).toBe(false);
    });
  }
});
