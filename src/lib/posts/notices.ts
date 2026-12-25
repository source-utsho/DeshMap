// What a member is told of their posts and comments (docs/specs/network-3-posts, C27, C36, C42, C62):
// it was hidden, somebody asked for its removal, a moderator decided. "My page" is the one place
// where they are told, and the link to it carries a mark while there is something they have not seen.
//
// Whoever acts on a post tells its author with addNotice(), in the transaction of that act. A notice
// never says who asked or who reported. It has no foreign key to its post: it outlives it.

import 'server-only';
import { currentAccount } from '../auth/session';
import { sql, type Sql } from '../db';
import { postsLive } from './live';
import type { NoticeKind, NoticeView } from './types';

/** The most that is looked for at once: far more than anybody is told between two visits. */
export const MAX_NOTICES = 100;

export interface NewNotice {
  /** Null: its author has left, and nobody is told. */
  accountId: string | null;
  kind: NoticeKind;
  postId: string;
  /** It is about this comment, which stands under that post. */
  commentId?: string | null;
  /** The rule named: a key of ./rule-keys.ts. */
  rule?: string | null;
  /** The moderator's words, 500 letters at most. */
  note?: string | null;
}

/** Tells a member something, in the transaction of the act it tells of: undone with it. That act runs in `quietly` (../db/quietly.ts), or a refused row tells the account and the note in the log. */
export async function addNotice(tx: Sql, { accountId, kind, postId, commentId = null, rule = null, note = null }: NewNotice): Promise<void> {
  if (accountId === null) return;
  await tx`insert into app.member_notice (account_id, kind, post_id, comment_id, rule, note) values (${accountId}, ${kind}, ${postId}, ${commentId}, ${rule}, ${note})`;
}

export async function unseenCount(accountId: string, db: Sql = sql): Promise<number> {
  const [{ n }] = await db<{ n: number }[]>`select count(*)::int as n from app.member_notice where account_id = ${accountId} and seen_at is null`;
  return n;
}

/** These have been seen. By their ids, so that one which came while the page was open stays new. */
export async function markSeen(accountId: string, ids: readonly string[], db: Sql = sql): Promise<void> {
  await db`update app.member_notice set seen_at = now() where account_id = ${accountId} and seen_at is null and notice_id = any(${ids}::bigint[])`;
}

/** A notice and what it is about: a post, or a comment. */
export interface Told extends NoticeView {
  aboutId: string;
}

interface Row {
  notice_id: string;
  kind: NoticeKind;
  about: 'post' | 'comment';
  about_id: string;
  rule: string | null;
  note: string | null;
  created_at: Date;
  fresh: boolean;
}

async function read(accountId: string, about: readonly string[] | null, db: Sql): Promise<Told[]> {
  const rows = await db<Row[]>`
    select n.notice_id::text, n.kind, case when n.comment_id is null then 'post' else 'comment' end as about, coalesce(n.comment_id, n.post_id) as about_id,
           n.rule, n.note, n.created_at, n.seen_at is null as fresh
      from app.member_notice n
     where n.account_id = ${accountId} ${about ? sql`and coalesce(n.comment_id, n.post_id) = any(${about as string[]})` : sql``}
     order by ${about ? sql`` : sql`n.seen_at is null desc,`} n.created_at desc, n.notice_id desc
     ${about ? sql`` : sql`limit ${MAX_NOTICES}`}`;
  return rows.map((r) => ({ id: r.notice_id, kind: r.kind, about: r.about, aboutId: r.about_id, at: r.created_at.toISOString(), rule: r.rule, note: r.note, fresh: r.fresh }));
}

/** What a member was told, newest first; what they have not seen before all else. */
export async function latestNotices(accountId: string, db: Sql = sql): Promise<Told[]> {
  return read(accountId, null, db);
}

/** All that a member was told of these posts and comments, newest first. What was told of a comment is not told of its post. */
export async function noticesAbout(accountId: string, ids: readonly string[], db: Sql = sql): Promise<Told[]> {
  return ids.length === 0 ? [] : read(accountId, ids, db);
}

/**
 * The link to "My page" for whoever reads: whether there is something they have not seen. Null for a visitor,
 * who gets no link and costs no query, and while posts are off. A page opens without it when it cannot be read.
 */
export async function myPage(): Promise<{ news: boolean } | null> {
  if (!postsLive()) return null;
  try {
    const account = await currentAccount();
    return account && { news: (await unseenCount(account.accountId)) > 0 };
  } catch (error) {
    console.error('the link to My page', error);
    return null;
  }
}
