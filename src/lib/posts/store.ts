// Making and deleting a post (docs/specs/network-3-posts, C3, C7, C8; PLAN §2 o, t). The model for
// whatever else a member writes. The page is read from `pub` with the app's own client; the post is
// written to `db`, so the integration tests write to the test database.
//
// A post is made in one transaction, which takes its locks in one order: the member's account, their
// limits, the post, the day's count last. When it is refused or fails, all of it is undone: it uses up
// nothing of a limit, and two posts at one moment cannot both have the last place.

import 'server-only';
import { sql as defaultSql, type Sql } from '../db';
import { quietly } from '../db/quietly';
import { rateLimit } from '../http/rate-limit';
import { IDENTITY_ID, newIdentityId } from '../identity/token';
import { resolvePage } from './page';
import { postSettings } from './settings';
import { tally } from './tally';
import { checkPostText } from './text';
import type { PageRef, PostState } from './types';

/** Where and when it is written, and by which settings: the app's own unless a test gives them. */
export interface PostContext {
  db?: Sql;
  now?: Date;
  env?: Record<string, string | undefined>;
}

/* ───────────── the limits of one member ───────────── */

/** One limit: the name the answer gives it, its bucket in app.rate_limit, and how many in an hour or in a day in Dhaka. */
export interface MemberLimit<Name extends string> {
  name: Name;
  bucket: string;
  max: number;
  per: 'hour' | 'day';
}

/** rateLimit's days start at midnight UTC. Six hours on, they are the days of Dhaka (UTC+6 the whole year). */
const DHAKA_AHEAD_MS = 6 * 3600_000;

/**
 * Counts one act of a member against these limits, in the act's own transaction. Null: it is within
 * all of them. Else the limit that holds the member longest, and for how many seconds: the caller
 * undoes the transaction, and the count with it. An act names its limits in the same order every
 * time, or two acts of one member could wait for each other.
 */
export async function countAct<Name extends string>(
  tx: Sql,
  accountId: string,
  limits: readonly MemberLimit<Name>[],
  now: Date,
): Promise<{ reason: Name; retryAfterSec: number } | null> {
  let over: { reason: Name; retryAfterSec: number } | null = null;
  for (const { name, bucket, max, per } of limits) {
    const day = per === 'day';
    const rule = { bucket, key: accountId, limit: max, windowSec: day ? 86_400 : 3_600 };
    const { allowed, retryAfterSec } = await rateLimit(rule, tx, day ? new Date(now.getTime() + DHAKA_AHEAD_MS) : now);
    if (!allowed && retryAfterSec > (over?.retryAfterSec ?? 0)) over = { reason: name, retryAfterSec };
  }
  return over;
}

/* ───────────── making one ───────────── */

export interface NewPost {
  accountId: string;
  /** Made by the sheet for these words and sent with every try (C6): 22 characters. */
  key: string;
  page: PageRef;
  body: string;
}

export type CreatePost =
  /** `made` is false for a second try: the post of the first one. */
  | { ok: true; made: boolean; postId: string; state: PostState }
  | { ok: false; reason: 'no_such_page' | 'empty_post' | 'post_too_long' | 'signed_out' | 'blocked' }
  | { ok: false; reason: 'posts_per_hour' | 'posts_per_day'; retryAfterSec: number };

/** Undoes the transaction and is the answer all the same. */
class NotMade extends Error {
  constructor(readonly answer: CreatePost) {
    super('no new post');
  }
}

/** The post this member has made with this key, in whatever state it is. */
async function postOfKey(accountId: string, key: string, db: Sql): Promise<CreatePost | null> {
  const [row] = await db<{ post_id: string; state: PostState }[]>`
    select post_id, state from app.post where account_id = ${accountId} and client_key = ${key}`;
  return row ? { ok: true, made: false, postId: row.post_id, state: row.state } : null;
}

/**
 * A member's post on one page, public at once (C5). The same key again is a second try after an
 * answer that was lost: it gets the first post, whatever has changed since, and counts for nothing.
 */
export async function createPost({ accountId, key, page: ref, body }: NewPost, ctx: PostContext = {}): Promise<CreatePost> {
  const { db = defaultSql, now = new Date() } = ctx;
  const settings = postSettings(ctx.env);
  const first = await postOfKey(accountId, key, db);
  if (first) return first;
  const page = await resolvePage(ref, now);
  if (!page) return { ok: false, reason: 'no_such_page' };
  const words = checkPostText(body);
  if (!words.ok) return { ok: false, reason: words.reason === 'empty' ? 'empty_post' : 'post_too_long' };

  try {
    return await quietly(async (tx): Promise<CreatePost> => {
      // Held until the end: an account that is deleted or blocked now is so before this post or after
      // it, and whoever then takes away its posts finds this one.
      const [account] = await tx<{ blocked: boolean }[]>`select blocked_at is not null as blocked from app.account where account_id = ${accountId} for share`;
      if (!account) throw new NotMade({ ok: false, reason: 'signed_out' });
      if (account.blocked) throw new NotMade({ ok: false, reason: 'blocked' });

      const over = await countAct(
        tx,
        accountId,
        [
          { name: 'posts_per_hour', bucket: 'posts:acct', max: settings.postsPerHour, per: 'hour' },
          { name: 'posts_per_day', bucket: 'posts:acct:day', max: settings.postsPerDay, per: 'day' },
        ],
        now,
      );
      // A first try may have been in the middle of this when the second looked for it above. The count
      // is one row for both, so by now it is through, and it may have taken the last place.
      if (over) throw new NotMade((await postOfKey(accountId, key, tx)) ?? { ok: false, ...over });

      const postId = newIdentityId();
      const [row] = await tx<{ post_id: string; state: PostState }[]>`
        insert into app.post (post_id, account_id, client_key, page_kind, page_id, title_bn, title_en, stage_then, plan_stale_then, body, created_at)
        values (${postId}, ${accountId}, ${key}, ${page.kind}, ${page.id}, ${page.titleBn}, ${page.titleEn}, ${page.stage}, ${page.planStale}, ${words.text}, ${now})
        on conflict (account_id, client_key) do update set client_key = excluded.client_key
        returning post_id, state`;
      if (row.post_id !== postId) throw new NotMade({ ok: true, made: false, postId: row.post_id, state: row.state });

      await tally(tx, 'made', now);
      return { ok: true, made: true, postId, state: row.state };
    }, db);
  } catch (error) {
    if (error instanceof NotMade) return error.answer;
    throw error;
  }
}

/* ───────────── deleting one ───────────── */

/**
 * Deletes a member's own post at once, in any state (C7): its comments, photos and likes go with it by
 * the table's own rules, and the photo files into the trash. False when there is no such post of
 * theirs. Nothing is given back to the limits, and the day's count stays (C53).
 */
export async function deletePost({ accountId, postId }: { accountId: string; postId: string }, ctx: PostContext = {}): Promise<boolean> {
  if (!IDENTITY_ID.test(postId)) return false;
  const { db = defaultSql } = ctx;
  const gone = await db`delete from app.post where post_id = ${postId} and account_id = ${accountId}`;
  return gone.count === 1;
}
