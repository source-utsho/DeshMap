// Making and deleting a post (docs/specs/network-3-posts, C3, C7, C8) in the test database. The pages
// are read from the live `pub`, as in production, and are picked from the data. The clock is given, in
// a year long past: the daily counts are one row for everybody, so these tests count on days of their
// own (2004), and remove them.

import { inspect } from 'node:util';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { testSql } from '../../test/db';
import { sql as live, type Sql } from '../db';
import { hitsNow, rateLimit } from '../http/rate-limit';
import { newIdentityId } from '../identity/token';
import { resolvePage } from './page';
import { createPost, deletePost, type CreatePost } from './store';
import { tally } from './tally';
import { cleanPosts, goneRecordId, seedComment, seedMember, seedPost } from './testing';
import { POST_STATES, type PageRef } from './types';

vi.mock('./page', async (importOriginal) => {
  const page = await importOriginal<typeof import('./page')>();
  return { ...page, resolvePage: vi.fn(page.resolvePage) };
});

const db = testSql() as unknown as Sql;
/** A second client, to hold a lock while the two requests of a race come up to it. */
const other = testSql() as unknown as Sql;

const PLACE: PageRef = { kind: 'place', id: 'U-166' };
const WORDS = 'রাস্তা ভাঙা, তিন বছর ধরে।';
const HOUR = 3600_000;
/** Each test has a day of its own, from noon in Dhaka, and the day after it. */
let noon = Date.parse('2004-02-01T06:00:00Z');
const at = (hours = 0, seconds = 0) => new Date(noon + hours * HOUR + seconds * 1000);
/** Midnight in Dhaka at the end of the test's day. */
const midnight = () => new Date(noon + 12 * HOUR);

const accounts: string[] = [];
let me: string;
async function member(): Promise<string> {
  const id = await seedMember({ displayName: 'e2e store' }, db);
  accounts.push(id);
  return id;
}

interface Try {
  by?: string;
  now?: Date;
  key?: string;
  page?: PageRef;
  body?: string;
  env?: Record<string, string>;
}
const post = ({ by = me, now = at(), key = newIdentityId(), page = PLACE, body = WORDS, env = {} }: Try = {}): Promise<CreatePost> =>
  createPost({ accountId: by, key, page, body }, { db, now, env });
async function made(options: Try = {}): Promise<string> {
  const result = await post(options);
  if (!result.ok || !result.made) throw new Error(`not made: ${JSON.stringify(result)}`);
  return result.postId;
}
const posts = async (by = me) => (await db<{ post_id: string }[]>`select post_id from app.post where account_id = ${by} order by created_at, post_id`).map((r) => r.post_id);
const countedToday = async () =>
  Number((await db<{ n: number }[]>`select n from app.post_tally where what = 'made' and day = (${at()}::timestamptz at time zone 'Asia/Dhaka')::date`)[0]?.n ?? 0);
/** What this hour's limit has counted for a member. */
const usedThisHour = (by = me) => hitsNow({ bucket: 'posts:acct', key: by, windowSec: 3600 }, db, at());

/**
 * Lets requests meet at one moment: `hold` takes a lock they need, each one is started and waits (for
 * the lock, or for one that waits) before the next starts, and then the lock is let go. What `hold`
 * wrote is undone, unless it is to be saved.
 */
async function atOneMoment<T>(hold: (tx: Sql) => Promise<unknown>, starts: (() => Promise<T>)[], end: 'undone' | 'saved' = 'undone'): Promise<T[]> {
  const running: Promise<T>[] = [];
  const letGo = new Error('let go');
  await other
    .begin(async (raw) => {
      const [{ holder }] = await raw<{ holder: number }[]>`select pg_backend_pid() as holder`;
      await hold(raw as unknown as Sql);
      for (const start of starts) {
        running.push(start());
        await vi.waitFor(async () => {
          const [{ n }] = await other<{ n: number }[]>`
            with recursive held (pid) as (
              select ${holder}::int union select a.pid from pg_stat_activity a join held h on h.pid = any(pg_blocking_pids(a.pid)))
            select count(*)::int - 1 as n from held`;
          expect(n, 'requests that wait').toBe(running.length);
        }, 10_000);
      }
      if (end === 'undone') throw letGo;
    })
    .catch((error: unknown) => {
      if (error !== letGo) throw error;
    });
  return Promise.all(running);
}

const forget = async () => {
  await db`delete from app.post_tally where day between '2004-01-01' and '2004-12-31'`;
  await db`delete from app.rate_limit where bucket like 'posts:acct%' and window_start < '2005-01-01'`;
};
beforeAll(forget);
beforeEach(async () => {
  noon += 48 * HOUR;
  me = await member();
});
afterAll(async () => {
  await cleanPosts({ accounts }, db);
  await db`delete from app.account where account_id = any(${accounts})`;
  await forget();
  await Promise.all([db, other, live].map((client) => client.end({ timeout: 5 })));
});

describe('a post', () => {
  it('of words on each kind of page is public at once, and keeps the page’s name and a work’s stage of that day', async () => {
    const [work] = await live<{ id: string; office: string; firm: string }[]>`
      select anchor_record_id as id, office_id::text as office, firm_id::text as firm from pub.work
       where stage = 'planned' and plan_stale and office_id is not null limit 1`;
    const [{ firm }] = await live<{ firm: string }[]>`select firm_id::text as firm from pub.firm limit 1`;
    const pages: PageRef[] = [PLACE, { kind: 'work', id: work.id }, { kind: 'office', id: work.office }, { kind: 'firm', id: firm }];
    for (const page of pages) {
      const id = await made({ page, now: at(0, pages.indexOf(page)) });
      const about = await resolvePage(page, at());
      const [row] = await db`select * from app.post where post_id = ${id}`;
      expect(row, page.kind).toMatchObject({
        account_id: me,
        page_kind: page.kind,
        page_id: page.id,
        title_bn: about!.titleBn,
        title_en: about!.titleEn,
        stage_then: page.kind === 'work' ? 'planned' : null,
        plan_stale_then: page.kind === 'work',
        body: WORDS,
        state: 'public',
        clock_due_at: null,
        photo_count: 0,
        like_count: 0,
        created_at: at(0, pages.indexOf(page)),
      });
    }
    expect(await countedToday()).toBe(4);
  });

  it('is kept under the work’s own record id, and on the page of the place that took over', async () => {
    const [{ anchor, plan }] = await live<{ anchor: string; plan: string }[]>`
      select w.anchor_record_id as anchor, r.record_id as plan from pub.work w join pub.record r on r.work_id = w.work_id
       where r.record_id <> w.anchor_record_id and r.kind = 'plan' limit 1`;
    const [{ old, now }] = await live<{ old: string; now: string }[]>`
      select place_id as old, successor_id as now from pub.place where status <> 'current' and successor_id is not null limit 1`;
    await made({ page: { kind: 'work', id: plan } });
    await made({ page: { kind: 'place', id: old }, now: at(0, 1) });
    const rows = await db<{ page_id: string }[]>`select page_id from app.post where account_id = ${me} order by created_at`;
    expect(rows.map((r) => r.page_id)).toEqual([anchor, now]);
  });

  it('keeps its words as they were typed', async () => {
    const body = 'র‍্যাব ও র‍্যালি\n\nদেখুন https://example.com/a?b=1&c=2 <b>ভাঙা</b> <script>alert(1)</script>';
    const id = await made({ body });
    expect((await db`select body from app.post where post_id = ${id}`)[0].body).toBe(body);
  });

  it('is kept as it was checked, without what cannot be seen and can deceive', async () => {
    const id = await made({ body: '  কাজ\u202eশেষ\u202c \u0007হয়নি\u200f\n' });
    expect((await db`select body from app.post where post_id = ${id}`)[0].body).toBe('কাজশেষ হয়নি'.normalize('NFC'));
  });

  it('is refused for a page that is not there, for no words and for too many, and then nothing is counted', async () => {
    for (const page of [{ kind: 'work', id: goneRecordId() }, { kind: 'place', id: 'U-999999' }, { kind: 'firm', id: 'x' }] as PageRef[]) {
      expect(await post({ page })).toEqual({ ok: false, reason: 'no_such_page' });
    }
    expect(await post({ body: ' \n ' })).toEqual({ ok: false, reason: 'empty_post' });
    expect(await post({ body: 'ক্ষ'.repeat(501) })).toEqual({ ok: false, reason: 'post_too_long' });
    expect(await posts()).toEqual([]);
    expect([await usedThisHour(), await countedToday()]).toEqual([0, 0]);
    expect(await post({ body: 'ক্ষ'.repeat(500) })).toMatchObject({ ok: true, made: true });
  });

  it('is refused for a member who has left or was blocked while it was on its way', async () => {
    expect(await post({ by: newIdentityId() })).toEqual({ ok: false, reason: 'signed_out' });
    await db`update app.account set blocked_at = now(), block_reason = 'e2e block' where account_id = ${me}`;
    expect(await post()).toEqual({ ok: false, reason: 'blocked' });
    expect(await posts()).toEqual([]);
    expect(await usedThisHour()).toBe(0);
  });

  it('waits for a block or a deletion of the account that is under way, and is then refused', async () => {
    const leaver = await member();
    const block = (tx: Sql) => tx`update app.account set blocked_at = now(), block_reason = 'e2e block' where account_id = ${me}`;
    expect(await atOneMoment(block, [() => post()], 'saved')).toEqual([{ ok: false, reason: 'blocked' }]);
    expect(await atOneMoment((tx) => tx`delete from app.account where account_id = ${leaver}`, [() => post({ by: leaver })], 'saved')).toEqual([{ ok: false, reason: 'signed_out' }]);
    expect(await posts()).toEqual([]);
  });

  it('holds back a block that comes while it is being saved, so whoever blocks finds it', async () => {
    const block = async () => {
      await db`update app.account set blocked_at = now(), block_reason = 'e2e block' where account_id = ${me}`;
      return posts();
    };
    const [result, found] = await atOneMoment<CreatePost | string[]>((tx) => tally(tx, 'made', at()), [() => post(), block]);
    expect(result).toMatchObject({ ok: true, made: true });
    expect(found).toEqual([(result as { postId: string }).postId]);
  });
});

describe('a second try with the same key', () => {
  it('finds the first post: it is made once and counted once', async () => {
    const key = newIdentityId();
    const first = await made({ key });
    expect(await post({ key, now: at(0, 30) })).toEqual({ ok: true, made: false, postId: first, state: 'public' });
    expect(await posts()).toEqual([first]);
    expect([await usedThisHour(), await countedToday()]).toEqual([1, 1]);
  });

  it('finds it whatever has changed since: the member is at the limit, the page is gone, the post is hidden', async () => {
    const key = newIdentityId();
    const env = { DESHMAP_POSTS_PER_HOUR: '1' };
    const first = await made({ key, env });
    await db`update app.post set state = 'hidden' where post_id = ${first}`;
    expect(await post({ env })).toMatchObject({ ok: false, reason: 'posts_per_hour' });
    expect(await post({ key, env, page: { kind: 'work', id: goneRecordId() }, body: '' })).toEqual({ ok: true, made: false, postId: first, state: 'hidden' });
  });

  it('is another post for another member, and a new one once the first is deleted', async () => {
    const key = newIdentityId();
    const [first, theirs] = [await made({ key }), await made({ key, by: await member() })];
    expect(theirs).not.toBe(first);
    await deletePost({ accountId: me, postId: first }, { db });
    const second = await made({ key });
    expect(await posts()).toEqual([second]);
  });

  it('at the same moment as the first makes one post, also on the last place the limit has left', async () => {
    const key = newIdentityId();
    const env = { DESHMAP_POSTS_PER_HOUR: '1' };
    const answers = await atOneMoment(
      (tx) => rateLimit({ bucket: 'posts:acct', key: me, limit: 1, windowSec: 3600 }, tx, at()),
      [() => post({ key, env }), () => post({ key, env })],
    );
    const [id] = await posts();
    expect(await posts()).toEqual([id]);
    expect(answers.map((a) => a.ok && a.made).sort()).toEqual([false, true]);
    for (const answer of answers) expect(answer).toMatchObject({ ok: true, postId: id, state: 'public' });
    expect([await usedThisHour(), await countedToday()]).toEqual([1, 1]);
  });

  it('at the same moment, but on the other side of midnight, makes one post, counted on the first day', async () => {
    const key = newIdentityId();
    const before = new Date(midnight().getTime() - 1);
    const [first, second] = await atOneMoment((tx) => tally(tx, 'made', before), [() => post({ key, now: before }), () => post({ key, now: midnight() })]);
    const [id] = await posts();
    expect(await posts()).toEqual([id]);
    expect(first).toEqual({ ok: true, made: true, postId: id, state: 'public' });
    expect(second).toEqual({ ok: true, made: false, postId: id, state: 'public' });
    expect(await countedToday()).toBe(1);
    // The second try used up nothing of the new day.
    const env = { DESHMAP_POSTS_PER_DAY: '1' };
    expect(await post({ now: midnight(), env })).toMatchObject({ ok: true, made: true });
  });
});

describe('the limits of one member', () => {
  it('are 6 posts in an hour: the seventh waits for the next one', async () => {
    for (let i = 0; i < 6; i++) await made({ now: at(0, i) });
    expect(await post({ now: at(0, 6) })).toEqual({ ok: false, reason: 'posts_per_hour', retryAfterSec: 3594 });
    expect(await post({ now: at(1, -1) })).toEqual({ ok: false, reason: 'posts_per_hour', retryAfterSec: 1 });
    await made({ now: at(1) });
    expect(await posts()).toHaveLength(7);
    // Somebody else is not held up by it.
    await made({ by: await member(), now: at(0, 7) });
  });

  it('are 20 posts in a day in Dhaka: the next one waits for midnight there', async () => {
    for (let i = 0; i < 20; i++) await made({ now: at(Math.floor(i / 6), i) });
    expect(await post({ now: at(4) })).toEqual({ ok: false, reason: 'posts_per_day', retryAfterSec: 8 * 3600 });
    expect(await post({ now: new Date(midnight().getTime() - 1) })).toEqual({ ok: false, reason: 'posts_per_day', retryAfterSec: 1 });
    await made({ now: midnight() });
    expect(await posts()).toHaveLength(21);
  });

  it('say when the member can really go on, when both are reached', async () => {
    const env = { DESHMAP_POSTS_PER_HOUR: '2', DESHMAP_POSTS_PER_DAY: '2' };
    for (const second of [0, 1]) await made({ env, now: at(0, second) });
    expect(await post({ env, now: at(0, 2) })).toEqual({ ok: false, reason: 'posts_per_day', retryAfterSec: 12 * 3600 - 2 });
  });

  it('come from the owner’s settings', async () => {
    const env = { DESHMAP_POSTS_PER_HOUR: '8', DESHMAP_POSTS_PER_DAY: '9' };
    for (let i = 0; i < 8; i++) await made({ env, now: at(0, i) });
    expect(await post({ env, now: at(0, 8) })).toMatchObject({ ok: false, reason: 'posts_per_hour' });
    await made({ env, now: at(1) });
    expect(await post({ env, now: at(1, 1) })).toMatchObject({ ok: false, reason: 'posts_per_day' });
  });

  it('are not used up by a try that was refused', async () => {
    const env = { DESHMAP_POSTS_PER_HOUR: '1', DESHMAP_POSTS_PER_DAY: '2' };
    await made({ env });
    for (let i = 1; i < 4; i++) expect(await post({ env, now: at(0, i) })).toMatchObject({ reason: 'posts_per_hour' });
    await made({ env, now: at(1) });
  });

  it('are not used up by a post that failed, and it is not counted', async () => {
    // A title longer than the table takes: the insert fails, after the limits were counted.
    const page = (await resolvePage(PLACE))!;
    vi.mocked(resolvePage).mockResolvedValueOnce({ ...page, titleBn: 'ক'.repeat(301) });
    const told = inspect(await post({ body: 'নিজের কথা' }).catch((error: unknown) => error), { depth: 9, showHidden: true });
    expect(told).toContain('post_title_bn_check');
    // What is thrown is logged: it says which rule refused the row, and nothing that was in the row.
    for (const theirs of ['নিজের কথা', me, 'ককক']) expect(told).not.toContain(theirs);
    expect([await usedThisHour(), await countedToday(), (await posts()).length]).toEqual([0, 0, 0]);
  });

  it('hold for posts sent at one moment: the last place is given once', async () => {
    const env = { DESHMAP_POSTS_PER_HOUR: '3' };
    for (const second of [0, 1]) await made({ env, now: at(0, second) });
    const answers = await atOneMoment(
      (tx) => rateLimit({ bucket: 'posts:acct', key: me, limit: 3, windowSec: 3600 }, tx, at()),
      [() => post({ env, now: at(0, 2) }), () => post({ env, now: at(0, 2) })],
    );
    expect(answers.map((a) => a.ok).sort()).toEqual([false, true]);
    expect(await posts()).toHaveLength(3);
  });
});

describe('deleting a post', () => {
  const left = async (postId: string) => {
    const [row] = await db`
      select (select count(*) from app.post where post_id = ${postId})::int as posts, (select count(*) from app.post_comment where post_id = ${postId})::int as comments,
             (select count(*) from app.post_photo where post_id = ${postId})::int as photos, (select count(*) from app.post_like where post_id = ${postId})::int as likes`;
    return { ...row };
  };

  it.each(POST_STATES)('takes it away from everybody at once, with its comments, photos and likes: one that is %s', async (state) => {
    const { postId } = await seedPost({ accountId: me, state, photos: [{}, {}] }, db);
    const reader = await member();
    for (const accountId of [reader, me, null]) await seedComment({ postId, accountId }, db);
    await db`insert into app.post_like (post_id, account_id) values (${postId}, ${reader})`;
    expect(await left(postId)).toEqual({ posts: 1, comments: 3, photos: 2, likes: 1 });
    expect(await deletePost({ accountId: me, postId }, { db })).toBe('deleted');
    expect(await left(postId)).toEqual({ posts: 0, comments: 0, photos: 0, likes: 0 });
    expect(await deletePost({ accountId: me, postId }, { db })).toBe('not_there');
  });

  it('is its author’s alone: of somebody else’s it tells whose it is not, and of one that nobody may see nothing', async () => {
    const other = await member();
    const theirs = (await seedPost({ accountId: other }, db)).postId;
    const unseen = await Promise.all((['waiting', 'hidden', 'removed'] as const).map(async (state) => (await seedPost({ accountId: other, state }, db)).postId));
    const nobodys = (await seedPost({ accountId: null }, db)).postId;
    try {
      for (const postId of [theirs, nobodys]) expect(await deletePost({ accountId: me, postId }, { db })).toBe('not_yours');
      for (const postId of [...unseen, newIdentityId(), '', 'x', `${theirs}\u0000`, `${theirs}' or '1'='1`]) {
        expect(await deletePost({ accountId: me, postId }, { db }), JSON.stringify(postId)).toBe('not_there');
      }
      for (const postId of [theirs, nobodys, ...unseen]) expect(await left(postId)).toMatchObject({ posts: 1 });
    } finally {
      await cleanPosts({ posts: [nobodys] }, db);
    }
  });

  it('gives nothing back to the limits, and the day’s count stays', async () => {
    const env = { DESHMAP_POSTS_PER_HOUR: '2' };
    for (const second of [0, 1]) {
      const postId = await made({ env, now: at(0, second) });
      expect(await deletePost({ accountId: me, postId }, { db })).toBe('deleted');
    }
    expect(await post({ env, now: at(0, 2) })).toMatchObject({ ok: false, reason: 'posts_per_hour' });
    expect(await countedToday()).toBe(2);
  });
});
