// The sign-up routes that apply what proved a way (C16 A1, fix round), through their handlers, on
// deshmap_test (src/test/db.ts): POST /api/auth/code/check, /api/auth/join/finish and
// /api/auth/way/add. The database client is the test database's, the browser's cookies are a jar of
// the test's own, the device identity is made in the test database, and the per-network-address
// limit is left out (it is the request's address, which a handler called here has not got). The
// code, the proof, the ways and the sessions are the real ones. Every address is made up, under a
// contact key and a session key made at random.

import { randomBytes, randomInt } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sql } from '../db';

/** The browser: what it holds, and the names set and deleted during one request. */
const jar = new Map<string, string>();
const set: string[] = [];
const deleted: string[] = [];
const nameOf = (n: string | { name: string }) => (typeof n === 'string' ? n : n.name);
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string | { name: string; value: string }, value?: string) => {
      const n = nameOf(name);
      jar.set(n, typeof name === 'string' ? value! : name.value);
      set.push(n);
    },
    delete: (name: string | { name: string }) => {
      jar.delete(nameOf(name));
      deleted.push(nameOf(name));
    },
  }),
}));
vi.mock('@/lib/db', async () => ({ sql: (await import('@/test/db')).testSql() }));
let device = '';
vi.mock('@/lib/identity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/identity')>()),
  identityOrRefusal: async () => ({ identityId: device }),
}));
vi.mock('@/lib/contrib/http', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/contrib/http')>()),
  guardWrite: async () => null,
}));

const { sql } = await import('@/lib/db');
const db = sql as unknown as Sql;
const { createIdentity } = await import('@/lib/identity');
const { codeHash, CODE_TTL_SEC, newCode } = await import('./code');
const { contactKeys, markOf, normaliseMobile, sealDetail } = await import('./contact');
const { createSessionRow, SESSION_COOKIE } = await import('./session');
const { sessionCookieValue } = await import('./tokens');
const { addPasskey } = await import('./accounts');
const { accountByMark, addWay, createAccountByWay, MAX_WAYS } = await import('./ways');
const check = (await import('@/app/api/auth/code/check/route')).POST;
const finish = (await import('@/app/api/auth/join/finish/route')).POST;
const add = (await import('@/app/api/auth/way/add/route')).POST;

const contactKey = randomBytes(32).toString('hex');
const keys = contactKeys(contactKey);
const accounts: string[] = [];
const identities: string[] = [];
const marks: string[] = [];
const tag = () => randomBytes(6).toString('hex');
const mobile = () => normaliseMobile(`01${randomInt(3, 10)}${String(randomInt(0, 1e8)).padStart(8, '0')}`)!;
const email = () => `e2e-${tag()}@example.com`;

function post(path: string, body: unknown): NextRequest {
  return new Request(`http://127.0.0.1${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', origin: 'http://127.0.0.1' },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

/** A fresh browser: no cookies, a device identity of its own. */
async function browser(): Promise<void> {
  jar.clear();
  device = (await createIdentity(db)).identityId;
  identities.push(device);
}

/** One request; what it answered and which cookies it set and deleted. */
async function call(handler: (r: NextRequest) => Promise<Response>, path: string, body: unknown) {
  set.length = 0;
  deleted.length = 0;
  const r = await handler(post(path, body));
  return { status: r.status, body: await r.json(), set: [...set], deleted: [...deleted] };
}

/** A code for `to` as requestCode leaves it for `transport`, written straight. */
async function plantCode(way: 'mobile' | 'email', to: string, transport: string): Promise<string> {
  const code = newCode();
  const mark = markOf(way, to, keys);
  marks.push(mark);
  await db`insert into app.login_code (way, mark, code_hash, tries, created_at, expires_at)
           values (${way}, ${mark}, ${codeHash(mark, code, keys, transport)}, 0, now(), now() + make_interval(secs => ${CODE_TTL_SEC}))
           on conflict (way, mark) do update set code_hash = excluded.code_hash, tries = 0, created_at = now(), expires_at = excluded.expires_at`;
  return code;
}

async function accountBy(way: 'mobile' | 'email', detail: string, provedBy: string): Promise<string> {
  const made = await createAccountByWay({ displayName: `e2e routes ${tag()}`, way: { ...sealDetail(way, detail, keys), provedBy } }, db);
  if (!made.ok) throw new Error(made.reason);
  accounts.push(made.accountId);
  return made.accountId;
}

const senders = (sms: string, mail = 'file') => {
  vi.stubEnv('DESHMAP_SMS_TRANSPORT', sms);
  vi.stubEnv('DESHMAP_EMAIL_TRANSPORT', mail);
};

let info: ReturnType<typeof vi.spyOn>;
beforeAll(() => {
  info = vi.spyOn(console, 'info').mockImplementation(() => {});
});
beforeEach(() => {
  vi.stubEnv('DESHMAP_NET_SIGNUP', 'on');
  vi.stubEnv('DESHMAP_ORIGIN', 'http://127.0.0.1');
  vi.stubEnv('DESHMAP_CONTACT_KEY', contactKey);
  vi.stubEnv('DESHMAP_SESSION_KEY', randomBytes(32).toString('hex'));
  vi.stubEnv('DESHMAP_PREVIEW_KEY', 'a preview key');
  // way/add asks only whether the way is set up; nothing is sent from here.
  vi.stubEnv('DESHMAP_ALPHASMS_KEY', 'not-a-real-key');
  senders('alphasms', 'postmark');
});
afterAll(async () => {
  info.mockRestore();
  vi.unstubAllEnvs();
  await db`delete from app.account where account_id = any(${accounts})`;
  await db`delete from app.account where account_id in (select account_id from app.account_way where mark = any(${marks}))`;
  await db`delete from app.identity where identity_id = any(${identities})`;
  await db`delete from app.login_code where mark = any(${marks})`;
  await db.end({ timeout: 5 });
});

describe('POST /api/auth/code/check', () => {
  it('a real code for a claimed address answers exactly as for an address nobody holds', async () => {
    const claimed = mobile();
    await accountBy('mobile', claimed, 'screen');
    const nobody = mobile();
    await browser();
    const a = await call(check, '/api/auth/code/check', { way: 'mobile', to: claimed, code: await plantCode('mobile', claimed, 'alphasms') });
    await browser();
    const b = await call(check, '/api/auth/code/check', { way: 'mobile', to: nobody, code: await plantCode('mobile', nobody, 'alphasms') });
    expect(a).toEqual(b);
    expect(a).toEqual({ status: 200, body: { ok: true, next: 'name' }, set: ['dm_join'], deleted: [] });
  });

  it('a screen code for a really proved way signs nobody in: it answers as a code that is gone', async () => {
    const number = mobile();
    const owner = await accountBy('mobile', number, 'alphasms');
    senders('screen');
    await browser();
    const shown = await call(check, '/api/auth/code/check', { way: 'mobile', to: number, code: await plantCode('mobile', number, 'screen') });
    const gone = await call(check, '/api/auth/code/check', { way: 'mobile', to: mobile(), code: '123456' });
    expect(shown).toEqual(gone);
    expect(shown.status).toBe(410);
    expect(shown.body).toMatchObject({ type: 'code_gone' });
    expect(jar.has(SESSION_COOKIE)).toBe(false);
    expect(await accountByMark('mobile', markOf('mobile', number, keys), db)).toMatchObject({ accountId: owner, provedBy: 'alphasms' });
  });

  it('a screen code for a claimed way still signs in, as in the preview', async () => {
    const number = mobile();
    await accountBy('mobile', number, 'screen');
    senders('screen');
    await browser();
    const r = await call(check, '/api/auth/code/check', { way: 'mobile', to: number, code: await plantCode('mobile', number, 'screen') });
    expect(r).toMatchObject({ status: 200, body: { ok: true, next: 'signed_in' } });
    expect(r.set).toContain(SESSION_COOKIE);
  });
});

describe('POST /api/auth/join/finish', () => {
  it('a real proof takes back a way someone claimed meanwhile, and makes the new account', async () => {
    const number = mobile();
    await browser();
    expect((await call(check, '/api/auth/code/check', { way: 'mobile', to: number, code: await plantCode('mobile', number, 'alphasms') })).body.next).toBe('name');
    const squat = await accountBy('mobile', number, 'screen');
    const r = await call(finish, '/api/auth/join/finish', { name: `e2e routes ${tag()}` });
    expect(r).toMatchObject({ status: 201, body: { ok: true, created: true } });
    const holder = await accountByMark('mobile', markOf('mobile', number, keys), db);
    expect(holder).toMatchObject({ provedBy: 'alphasms' });
    expect(holder!.accountId).not.toBe(squat);
    accounts.push(holder!.accountId);
  });

  it('a claimed proof never signs in to a way really proved meanwhile: 409, and the proof goes', async () => {
    const number = mobile();
    senders('screen');
    await browser();
    expect((await call(check, '/api/auth/code/check', { way: 'mobile', to: number, code: await plantCode('mobile', number, 'screen') })).body.next).toBe('name');
    const owner = await accountBy('mobile', number, 'alphasms');
    const r = await call(finish, '/api/auth/join/finish', { name: `e2e routes ${tag()}` });
    expect(r).toMatchObject({ status: 409, body: { type: 'try_again' } });
    expect(r.deleted).toContain('dm_join');
    expect(r.set).not.toContain(SESSION_COOKIE);
    expect(await accountByMark('mobile', markOf('mobile', number, keys), db)).toMatchObject({ accountId: owner, provedBy: 'alphasms' });
  });
});

describe('POST /api/auth/way/add', () => {
  /** A signed-in member with `ways` email ways (all real), on a browser of their own. */
  async function member(ways: number): Promise<string> {
    await browser();
    const accountId = await accountBy('email', email(), 'postmark');
    for (let i = 1; i < ways; i++) await addWay(accountId, { ...sealDetail('email', email(), keys), provedBy: 'postmark' }, db);
    await addPasskey(accountId, { credentialId: `test-routes-${tag()}`, publicKey: new Uint8Array([1]), counter: 0, transports: [], deviceType: 'multiDevice', backedUp: true, aaguid: null }, db);
    jar.set(SESSION_COOKIE, sessionCookieValue(await createSessionRow(accountId, device, db)));
    return accountId;
  }

  it('a member who may not add the address takes nothing from anyone: too many ways', async () => {
    const number = mobile();
    const squat = await accountBy('mobile', number, 'screen');
    const full = await member(MAX_WAYS);
    const r = await call(add, '/api/auth/way/add', { way: 'mobile', to: number, code: await plantCode('mobile', number, 'alphasms') });
    expect(r.status).toBe(409);
    expect(await accountByMark('mobile', markOf('mobile', number, keys), db)).toMatchObject({ accountId: squat, provedBy: 'screen' });
    expect(full).not.toBe(squat);
  });

  it('a member who may not add the address takes nothing from anyone: blocked', async () => {
    const number = mobile();
    const squat = await accountBy('mobile', number, 'screen');
    const blocked = await member(1);
    await db`update app.account set blocked_at = now(), block_reason = 'e2e test' where account_id = ${blocked}`;
    const r = await call(add, '/api/auth/way/add', { way: 'mobile', to: number, code: await plantCode('mobile', number, 'alphasms') });
    expect(r).toMatchObject({ status: 403, body: { type: 'blocked' } });
    expect(await accountByMark('mobile', markOf('mobile', number, keys), db)).toMatchObject({ accountId: squat, provedBy: 'screen' });
  });

  it('a member who may add it takes it back from the account that only claimed it', async () => {
    const number = mobile();
    const squat = await accountBy('mobile', number, 'screen');
    const me = await member(1);
    const r = await call(add, '/api/auth/way/add', { way: 'mobile', to: number, code: await plantCode('mobile', number, 'alphasms') });
    expect(r).toMatchObject({ status: 201, body: { ok: true } });
    expect(await accountByMark('mobile', markOf('mobile', number, keys), db)).toMatchObject({ accountId: me, provedBy: 'alphasms' });
    expect(me).not.toBe(squat);
  });
});
