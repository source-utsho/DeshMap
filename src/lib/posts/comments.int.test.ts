// Comments on a post (docs/specs/network-3-posts, C7, C8, C31, C36, C73), in the test database and
// through their two addresses. Nothing here reads `pub`. The browser's cookies are a jar of the test's
// own. The clock is given, a year long past, so that a day's limit starts and ends where the test says.

import type { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sql } from '../db';
import { type CommentList, WRITTEN_BY } from './types';

const jar = new Map<string, string>();
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined) }) }));
vi.mock('@/lib/db', async () => ({ sql: (await import('@/test/db')).testSql() }));

const { sql } = await import('@/lib/db');
const db = sql as unknown as Sql;
const { atOneMoment } = await import('@/test/at-one-moment');
const { slowed } = await import('@/test/slowed');
const { testSql } = await import('@/test/db');
const { createSessionRow, SESSION_COOKIE } = await import('../auth/session');
const { sessionCookieValue } = await import('../auth/tokens');
const { LIMITS } = await import('../contrib/limits');
const { hitsNow, rateLimit } = await import('../http/rate-limit');
const { newIdentityId } = await import('../identity/token');
const { commentsOf, createComment, deleteComment, COMMENTS_PAGE } = await import('./comments');
const { memberMark, memberTag } = await import('./mark');
const { cleanPosts, seedComment, seedMember, seedPost } = await import('./testing');
const list = await import('@/app/api/posts/[postId]/comments/route');
const one = await import('@/app/api/comments/[commentId]/route');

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

/** Holds a lock while the requests of a race come up to it. */
const other = testSql() as unknown as Sql;
const HOUR = 3600_000;
/** Each test has a day of its own, from noon in Dhaka. */
let noon = Date.parse('2006-02-01T06:00:00Z');
const at = (hours = 0) => new Date(noon + hours * HOUR);

const accounts: string[] = [];
async function member(displayName = 'e2e মন্তব্য'): Promise<string> {
  const id = await seedMember({ displayName }, db);
  accounts.push(id);
  return id;
}
let author: string;
let me: string;
let postId: string;

interface Try { by?: string; on?: string; key?: string; body?: string; now?: Date; env?: Record<string, string> }
const comment = ({ by = me, on = postId, key = newIdentityId(), body = 'আমিও দেখেছি।', now = at(), env = {} }: Try = {}) => createComment({ accountId: by, postId: on, key, body }, { db, now, env });
async function made(options: Try = {}) {
  const answer = await comment(options);
  if (!answer.ok || !answer.made) throw new Error(`not made: ${JSON.stringify(answer)}`);
  return answer;
}
async function listed(on = postId, viewer: string | null = null): Promise<CommentList> {
  const answer = await commentsOf(on, { viewer: viewer ? { accountId: viewer } : null }, db);
  if (answer === null || typeof answer === 'string') throw new Error(`no list: ${answer}`);
  return answer;
}
const words = async (on = postId) => (await listed(on)).comments.map((c) => c.body);
const usedToday = (by = me, now = at()) => hitsNow({ bucket: 'comments:acct:day', key: by, windowSec: 86_400 }, db, new Date(now.getTime() + 6 * HOUR));
const rows = async (on = postId) => Number((await db<{ n: number }[]>`select count(*)::int as n from app.post_comment where post_id = ${on}`)[0]!.n);

const forget = () => db`delete from app.rate_limit where bucket like 'comments:acct%'`;
beforeAll(async () => {
  await forget();
  author = await member('e2e লেখক');
});
beforeEach(async () => {
  noon += 48 * HOUR;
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

describe('a comment', () => {
  it('is there for everybody at once, under its member’s name, in the words that were typed', async () => {
    const body = 'দেখুন <b>https://example.com</b>\nদ্বিতীয় লাইন';
    const answer = await made({ body: `  ${body}  ` });
    const view = { id: answer.comment.id, name: 'e2e মন্তব্য', mark: memberMark(me), at: at().toISOString(), body };
    expect(answer).toEqual({ ok: true, made: true, state: 'public', comment: { ...view, mine: true }, comments: 1, readAt: expect.any(Number) });
    expect(await listed()).toEqual({ comments: [{ ...view, mine: false }], next: null });
    expect((await listed(postId, me)).comments[0]!.mine).toBe(true);
    expect((await listed(postId, author)).comments[0]!.mine).toBe(false);
  });

  it('has 1 to 300 letters, counted as people see them', async () => {
    const letters = (n: number) => 'ক্ষি'.repeat(n);
    expect(await comment({ body: letters(301) })).toEqual({ ok: false, reason: 'comment_too_long' });
    expect(await comment({ body: ' \n\u200d ' })).toEqual({ ok: false, reason: 'empty_comment' });
    expect(await usedToday()).toBe(0);
    expect((await made({ body: letters(300) })).comment.body).toBe(letters(300));
  });

  it('left by somebody who has gone has no name and no colour', async () => {
    await seedComment({ postId, accountId: null, body: 'রয়ে গেছে' }, db);
    expect((await listed()).comments).toMatchObject([{ name: null, mark: null, mine: false, body: 'রয়ে গেছে' }]);
  });
});

describe('the list', () => {
  it('goes from the oldest on, 50 at a time, each once, also where two came in one moment, and ends after ten requests', async () => {
    // Three to a moment, so that every part ends in the middle of one.
    await db`
      insert into app.post_comment (comment_id, post_id, account_id, body, created_at)
      select lpad(to_hex(n * 7919 % 100003), 22, '0'), ${postId}, ${me}, n::text, ${at()}::timestamptz + (n / 3) * interval '1 second' from generate_series(0, 511) n`;
    const parts: CommentList[] = [];
    for (let cursor: string | null = null, i = 0; i === 0 || cursor; i++) {
      const part = await commentsOf(postId, { cursor }, db);
      if (part === null || typeof part === 'string') throw new Error('no part');
      parts.push(part);
      cursor = part.next;
    }
    expect(parts.map((p) => p.comments.length)).toEqual(Array(10).fill(COMMENTS_PAGE));
    expect(parts.map((p) => p.ended)).toEqual([...Array(9).fill(undefined), true]);
    const all = parts.flatMap((p) => p.comments);
    expect(new Set(all.map((c) => c.id)).size).toBe(500);
    expect(all.map((c) => Math.floor(Number(c.body) / 3))).toEqual(Array.from({ length: 500 }, (_, i) => Math.floor(i / 3)));

    const { postId: elsewhere } = await seedPost({ accountId: author }, db);
    const [cursor] = parts.map((p) => p.next);
    expect(await commentsOf(elsewhere, { cursor }, db), 'a cursor of another post').toBeNull();
    expect(await commentsOf(postId, { cursor: `${cursor!.slice(0, -1)}${cursor!.endsWith('A') ? 'B' : 'A'}` }, db), 'a cursor somebody changed').toBeNull();
  });

  it('leaves out what is not shown, and does not count it', async () => {
    await seedComment({ postId, accountId: me, body: 'দেখা যায়', createdAt: at() }, db);
    for (const state of ['waiting', 'hidden', 'removed'] as const) await seedComment({ postId, accountId: me, state }, db);
    await seedComment({ postId, accountId: me, clockDueAt: new Date(Date.now() - 1000) }, db);
    await seedComment({ postId, accountId: me, clockDueAt: new Date(Date.now() + HOUR), body: 'সময় আছে', createdAt: at(1) }, db);
    expect((await listed(postId, me)).comments.map((c) => c.body)).toEqual(['দেখা যায়', 'সময় আছে']);
    expect((await made({ by: author })).comments).toBe(3);
  });

  it('of a post that is not shown is there for nobody, its author neither, and nobody can comment on it', async () => {
    const closed = [
      ...(await Promise.all((['waiting', 'hidden', 'removed'] as const).map((state) => seedPost({ accountId: author, state }, db)))),
      await seedPost({ accountId: author, clockDueAt: new Date(Date.now() - 1000) }, db),
    ].map((p) => p.postId);
    for (const on of closed) await seedComment({ postId: on, accountId: me, body: 'ঢাকা' }, db);
    for (const on of [...closed, newIdentityId(), 'nothing', '']) {
      for (const viewer of [null, { accountId: author }, { accountId: me }]) expect(await commentsOf(on, { viewer }, db), on).toBe('not_there');
      for (const by of [me, author]) expect(await comment({ by, on }), on).toEqual({ ok: false, reason: 'no_such_post' });
    }
    expect(await usedToday(), 'counted for nothing').toBe(0);
  });
});

describe('the same comment sent again', () => {
  it('is the first one, once, whatever has changed since', async () => {
    const key = newIdentityId();
    const first = await made({ key, body: 'একবার' });
    expect(await comment({ key, body: 'অন্য কথা' })).toMatchObject({ ok: true, made: false, state: 'public', comments: 1, comment: first.comment });
    expect(await words()).toEqual(['একবার']);
    expect(await usedToday()).toBe(1);
    // Another member's key of the same letters is another key.
    expect(await comment({ by: author, key })).toMatchObject({ ok: true, made: true });
    await db`update app.post set state = 'hidden' where post_id = ${postId}`;
    expect(await comment({ key })).toMatchObject({ ok: true, made: false, comment: { id: first.comment.id }, comments: 0 });
  });

  it('at one moment makes one, also where the first takes the last place of the day', async () => {
    for (const limit of ['100', '1']) {
      const env = { DESHMAP_COMMENTS_PER_DAY: limit };
      const by = await member();
      const key = newIdentityId();
      const again = () => comment({ by, key, env });
      const answers = await atOneMoment(other, (tx) => tx`select 1 from app.account where account_id = ${by} for update`, [again, again]);
      expect(answers.map((a) => a.ok && a.made).sort()).toEqual([false, true]);
      expect(new Set(answers.map((a) => a.ok && a.comment.id)).size).toBe(1);
      expect(await usedToday(by)).toBe(1);
    }
  });
});

describe('the limit of one member', () => {
  it('is 100 in a day in Dhaka, or what the owner has set', async () => {
    await rateLimit({ bucket: 'comments:acct:day', key: me, limit: 100, windowSec: 86_400, cost: 99 }, db, at(6));
    await made();
    // Noon in Dhaka: twelve hours to midnight.
    expect(await comment()).toEqual({ ok: false, reason: 'comments_per_day', retryAfterSec: 12 * 3600 });
    expect(await rows()).toBe(1);
    await made({ by: author }); // nobody else is held up
    await made({ now: at(12) });

    const by = await member();
    const env = { DESHMAP_COMMENTS_PER_DAY: '2' };
    await made({ by, env });
    await made({ by, env });
    expect(await comment({ by, env })).toMatchObject({ reason: 'comments_per_day' });
    expect(await usedToday(by), 'a refusal uses up nothing').toBe(2);
  });

  it('holds for two at one moment', async () => {
    const env = { DESHMAP_COMMENTS_PER_DAY: '1' };
    const answers = await atOneMoment(other, (tx) => tx`select 1 from app.account where account_id = ${me} for update`, [() => comment({ env }), () => comment({ env })]);
    expect(answers.map((a) => (a.ok ? 'made' : a.reason)).sort()).toEqual(['comments_per_day', 'made']);
    expect(await rows()).toBe(1);
  });
});

describe('what happens at the same moment', () => {
  it('the post is deleted or hidden: the comment is refused, and counts for nothing', async () => {
    const gone = await atOneMoment(other, (tx) => tx`delete from app.post where post_id = ${postId}`, [() => comment()], 'saved');
    expect(gone).toEqual([{ ok: false, reason: 'no_such_post' }]);
    ({ postId } = await seedPost({ accountId: author }, db));
    const hidden = await atOneMoment(other, (tx) => tx`update app.post set state = 'hidden' where post_id = ${postId}`, [() => comment()], 'saved');
    expect(hidden).toEqual([{ ok: false, reason: 'no_such_post' }]);
    expect(await usedToday()).toBe(0);
  });

  it('the member is blocked or gone: the comment is refused', async () => {
    const blocked = await atOneMoment(other, (tx) => tx`update app.account set blocked_at = now(), block_reason = 'e2e' where account_id = ${me}`, [() => comment()], 'saved');
    expect(blocked).toEqual([{ ok: false, reason: 'blocked' }]);
    const by = await member();
    expect(await atOneMoment(other, (tx) => tx`delete from app.account where account_id = ${by}`, [() => comment({ by })], 'saved')).toEqual([{ ok: false, reason: 'signed_out' }]);
    expect(await rows()).toBe(0);
  });
});

it('the number that comes with an answer is as old as the look for it: a comment written while it is on its way is newer', async () => {
  const slow = slowed(db);
  const answer = await createComment({ accountId: me, postId, key: newIdentityId(), body: 'এক' }, { db: slow.db, now: at(), env: {} });
  if (!answer.ok) throw new Error(answer.reason);
  expect(answer.readAt).toBeLessThanOrEqual(slow.asked.at(-1)!);
  const left = await deleteComment({ accountId: me, commentId: answer.comment.id }, { db: slow.db });
  if (typeof left === 'string') throw new Error(left);
  expect(left.readAt).toBeLessThanOrEqual(slow.asked.at(-1)!);
});

describe('deleting a comment', () => {
  const remove = (commentId: string, by = me) => deleteComment({ accountId: by, commentId }, { db });

  it('takes one’s own away for everybody at once, in every state, and says how many are left', async () => {
    const kept = await made({ by: author });
    for (const state of ['public', 'waiting', 'hidden', 'removed'] as const) {
      expect(await remove(await seedComment({ postId, accountId: me, state }, db)), state).toEqual({ comments: 1, readAt: expect.any(Number) });
    }
    expect((await listed()).comments.map((c) => c.id)).toEqual([kept.comment.id]);
    const mine = await made();
    await remove(mine.comment.id);
    expect(await usedToday(), 'nothing is given back').toBe(1);
  });

  it('of somebody else is refused where everybody can read it; else there is nothing to say of it', async () => {
    const theirs = await seedComment({ postId, accountId: author }, db);
    const hidden = await seedComment({ postId, accountId: author, state: 'hidden' }, db);
    const nobodys = await seedComment({ postId, accountId: null }, db);
    expect([await remove(theirs), await remove(nobodys), await remove(hidden), await remove(newIdentityId()), await remove('x')]).toEqual(['not_yours', 'not_yours', 'not_there', 'not_there', 'not_there']);
    expect(await rows()).toBe(3);
  });
});

describe('the addresses', () => {
  const OURS = { origin: 'http://127.0.0.1', 'sec-fetch-site': 'same-origin' };
  let ip = 0;
  const request = (path: string, method: string, body?: unknown, headers: Record<string, string> = OURS) =>
    Object.assign(new Request(`http://127.0.0.1${path}`, { method, headers: { 'x-real-ip': `198.51.100.${(ip = (ip % 250) + 1)}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), {
      nextUrl: new URL(`http://127.0.0.1${path}`),
    }) as unknown as NextRequest;
  const signIn = async (who: string) => void jar.set(SESSION_COOKIE, sessionCookieValue(await createSessionRow(who, null, db)));
  const read = async (query = '', on = postId) => list.GET(request(`/api/posts/${on}/comments${query}`, 'GET'), { params: Promise.resolve({ postId: on }) });
  const send = async (body: unknown, on = postId, headers = OURS as Record<string, string>) => list.POST(request(`/api/posts/${on}/comments`, 'POST', body, headers), { params: Promise.resolve({ postId: on }) });
  const drop = async (id: string) => one.DELETE(request(`/api/comments/${id}`, 'DELETE'), { params: Promise.resolve({ commentId: id }) });
  const said = async (response: Response) => ({ status: response.status, type: ((await response.json().catch(() => null)) as { type?: string } | null)?.type });
  const good = () => ({ key: newIdentityId(), body: 'ঠিক কথা' });

  it('do not exist while posts are off', async () => {
    vi.stubEnv('DESHMAP_NET_POSTS', 'off');
    await signIn(me);
    for (const response of [await read(), await send(good()), await drop(newIdentityId())]) expect(response.status).toBe(404);
    vi.stubEnv('DESHMAP_NET_POSTS', 'on');
  });

  it('refuse in one order: another site, the body, who asks, the post, the words, the limit', async () => {
    const nowhere = newIdentityId();
    const long = 'ক'.repeat(301);
    expect(await said(await send({}, nowhere, { origin: 'https://elsewhere.example.com' }))).toMatchObject({ status: 403 });
    for (const bad of [{}, { key: 'x', body: 'y' }, { ...good(), body: 7 }, { ...good(), accountId: me }]) expect((await send(bad, nowhere)).status, JSON.stringify(bad)).toBe(400);
    expect((await send({ ...good(), body: 'ক'.repeat(9_000) }, nowhere)).status).toBe(413);
    expect(await said(await send({ ...good(), body: long }, nowhere))).toEqual({ status: 401, type: 'signed_out' });
    await signIn(me);
    await db`update app.account set blocked_at = now(), block_reason = 'e2e' where account_id = ${me}`;
    expect(await said(await send({ ...good(), body: long }, nowhere))).toEqual({ status: 403, type: 'blocked' });
    await db`update app.account set blocked_at = null, block_reason = null where account_id = ${me}`;
    // Written while another member was signed in, in another tab.
    expect(await said(await send({ ...good(), body: long }, nowhere, { ...OURS, [WRITTEN_BY]: memberTag(author) }))).toEqual({ status: 409, type: 'another_member' });
    vi.stubEnv('DESHMAP_COMMENTS_PER_DAY', '1');
    expect((await send(good(), postId, { ...OURS, [WRITTEN_BY]: memberTag(me) })).status).toBe(201);
    expect(await said(await send({ ...good(), body: long }, nowhere))).toEqual({ status: 404, type: 'no_such_post' });
    expect(await said(await send({ ...good(), body: long }))).toEqual({ status: 422, type: 'comment_too_long' });
    expect(await said(await send({ ...good(), body: ' ' }))).toEqual({ status: 422, type: 'empty_comment' });
    const over = await send(good());
    expect(over.headers.get('retry-after')).toMatch(/^[1-9]\d*$/);
    expect(await said(over)).toEqual({ status: 429, type: 'comments_per_day' });
  });

  it('answer with the comment as its writer reads it, and nobody’s account', async () => {
    await signIn(me);
    const sent = good();
    const first = await send(sent);
    expect(first.status).toBe(201);
    expect(first.headers.get('cache-control')).toBe('private, no-store');
    const answer = (await first.json()) as Record<string, unknown> & { comment: { id: string } };
    expect(Object.keys(answer).sort()).toEqual(['comment', 'comments', 'readAt', 'state']);
    expect(Object.keys(answer.comment).sort()).toEqual(['at', 'body', 'id', 'mark', 'mine', 'name']);
    const again = await send(sent);
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ comment: { id: answer.comment.id } });

    for (const viewer of [me, author, null]) {
      jar.clear();
      if (viewer) await signIn(viewer);
      const response = await read();
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      const text = await response.text();
      expect((JSON.parse(text) as CommentList).comments).toMatchObject([{ id: answer.comment.id, mine: viewer === me }]);
      for (const id of accounts) expect(text).not.toContain(id);
    }
    expect((await read('', newIdentityId())).status).toBe(404);
    for (const bad of ['?cursor=x', '?cursor=', '?limit=200', `?by=${me}`]) expect((await read(bad)).status, bad).toBe(400);
  });

  it('a blocked member writes nothing, and still deletes what is theirs; a member has a limit for that', async () => {
    const [mine, second, theirs] = [await seedComment({ postId, accountId: me }, db), await seedComment({ postId, accountId: me }, db), await seedComment({ postId, accountId: author }, db)];
    expect(await said(await drop(mine))).toEqual({ status: 401, type: 'signed_out' });
    await signIn(me);
    await db`update app.account set blocked_at = now(), block_reason = 'e2e' where account_id = ${me}`;
    const gone = await drop(mine);
    expect([gone.status, await gone.json()]).toEqual([200, { comments: 2, readAt: expect.any(Number) }]);
    expect(await said(await drop(theirs))).toEqual({ status: 403, type: 'not_yours' });
    expect((await drop(mine)).status).toBe(404);
    await rateLimit({ ...LIMITS.commentsDeleteAccount, key: me, cost: LIMITS.commentsDeleteAccount.limit }, db);
    expect((await drop(second)).status).toBe(429);
  });
});
