import { createHmac } from 'node:crypto';
import type { APIRequestContext, APIResponse, BrowserContext } from '@playwright/test';
import { markOf, normaliseDetail, type Way } from '../src/lib/auth/contact';
import { cleanSignup, e2eAccount, e2eContactKeys, randomDetail, readOutbox, type E2eAccount } from '../src/lib/auth/testing/e2e';
import { e2eDb } from '../src/lib/contrib/testing/e2e';
import { expect, OWN_PAGE, test } from './fixtures';

// Network step 2 (sign-up), card C4: the code and join addresses at request level (B10, B11, B28;
// PLAN §2 d, e, f and §4). No screen: the sheet is C6. Run with E2E_NET2=1: email codes go to the
// `file` sender (read from the outbox), text codes to the `screen` sender (read from the answer).
//
// The server writes to the live `app` schema. Everything here is this spec's own: details made up
// at random (emails at example.com), names "e2e…", refused marks of those details, and one made-up
// network address (203.0.113.144), whose limit windows the spec empties before each test. The
// tests run one after another and on one project only (they are requests, no screen): they share
// that address. No test here writes app.send_count or asserts a number or a `stopped` list from it
// (cards/00-waves.md): a send adds one, as a real one does. The daily stop is proved against the
// test database (src/lib/auth/code.int.test.ts) and its answers with the engine mocked
// (src/app/api/auth/code/send/route.test.ts, ways/route.test.ts).

test.describe.configure({ mode: 'serial' });

const SEND = '/api/auth/code/send';
const CHECK = '/api/auth/code/check';
const FINISH = '/api/auth/join/finish';
const AREA = '/api/auth/area';
const WAYS = '/api/auth/ways';
const PLACE = 'U-166'; // an upazila (Kapasia), as e2e/net2-off.spec.ts

type Detail = { way: Way; detail: string };
const made: E2eAccount[] = [];
const details: Detail[] = [];


/** The stored key of a limit window (src/lib/http/rate-limit.ts hashKey), to empty this spec's own address. */
function limitKey(bucket: string, key: string): string {
  const secret = process.env.DESHMAP_SESSION_KEY || 'deshmap-dev-only';
  return createHmac('sha256', secret).update(`rate:${bucket}:${key}`).digest('base64url').slice(0, 32);
}
const IP_BUCKETS = ['code:ip', 'code:check:ip', 'auth:ip', 'identity:new:ip'];
async function emptyLimits(ip: string): Promise<void> {
  const keys = IP_BUCKETS.map((b) => limitKey(b, ip));
  await e2eDb()`delete from app.rate_limit where bucket = any(${IP_BUCKETS}) and key_hash = any(${keys})`;
}

function fresh(way: Way): string {
  const detail = randomDetail(way);
  details.push({ way, detail });
  return detail;
}
async function member(way: Way): Promise<E2eAccount> {
  const account = await e2eAccount({ way });
  made.push(account);
  details.push({ way, detail: account.detail });
  return account;
}
/** A detail refused at sign-up (B20), as a deleted blocked account leaves it. */
async function refused(way: Way): Promise<string> {
  const detail = fresh(way);
  const mark = markOf(way, normaliseDetail(way, detail)!, e2eContactKeys());
  await e2eDb()`insert into app.refused_mark (way, mark, key_version, reason) values (${way}, ${mark}, 1, 'e2e refused')`;
  return detail;
}
/** `01…` for a `+8801…` number: the way a person types it. */
const typed = (way: Way, detail: string) => (way === 'mobile' ? detail.replace(/^\+88/, '') : detail);

const ip = '203.0.113.144';
let own: Record<string, string> = {};

test.beforeEach(async ({ context, baseURL }, testInfo) => {
  testInfo.skip(testInfo.project.name !== 'desktop', 'requests only: one project, one address');
  await emptyLimits(ip);
  await context.setExtraHTTPHeaders({ 'x-real-ip': ip, 'x-forwarded-for': ip });
  own = { ...OWN_PAGE, origin: new URL(baseURL!).origin };
});

test.afterEach(async () => {
  await cleanSignup({ accounts: made.map((a) => a.accountId), details });
  made.length = 0;
  details.length = 0;
  await emptyLimits(ip);
});

const post = (request: APIRequestContext, path: string, data: unknown, headers = own) => request.post(path, { headers, data });

function cookiesSet(response: APIResponse): Map<string, string> {
  const set = new Map<string, string>();
  for (const h of response.headersArray()) {
    if (h.name.toLowerCase() !== 'set-cookie') continue;
    const [pair, ...attributes] = h.value.split(';');
    const name = pair.slice(0, pair.indexOf('='));
    set.set(name, `${pair.slice(name.length + 1)};${attributes.join(';')}`);
  }
  return set;
}
const cookieNames = (response: APIResponse) => [...cookiesSet(response).keys()].sort();
const cleared = (value: string | undefined) => value !== undefined && (/^;/.test(value) || /max-age=0|expires=thu, 01 jan 1970/i.test(value));

/** What the answer says, with the code of the preview sender blanked: the rest must not differ. */
async function shape(response: APIResponse): Promise<unknown> {
  const body = (await response.json()) as Record<string, unknown>;
  if (typeof body.shown === 'string') {
    expect(body.shown).toMatch(/^\d{6}$/);
    body.shown = '••••••';
  }
  return { status: response.status(), type: response.headers()['content-type'], cache: response.headers()['cache-control'], cookies: cookieNames(response), body };
}

async function codeFor(way: Way, detail: string, response: APIResponse, since: number): Promise<string> {
  if (way === 'mobile') return ((await response.json()) as { shown: string }).shown;
  const { code } = await readOutbox(normaliseDetail(way, detail)!, { since });
  return code!;
}

async function sessionsOf(accountId: string): Promise<number> {
  const [row] = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.session where account_id = ${accountId}`;
  return row.n;
}

/** A browser without the cookies of an earlier step (the shared context keeps them). */
async function signOut(context: BrowserContext): Promise<void> {
  const keep = (await context.cookies()).filter((c) => !['dm_session', 'dm_join', 'dm_id'].includes(c.name));
  await context.clearCookies();
  await context.addCookies(keep);
}

test.describe('codes: no enumeration (B10)', () => {
  for (const way of ['email', 'mobile'] as const) {
    test(`known, unknown and refused get the same answer, by ${way === 'email' ? 'file' : 'screen'}`, async ({ context }) => {
      const known = (await member(way)).detail;
      const unknown = fresh(way);
      const blocked = await refused(way);
      const people = { known, unknown, blocked };

      const since = Date.now() - 1000;
      const sent: Record<string, APIResponse> = {};
      for (const [who, detail] of Object.entries(people)) {
        await signOut(context);
        sent[who] = await post(context.request, SEND, { way, to: typed(way, detail) });
      }
      const sendShapes = await Promise.all(Object.values(sent).map(shape));
      expect(sendShapes[0]).toMatchObject({ status: 200, body: way === 'email' ? { ok: true } : { ok: true, shown: '••••••' } });
      expect(Object.keys((sendShapes[0] as { body: object }).body).sort()).toEqual(way === 'email' ? ['ok'] : ['ok', 'shown']);
      expect(sendShapes[1]).toEqual(sendShapes[0]);
      expect(sendShapes[2]).toEqual(sendShapes[0]);
      // Each got a code: a refused detail too (decision e), so nobody waits for one that never comes.
      const codes: Record<string, string> = {};
      for (const [who, detail] of Object.entries(people)) codes[who] = await codeFor(way, detail, sent[who], since);

      // A wrong code: the same for all three.
      const wrong: unknown[] = [];
      for (const [who, detail] of Object.entries(people)) {
        await signOut(context);
        const other = codes[who] === '000000' ? '111111' : '000000';
        wrong.push(await shape(await post(context.request, CHECK, { way, to: typed(way, detail), code: other })));
      }
      expect(wrong[0]).toMatchObject({ status: 400, body: { type: 'wrong_code', triesLeft: 4 } });
      expect(wrong[1]).toEqual(wrong[0]);
      expect(wrong[2]).toEqual(wrong[0]);

      // Only after the proof does the answer differ: signed in, a new account's name, or refused.
      await signOut(context);
      const k = await post(context.request, CHECK, { way, to: typed(way, known), code: codes.known });
      expect(k.status()).toBe(200);
      expect(await k.json()).toEqual({ ok: true, next: 'signed_in' });
      expect(cookiesSet(k).get('dm_session')).toMatch(/httponly/i);
      expect(await sessionsOf(made[0].accountId)).toBe(2);

      await signOut(context);
      const u = await post(context.request, CHECK, { way, to: typed(way, unknown), code: codes.unknown });
      expect(u.status()).toBe(200);
      expect(await u.json()).toEqual({ ok: true, next: 'name' });
      expect(cookiesSet(u).get('dm_join')).toMatch(/httponly/i);
      expect(cookiesSet(u).has('dm_session')).toBe(false);

      await signOut(context);
      const b = await post(context.request, CHECK, { way, to: typed(way, blocked), code: codes.blocked });
      expect(b.status()).toBe(403);
      expect((await b.json()).type).toBe('refused');
      expect(cookiesSet(b).has('dm_join')).toBe(false);
      expect(cookiesSet(b).has('dm_session')).toBe(false);
    });
  }
});

test.describe('joining by code (PLAN §2 d)', () => {
  test('email: a new address joins with a name, then sets and clears the area', async ({ context }) => {
    const ways0 = await context.request.get(WAYS, { headers: OWN_PAGE });
    expect(ways0.status()).toBe(200);
    const listed = (await ways0.json()) as { ways: string[]; stopped: string[]; signedIn: boolean; joining: boolean };
    // `joining`: whether this browser holds a join proof waiting for its name (card C15d, docs/handoff/91d).
    expect(Object.keys(listed).sort()).toEqual(['joining', 'signedIn', 'stopped', 'ways']);
    expect(listed.ways.slice(0, 2)).toEqual(['mobile', 'email']);
    // Which ways are at today's stop depends on every session's sends: only its shape is checked.
    expect(Array.isArray(listed.stopped) && listed.stopped.every((w) => listed.ways.includes(w))).toBe(true);
    expect(listed.signedIn).toBe(false);
    expect(listed.joining).toBe(false);

    // No proof yet.
    expect((await post(context.request, FINISH, { name: 'e2e nobody' })).status()).toBe(401);

    const email = fresh('email');
    const since = Date.now() - 1000;
    expect((await post(context.request, SEND, { way: 'email', to: `  ${email.toUpperCase()} ` })).status()).toBe(200);
    const { code } = await readOutbox(email, { since });
    const checked = await post(context.request, CHECK, { way: 'email', to: email, code: code! });
    expect(await checked.json()).toEqual({ ok: true, next: 'name' });
    const proof = cookiesSet(checked).get('dm_join')!.split(';')[0];
    expect(await (await context.request.get(WAYS, { headers: OWN_PAGE })).json()).toMatchObject({ signedIn: false, joining: true });

    // The name rule (B13) before anything is made.
    const reserved = await post(context.request, FINISH, { name: 'DeshMap AI' });
    expect(reserved.status()).toBe(422);
    expect((await reserved.json()).type).toBe('name_reserved');
    expect((await post(context.request, FINISH, { name: 'x' })).status()).toBe(422);

    const name = `e2e joiner ${Date.now() % 100000}`;
    const finished = await post(context.request, FINISH, { name: `  ${name} ` });
    expect(finished.status()).toBe(201);
    expect(await finished.json()).toEqual({ ok: true, created: true, displayName: name });
    expect(cookiesSet(finished).get('dm_session')).toMatch(/httponly/i);
    expect(cleared(cookiesSet(finished).get('dm_join'))).toBe(true);

    const mark = markOf('email', email, e2eContactKeys());
    const [row] = await e2eDb()<{ account_id: string; display_name: string; made_by: string; masked: string; sessions: number }[]>`
      select a.account_id, a.display_name, a.made_by, w.masked,
             (select count(*)::int from app.session s where s.account_id = a.account_id) as sessions
        from app.account_way w join app.account a using (account_id) where w.way = 'email' and w.mark = ${mark}`;
    expect(row).toMatchObject({ display_name: name, made_by: 'email', sessions: 1 });
    expect(row.masked).toMatch(/^e•••@example\.com$/);
    made.push({ accountId: row.account_id, displayName: name, way: 'email', detail: email, cookie: { name: 'dm_session', value: '' } });

    expect(await (await context.request.get(WAYS, { headers: OWN_PAGE })).json()).toMatchObject({ signedIn: true, joining: false });
    // The proof is gone: finishing again makes nothing.
    expect((await post(context.request, FINISH, { name })).status()).toBe(401);

    // The area (B15): set, followed, cleared; a place that is none is refused.
    const area = await post(context.request, AREA, { placeId: PLACE });
    expect(area.status()).toBe(200);
    const set = (await area.json()) as { ok: boolean; area: { placeId: string; tier: string }; followed: boolean };
    expect(set).toMatchObject({ ok: true, area: { placeId: PLACE, tier: 'upazila' }, followed: true });
    const [stored] = await e2eDb()<{ area: string | null; follows: number }[]>`
      select area_place_id as area, (select count(*)::int from app.follow f where f.account_id = a.account_id and f.kind = 'place' and f.target_id = ${PLACE}) as follows
        from app.account a where account_id = ${row.account_id}`;
    expect(stored).toEqual({ area: PLACE, follows: 1 });
    const none = await post(context.request, AREA, { placeId: 'D-nowhere' });
    expect(none.status()).toBe(422);
    expect((await none.json()).type).toBe('not_a_place');
    const clear = await post(context.request, AREA, { placeId: null });
    expect(await clear.json()).toEqual({ ok: true, area: null, followed: false });

    // A proof used again after its account was made (a failure between the account and the session,
    // then a retry) signs in to that account: nobody is locked out, nothing is made twice.
    await signOut(context);
    await context.addCookies([{ name: 'dm_join', value: proof, url: new URL(own.origin).origin }]);
    const again = await post(context.request, FINISH, { name: 'e2e another name' });
    expect(again.status()).toBe(200);
    expect(await again.json()).toEqual({ ok: true, created: false, displayName: name });
    expect(await sessionsOf(row.account_id)).toBe(2);
    const [{ n }] = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.account_way where way = 'email' and mark = ${mark}`;
    expect(n).toBe(1);
  });

  test('mobile: a code from the answer, Bangla digits, signs a known member in', async ({ context }) => {
    const known = await member('mobile');
    const local = typed('mobile', known.detail);
    const bangla = local.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
    const sent = await post(context.request, SEND, { way: 'mobile', to: bangla });
    expect(sent.status()).toBe(200);
    const { shown } = (await sent.json()) as { shown: string };
    const checked = await post(context.request, CHECK, { way: 'mobile', to: `+88${local}`, code: shown.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]) });
    expect(await checked.json()).toEqual({ ok: true, next: 'signed_in' });
    expect(await sessionsOf(known.accountId)).toBe(2);
    // A right code works once.
    const twice = await post(context.request, CHECK, { way: 'mobile', to: local, code: shown });
    expect(twice.status()).toBe(410);
    expect((await twice.json()).type).toBe('code_gone');
  });

  /** A dm_join proof for a new email address: send, read the outbox, check. */
  async function proofFor(context: BrowserContext, email: string): Promise<void> {
    const since = Date.now() - 1000;
    expect((await post(context.request, SEND, { way: 'email', to: email })).status()).toBe(200);
    const { code } = await readOutbox(email, { since });
    const checked = await post(context.request, CHECK, { way: 'email', to: email, code: code! });
    expect(await checked.json()).toEqual({ ok: true, next: 'name' });
  }

  test('parallel finishes with one proof make one account with one way: one 201, the rest 200', async ({ context }) => {
    const email = fresh('email');
    await proofFor(context, email);
    const name = `e2e parallel ${Date.now() % 100000}`;
    const answers = await Promise.all(Array.from({ length: 5 }, () => post(context.request, FINISH, { name })));
    const bodies = await Promise.all(answers.map(async (r) => ({ status: r.status(), body: await r.json() })));
    expect(bodies.filter((b) => b.status === 201)).toEqual([{ status: 201, body: { ok: true, created: true, displayName: name } }]);
    expect(bodies.filter((b) => b.status !== 201)).toEqual(Array(4).fill({ status: 200, body: { ok: true, created: false, displayName: name } }));
    const mark = markOf('email', email, e2eContactKeys());
    const rows = await e2eDb()<{ account_id: string }[]>`select account_id from app.account_way where way = 'email' and mark = ${mark}`;
    expect(rows).toHaveLength(1);
    const [{ n }] = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.account where display_name = ${name}`;
    expect(n).toBe(1);
    expect(await sessionsOf(rows[0].account_id)).toBe(5);
  });

  test('a proof whose address another account took after the check signs in to that account', async ({ context }) => {
    const email = fresh('email');
    await proofFor(context, email);
    // Between check and finish, another account adds the same address (its own right code).
    const other = await e2eAccount({ way: 'email', detail: email });
    made.push(other);
    const finished = await post(context.request, FINISH, { name: 'e2e late joiner' });
    expect(finished.status()).toBe(200);
    expect(await finished.json()).toEqual({ ok: true, created: false, displayName: other.displayName });
    expect(cookiesSet(finished).get('dm_session')).toMatch(/httponly/i);
    const [{ n }] = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.account where display_name = 'e2e late joiner'`;
    expect(n).toBe(0);
    expect(await sessionsOf(other.accountId)).toBe(2);
  });

  test('the area needs a signed-in member', async ({ context }) => {
    const r = await post(context.request, AREA, { placeId: PLACE });
    expect(r.status()).toBe(401);
    expect((await r.json()).type).toBe('signed_out');
  });
});

test.describe('refusals and limits (B11, B28)', () => {
  test('a POST that does not come from DeshMap’s own page is refused', async ({ context }) => {
    const email = fresh('email');
    const bodies: [string, unknown][] = [
      [SEND, { way: 'email', to: email }],
      [CHECK, { way: 'email', to: email, code: '123456' }],
      [FINISH, { name: 'e2e someone' }],
      [AREA, { placeId: PLACE }],
    ];
    const tries: Record<string, string>[] = [
      {},
      { origin: 'https://elsewhere.example.com' },
      { 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-site': 'same-site', origin: 'https://elsewhere.example.com' },
    ];
    for (const [path, data] of bodies) {
      for (const headers of tries) {
        expect((await post(context.request, path, data, headers)).status(), `${path} ${JSON.stringify(headers)}`).toBe(403);
      }
    }
    // Nothing was sent or written for the address.
    const [{ n }] = await e2eDb()<{ n: number }[]>`select count(*)::int as n from app.login_code where way = 'email' and mark = ${markOf('email', email, e2eContactKeys())}`;
    expect(n).toBe(0);
    // The read is for the site's own pages too.
    expect((await context.request.get(WAYS)).status()).toBe(403);
  });

  test('ten code requests an hour per network address, then 429', async ({ context }) => {
    for (let i = 0; i < 10; i++) expect((await post(context.request, SEND, { way: 'mobile', to: fresh('mobile') })).status()).toBe(200);
    const over = await post(context.request, SEND, { way: 'mobile', to: fresh('mobile') });
    expect(over.status()).toBe(429);
    expect((await over.json()).type).toBe('rate_limited');
    expect(Number(over.headers()['retry-after'])).toBeGreaterThan(0);
  });

  test('thirty code checks in ten minutes per network address, then 429', async ({ context }) => {
    const to = fresh('email');
    for (let i = 0; i < 30; i++) expect((await post(context.request, CHECK, { way: 'email', to, code: '12345' })).status()).toBe(422);
    expect((await post(context.request, CHECK, { way: 'email', to, code: '123456' })).status()).toBe(429);
  });

  test('joining and the area keep the account changes’ limit per network address', async ({ context }) => {
    // Filled as forty requests would fill it, so the test stays short.
    await e2eDb()`
      insert into app.rate_limit (bucket, key_hash, window_start, window_sec, hits)
      values ('auth:ip', ${limitKey('auth:ip', ip)}, to_timestamp(floor(extract(epoch from now()) / 600) * 600), 600, 40)
      on conflict (bucket, key_hash, window_start) do update set hits = 40`;
    expect((await post(context.request, FINISH, { name: 'e2e someone' })).status()).toBe(429);
    expect((await post(context.request, AREA, { placeId: PLACE })).status()).toBe(429);
  });

  test('one address: a new code after 60 seconds, then three in fifteen minutes (429)', async ({ context }) => {
    const to = fresh('mobile');
    const mark = markOf('mobile', to, e2eContactKeys());
    expect((await post(context.request, SEND, { way: 'mobile', to })).status()).toBe(200);
    const wait = await post(context.request, SEND, { way: 'mobile', to });
    expect(wait.status()).toBe(429);
    expect(await wait.json()).toMatchObject({ type: 'wait' });
    expect((await wait.json()).retryAfter).toBeGreaterThan(50);
    for (let i = 2; i <= 3; i++) {
      await e2eDb()`update app.login_code set created_at = created_at - interval '61 seconds' where way = 'mobile' and mark = ${mark}`;
      expect((await post(context.request, SEND, { way: 'mobile', to })).status(), `code ${i}`).toBe(200);
    }
    await e2eDb()`update app.login_code set created_at = created_at - interval '61 seconds' where way = 'mobile' and mark = ${mark}`;
    const limited = await post(context.request, SEND, { way: 'mobile', to });
    expect(limited.status()).toBe(429);
    expect(await limited.json()).toMatchObject({ type: 'limited' });
  });

  test('wrong codes are counted on the server: the sixth try fails with the right code', async ({ context }) => {
    const to = fresh('email');
    const since = Date.now() - 1000;
    expect((await post(context.request, SEND, { way: 'email', to })).status()).toBe(200);
    const { code } = await readOutbox(to, { since });
    const wrongCode = code === '000000' ? '111111' : '000000';
    for (let left = 4; left >= 0; left--) {
      const r = await post(context.request, CHECK, { way: 'email', to, code: wrongCode });
      expect(await r.json()).toMatchObject({ type: 'wrong_code', triesLeft: left });
    }
    const sixth = await post(context.request, CHECK, { way: 'email', to, code: code! });
    expect(sixth.status()).toBe(410);
    expect((await sixth.json()).type).toBe('code_gone');
    expect(cookiesSet(sixth).has('dm_join')).toBe(false);
  });

  test('a body of the wrong shape is refused', async ({ context }) => {
    expect((await post(context.request, SEND, { way: 'facebook', to: '1234567890' })).status()).toBe(400);
    expect((await post(context.request, SEND, { way: 'email', to: 'e2e@example.com', extra: 1 })).status()).toBe(400);
    const notAnAddress = await post(context.request, SEND, { way: 'email', to: 'not an address' });
    expect(notAnAddress.status()).toBe(422);
    expect((await notAnAddress.json()).type).toBe('invalid');
    expect((await post(context.request, SEND, { way: 'mobile', to: '0123' })).status()).toBe(422);
    expect((await post(context.request, AREA, { place: PLACE })).status()).toBe(400);
  });
});
