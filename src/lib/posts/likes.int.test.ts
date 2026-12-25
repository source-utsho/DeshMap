// The heart (docs/specs/network-3-posts, C32), in the test database and through its address: one for
// each member on a post, taken back by the same tap, counted by what changed, and told to nobody.

import type { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sql } from '../db';

const jar = new Map<string, string>();
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined) }) }));
vi.mock('@/lib/db', async () => ({ sql: (await import('@/test/db')).testSql() }));

const { sql } = await import('@/lib/db');
const db = sql as unknown as Sql;
const { atOneMoment } = await import('@/test/at-one-moment');
const { testSql } = await import('@/test/db');
const { createSessionRow, SESSION_COOKIE } = await import('../auth/session');
const { sessionCookieValue } = await import('../auth/tokens');
const { LIMITS } = await import('../contrib/limits');
const { hitsNow, rateLimit } = await import('../http/rate-limit');
const { newIdentityId } = await import('../identity/token');
const { createComment } = await import('./comments');
const { setLike } = await import('./likes');
const { cleanPosts, seedMember, seedPost } = await import('./testing');
const route = await import('@/app/api/posts/[postId]/like/route');

const SETTINGS = {
  DESHMAP_NET_POSTS: 'on',
  DESHMAP_NET_PAGES_FEED: 'on',
  DESHMAP_NET_SIGNUP: 'on',
  DESHMAP_CONTACT_KEY: 'ab'.repeat(32),
  DESHMAP_SMS_TRANSPORT: 'screen',
  DESHMAP_PREVIEW_KEY: 'made-up',
  DESHMAP_SESSION_KEY: 'cd'.repeat(32),
  DESHMAP_ORIGIN: 'http://127.0.0.1',
  DESHMAP_COMMENTS_PER_DAY: '',
};

const other = testSql() as unknown as Sql;
const NOW = new Date('2006-08-01T06:10:00Z');
const accounts: string[] = [];
async function member(): Promise<string> {
  const id = await seedMember({ displayName: 'e2e লাইক' }, db);
  accounts.push(id);
  return id;
}
let author: string;
let me: string;
let postId: string;
const like = (on = true, by = me, post = postId) => setLike({ accountId: by, postId: post, on }, { db, now: NOW });
/** The number the post carries, and how many likes there are. */
const counted = async (post = postId) => (await db<{ kept: number; rows: number }[]>`
  select like_count as kept, (select count(*)::int from app.post_like l where l.post_id = p.post_id) as rows from app.post p where post_id = ${post}`)[0];
const used = (by = me) => hitsNow({ ...LIMITS.likesAccount, key: by }, db, NOW);
const forget = () => db`delete from app.rate_limit where bucket = ${LIMITS.likesAccount.bucket}`;

beforeAll(async () => {
  await forget();
  author = await member();
});
beforeEach(async () => {
  jar.clear();
  for (const [name, value] of Object.entries(SETTINGS)) vi.stubEnv(name, value);
  me = await member();
  ({ postId } = await seedPost({ accountId: author }, db));
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await cleanPosts({ accounts }, db);
  await db`delete from app.account where account_id = any(${accounts})`;
  await forget();
  await Promise.all([db, other].map((client) => client.end({ timeout: 5 })));
});

describe('a like', () => {
  it('is one for each member, the author too, and is taken back', async () => {
    expect(await like()).toEqual({ ok: true, liked: true, likes: 1, readAt: expect.any(Number) });
    expect(await like(true, author)).toMatchObject({ liked: true, likes: 2 });
    expect(await like(false)).toMatchObject({ liked: false, likes: 1 });
    expect(await counted()).toEqual({ kept: 1, rows: 1 });
  });

  it('is counted by what changed: given twice it is one, taken back where there is none it takes nothing', async () => {
    expect(await like(false)).toMatchObject({ ok: true, liked: false, likes: 0 });
    for (const on of [true, true, true]) expect(await like(on)).toMatchObject({ liked: true, likes: 1 });
    for (const on of [false, false]) expect(await like(on)).toMatchObject({ liked: false, likes: 0 });
    expect(await counted()).toEqual({ kept: 0, rows: 0 });
  });

  it('two at one moment: of two members two, of one member one, given and taken back none', async () => {
    const hold = (tx: Sql) => tx`select 1 from app.post where post_id = ${postId} for update`;
    const two = await atOneMoment(other, hold, [() => like(), () => like(true, author)]);
    expect(two.map((a) => a.ok && a.likes).sort()).toEqual([1, 2]);
    expect(await counted()).toEqual({ kept: 2, rows: 2 });
    const once = await atOneMoment(other, hold, [() => like(false), () => like(false)]);
    expect(once.map((a) => a.ok && a.likes)).toEqual([1, 1]);
    const both = await atOneMoment(other, hold, [() => like(), () => like(false)]);
    expect(both.map((a) => a.ok && a.likes)).toEqual([2, 1]);
    expect(await counted()).toEqual({ kept: 1, rows: 1 });
  });

  it('says when it was counted: once it is there for everybody, so that a copy read before it is known to be older', async () => {
    let freed = 0;
    const before = async () => {
      await db`select 1 from app.post where post_id = ${postId} for update`;
      freed = Date.now();
      return null;
    };
    const [, answer] = await atOneMoment<Awaited<ReturnType<typeof like>> | null>(other, (tx) => tx`select 1 from app.post where post_id = ${postId} for update`, [before, () => like()]);
    expect(answer).toMatchObject({ ok: true, likes: 1 });
    expect(answer!.ok && answer!.readAt).toBeGreaterThanOrEqual(freed);
  });

  it('while others comment on the same post: nobody waits for ever', async () => {
    const crowd = await Promise.all(Array.from({ length: 8 }, member));
    const answers = await Promise.all(
      crowd.flatMap((by) => [like(true, by), createComment({ accountId: by, postId, key: newIdentityId(), body: 'কথা' }, { db, now: NOW, env: {} }), like(false, by), like(true, by)]),
    );
    expect(answers.every((a) => a.ok)).toBe(true);
    expect(await counted()).toMatchObject({ kept: (await counted())!.rows });
  });

  it('is only for a post that is shown, for its author too', async () => {
    const closed = [
      ...(await Promise.all((['waiting', 'hidden', 'removed'] as const).map((state) => seedPost({ accountId: author, state, likeCount: 4 }, db)))),
      await seedPost({ accountId: author, clockDueAt: new Date(Date.now() - 1000), likeCount: 4 }, db),
    ].map((p) => p.postId);
    for (const post of closed) {
      for (const by of [me, author]) for (const on of [true, false]) expect(await like(on, by, post)).toEqual({ ok: false, reason: 'no_such_post' });
      expect(await counted(post)).toEqual({ kept: 4, rows: 0 });
    }
    for (const post of [newIdentityId(), 'x', '']) expect(await like(true, me, post)).toEqual({ ok: false, reason: 'no_such_post' });
    const hidden = await atOneMoment(other, (tx) => tx`update app.post set state = 'hidden' where post_id = ${postId}`, [() => like()], 'saved');
    expect(hidden).toEqual([{ ok: false, reason: 'no_such_post' }]);
    expect(await used(), 'counted for nothing').toBe(0);
  });

  it('is refused to a member who is blocked or gone, and past 300 in an hour', async () => {
    const [blocked, gone] = [await member(), await member()];
    await db`update app.account set blocked_at = now(), block_reason = 'e2e' where account_id = ${blocked}`;
    await db`delete from app.account where account_id = ${gone}`;
    expect(await like(true, blocked)).toEqual({ ok: false, reason: 'blocked' });
    expect(await like(true, gone)).toEqual({ ok: false, reason: 'signed_out' });
    await rateLimit({ ...LIMITS.likesAccount, key: me, cost: 299 }, db, NOW);
    expect(await like()).toMatchObject({ ok: true });
    expect(await like(false)).toEqual({ ok: false, reason: 'likes_per_hour', retryAfterSec: 50 * 60 });
    expect(await counted()).toEqual({ kept: 1, rows: 1 });
    expect(await used()).toBe(300);
  });
});

describe('the address', () => {
  let ip = 0;
  const send = async (body: unknown, post = postId, headers: Record<string, string> = { origin: 'http://127.0.0.1', 'sec-fetch-site': 'same-origin' }) =>
    route.POST(new Request(`http://127.0.0.1/api/posts/${post}/like`, { method: 'POST', headers: { 'x-real-ip': `198.51.100.${++ip}`, ...headers }, body: JSON.stringify(body) }) as unknown as NextRequest, {
      params: Promise.resolve({ postId: post }),
    });
  const said = async (response: Response) => ({ status: response.status, type: ((await response.json().catch(() => null)) as { type?: string } | null)?.type });
  const signIn = async (who: string) => void jar.set(SESSION_COOKIE, sessionCookieValue(await createSessionRow(who, null, db)));

  it('refuses in one order, and is not there while posts are off', async () => {
    const nowhere = newIdentityId();
    expect((await send({}, nowhere, { origin: 'https://elsewhere.example.com' })).status).toBe(403);
    for (const bad of [{}, { on: 'yes' }, { on: true, by: me }]) expect((await send(bad, nowhere)).status, JSON.stringify(bad)).toBe(400);
    expect(await said(await send({ on: true }, nowhere))).toEqual({ status: 401, type: 'signed_out' });
    await signIn(me);
    expect(await said(await send({ on: true }, nowhere))).toEqual({ status: 404, type: 'no_such_post' });
    await rateLimit({ ...LIMITS.likesAccount, key: me, cost: 300 }, db);
    const over = await send({ on: true });
    expect(over.headers.get('retry-after')).toMatch(/^[1-9]\d*$/);
    expect(await said(over)).toEqual({ status: 429, type: 'likes_per_hour' });
    vi.stubEnv('DESHMAP_NET_POSTS', 'off');
    expect((await send({ on: true })).status).toBe(404);
    vi.stubEnv('DESHMAP_NET_POSTS', 'on');
  });

  it('answers with the number and the reader’s own heart, and nothing of who else', async () => {
    await like(true, author);
    await signIn(me);
    const response = await send({ on: true });
    expect([response.status, response.headers.get('cache-control')]).toEqual([200, 'private, no-store']);
    expect(await response.json()).toEqual({ liked: true, likes: 2, readAt: expect.any(Number) });
  });
});
