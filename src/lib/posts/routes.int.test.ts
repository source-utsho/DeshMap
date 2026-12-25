// The two addresses of posting through their handlers (docs/specs/network-3-posts, C3, C7, C8, C72), on
// the test database: in which order a request is refused, and what each answer holds. The browser's
// cookies are a jar of the test's own; the page is mocked, because the test database has no `pub`; the
// clock stands still in a year long past, because the daily count is one row for everybody.

import type { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sql } from '../db';
import type { PageRef } from './types';

const jar = new Map<string, string>();
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined) }) }));
vi.mock('@/lib/db', async () => ({ sql: (await import('@/test/db')).testSql() }));
vi.mock('./page', () => ({
  resolvePage: async ({ kind, id }: PageRef) => (id === 'U-166' ? { kind, id, titleBn: 'কাপাসিয়া উপজেলা', titleEn: 'Kapasia Upazila', stage: null, planStale: false } : null),
}));

const { sql } = await import('@/lib/db');
const db = sql as unknown as Sql;
const { createSessionRow, SESSION_COOKIE } = await import('../auth/session');
const { sessionCookieValue } = await import('../auth/tokens');
const { LIMITS } = await import('../contrib/limits');
const { ipKey } = await import('../http');
const { rateLimit } = await import('../http/rate-limit');
const { createIdentity, IDENTITY_COOKIE, identityCookieValue } = await import('../identity');
const { newIdentityId } = await import('../identity/token');
const { cleanPosts, seedMember, seedPost } = await import('./testing');
const postRoute = await import('@/app/api/posts/route');
const deleteRoute = await import('@/app/api/posts/[postId]/route');

const NOW = new Date('2005-05-10T06:10:00Z');
const OURS = { origin: 'http://127.0.0.1', 'sec-fetch-site': 'same-origin' };
const accounts: string[] = [];
const identities: string[] = [];
let n = 0;
/** An address of the test range nobody has used. */
const newIp = () => `198.51.100.${++n}`;

interface Ask {
  ip?: string;
  from?: Record<string, string>;
  /** Sent as it is when it is text. */
  body?: unknown;
}
const request = (method: string, path: string, { ip = newIp(), from = OURS, body }: Ask) =>
  new Request(`http://127.0.0.1${path}`, { method, headers: { ...from, 'x-real-ip': ip }, body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body) }) as unknown as NextRequest;
const good = (over: object = {}) => ({ key: newIdentityId(), page: { kind: 'place', id: 'U-166' }, body: 'রাস্তা ভাঙা', ...over });
async function answer(response: Response) {
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
}
const send = async (body: unknown = good(), ask: Omit<Ask, 'body'> = {}) => answer(await postRoute.POST(request('POST', '/api/posts', { ...ask, body })));
const remove = async (postId: string, ask: Ask = {}) => answer(await deleteRoute.DELETE(request('DELETE', `/api/posts/${encodeURIComponent(postId)}`, ask), { params: Promise.resolve({ postId }) }));

async function signIn(accountId: string): Promise<void> {
  jar.set(SESSION_COOKIE, sessionCookieValue(await createSessionRow(accountId, null, db)));
}
async function member(): Promise<string> {
  const id = await seedMember({ displayName: 'e2e routes' }, db);
  accounts.push(id);
  return id;
}
const setBlocked = (accountId: string, on: boolean) =>
  db`update app.account set blocked_at = ${on ? new Date() : null}, block_reason = ${on ? 'e2e block' : null} where account_id = ${accountId}`;

const forget = async () => {
  await db`delete from app.post_tally where day = '2005-05-10'`;
  await db`delete from app.rate_limit where bucket like 'posts:%' and window_start between '2005-05-01' and '2005-06-01'`;
};
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  await forget();
});
beforeEach(() => {
  jar.clear();
  const settings = {
    DESHMAP_NET_POSTS: 'on',
    DESHMAP_NET_PAGES_FEED: 'on',
    DESHMAP_NET_SIGNUP: 'on',
    DESHMAP_CONTACT_KEY: 'ab'.repeat(32),
    DESHMAP_SMS_TRANSPORT: 'screen',
    DESHMAP_PREVIEW_KEY: 'made-up',
    DESHMAP_SESSION_KEY: 'cd'.repeat(32),
    DESHMAP_ORIGIN: 'http://127.0.0.1',
    DESHMAP_POSTS_PER_HOUR: '6',
    DESHMAP_POSTS_PER_DAY: '20',
  };
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
});
afterAll(async () => {
  vi.useRealTimers();
  await cleanPosts({ accounts }, db);
  await db`delete from app.account where account_id = any(${accounts})`;
  await db`delete from app.identity where identity_id = any(${identities})`;
  await forget();
  vi.unstubAllEnvs();
  await db.end({ timeout: 5 });
});

describe('POST /api/posts', () => {
  it('refuses in one order: each fault is named only when those before it are gone', async () => {
    const me = await member();
    const ip = newIp();
    await rateLimit({ ...LIMITS.postsIp, key: ipKey(ip), cost: LIMITS.postsIp.limit }, db);
    vi.stubEnv('DESHMAP_POSTS_PER_HOUR', '1');
    await signIn(me);
    expect((await send()).status).toBe(201);
    jar.clear();

    const says = async (body: unknown, ask: Omit<Ask, 'body'> = {}) => {
      const { status, body: problem } = await send(body, ask);
      return `${status} ${problem.type}`;
    };
    const gone = { page: { kind: 'work', id: 'T-1' } };
    vi.stubEnv('DESHMAP_NET_POSTS', 'off');
    expect(await says('{', { ip, from: {} })).toBe('404 not_found');
    vi.stubEnv('DESHMAP_NET_POSTS', 'on');
    expect(await says('{', { ip, from: {} })).toBe('403 forbidden');
    expect(await says('{', { ip })).toBe('429 rate_limited');
    expect(await says(`"${'x'.repeat(20_000)}"`)).toBe('413 payload_too_large');
    expect(await says('{')).toBe('400 bad_request');
    expect(await says(good({ ...gone, body: '' }))).toBe('401 signed_out');
    await signIn(me);
    await setBlocked(me, true);
    expect(await says(good({ ...gone, body: '' }))).toBe('403 blocked');
    await setBlocked(me, false);
    expect(await says(good({ ...gone, body: '' }))).toBe('404 no_such_page');
    expect(await says(good({ body: '' }))).toBe('422 empty_post');
    expect(await says(good({ body: 'ক্ষ'.repeat(501) }))).toBe('422 post_too_long');
    expect(await says(good())).toBe('429 posts_per_hour');
    vi.stubEnv('DESHMAP_POSTS_PER_HOUR', '2');
    expect((await send()).status).toBe(201);
  });

  it('answers 201 with the post’s address and state, and 200 with the same to a second try', async () => {
    const me = await member();
    await signIn(me);
    const body = good();
    const first = await send(body);
    expect(first.status).toBe(201);
    expect(first.headers.get('cache-control')).toBe('private, no-store');
    expect(first.body).toEqual({ id: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/), path: `/p/${first.body.id}`, state: 'public' });
    const again = await send(body);
    expect([again.status, again.body, again.headers.get('cache-control')]).toEqual([200, first.body, 'private, no-store']);
    expect(await db`select post_id, page_kind, page_id, body from app.post where account_id = ${me}`).toEqual([{ post_id: first.body.id, page_kind: 'place', page_id: 'U-166', body: 'রাস্তা ভাঙা' }]);
  });

  it('at a limit says which one, and in how many seconds the member can post again', async () => {
    await signIn(await member());
    for (let i = 0; i < 6; i++) expect((await send()).status).toBe(201);
    const hour = await send();
    expect(hour.body).toMatchObject({ type: 'posts_per_hour', status: 429, retryAfter: 50 * 60 });
    expect(hour.headers.get('retry-after')).toBe('3000');
    vi.stubEnv('DESHMAP_POSTS_PER_DAY', '6');
    expect((await send()).body).toMatchObject({ type: 'posts_per_day', retryAfter: (11 * 60 + 50) * 60 });
  });

  it.each<[string, unknown]>([
    ['no key', { ...good(), key: undefined }],
    ['a key of another length', good({ key: 'x'.repeat(21) })],
    ['a kind of page that is none', good({ page: { kind: 'person', id: '1' } })],
    ['a page with more in it', good({ page: { kind: 'place', id: 'U-166', title: 'x' } })],
    ['a field nobody asked for', good({ state: 'public' })],
    ['words that are no text', good({ body: 7 })],
    ['a list', []],
    ['nothing', ''],
  ])('takes no other body: %s', async (_, body) => {
    await signIn(await member());
    const { status, body: problem } = await send(body);
    expect([status, problem.type]).toEqual([400, 'bad_request']);
  });

  it('is closed on a device that was blocked, whoever is signed in there', async () => {
    await signIn(await member());
    const { identityId } = await createIdentity(db);
    identities.push(identityId);
    jar.set(IDENTITY_COOKIE, identityCookieValue(identityId));
    expect((await send()).status).toBe(201);
    await db`update app.identity set blocked_at = now(), block_reason = 'e2e block' where identity_id = ${identityId}`;
    expect((await send()).body).toMatchObject({ status: 403, type: 'blocked' });
  });
});

describe('DELETE /api/posts/[postId]', () => {
  it('refuses in the same order; somebody else’s post by its name, and a hidden one, an unknown and a malformed id alike', async () => {
    const me = await member();
    const mine = (await seedPost({ accountId: me }, db)).postId;
    const other = await member();
    const theirs = (await seedPost({ accountId: other }, db)).postId;
    const hidden = (await seedPost({ accountId: other, state: 'hidden' }, db)).postId;
    const ip = newIp();
    await rateLimit({ ...LIMITS.postsIp, key: ipKey(ip), cost: LIMITS.postsIp.limit }, db);
    const says = async (ask: Ask = {}) => {
      const { status, body } = await remove(mine, ask);
      return `${status} ${body.type}`;
    };
    vi.stubEnv('DESHMAP_NET_POSTS', 'off');
    expect(await says({ ip, from: {} })).toBe('404 not_found');
    vi.stubEnv('DESHMAP_NET_POSTS', 'on');
    expect(await says({ ip, from: {} })).toBe('403 forbidden');
    expect(await says({ ip })).toBe('429 rate_limited');
    expect(await says()).toBe('401 signed_out');
    await signIn(me);
    await rateLimit({ ...LIMITS.postsDeleteAccount, key: me, cost: LIMITS.postsDeleteAccount.limit }, db);
    expect(await says()).toBe('429 rate_limited');
    await db`delete from app.rate_limit where bucket = ${LIMITS.postsDeleteAccount.bucket} and window_start < '2006-01-01'`;
    const answers = [];
    for (const postId of [hidden, newIdentityId(), 'x', `${mine}\u0000`]) answers.push(await remove(postId));
    for (const { status, body } of answers) expect([status, body]).toEqual([404, { type: 'not_found', title: 'Not found', status: 404 }]);
    // Everybody can read this one: that it is not theirs is no secret, and the member learns that somebody else is signed in.
    const refused = await remove(theirs);
    expect([refused.status, refused.body.type]).toEqual([403, 'not_yours']);
    expect(await db`select post_id from app.post where post_id = any(${[mine, theirs, hidden]})`).toHaveLength(3);
  });

  it('answers 204 once, also to a member who may not post for now; after that there is no such post', async () => {
    const me = await member();
    await signIn(me);
    vi.stubEnv('DESHMAP_POSTS_PER_HOUR', '1');
    const { body } = await send();
    expect((await send()).status).toBe(429);
    const gone = await remove(body.id);
    expect([gone.status, gone.body, gone.headers.get('cache-control')]).toEqual([204, null, 'private, no-store']);
    expect((await remove(body.id)).status).toBe(404);
    expect(await db`select 1 from app.post where account_id = ${me}`).toHaveLength(0);
  });

  it('uses up nothing of what a member may post', async () => {
    const me = await member();
    await signIn(me);
    vi.stubEnv('DESHMAP_POSTS_PER_HOUR', '2');
    vi.stubEnv('DESHMAP_POSTS_PER_DAY', '2');
    for (let i = 0; i < 3; i++) expect((await remove((await seedPost({ accountId: me }, db)).postId)).status).toBe(204);
    expect([(await send()).status, (await send()).status, (await send()).status]).toEqual([201, 201, 429]);
  });

  it('is open to a member who is blocked: what one has posted can be deleted at any time (C7)', async () => {
    const me = await member();
    await signIn(me);
    const { body } = await send();
    await setBlocked(me, true);
    expect((await send()).status).toBe(403);
    expect((await remove(body.id)).status).toBe(204);
  });

  it('is all there is for a post that exists: no address edits one, and nothing else is answered there', async () => {
    const methods = (route: object) => Object.keys(route).filter((name) => /^[A-Z]+$/.test(name)).sort();
    expect(methods(postRoute)).toEqual(['POST']);
    expect(methods(deleteRoute)).toEqual(['DELETE', 'GET', 'POST']);
    for (const method of ['GET', 'POST'] as const) expect((await answer(await deleteRoute[method]())).body).toEqual({ type: 'not_found', title: 'Not found', status: 404 });
  });
});
