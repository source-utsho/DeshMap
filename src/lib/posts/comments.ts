// Comments on a post (docs/specs/network-3-posts, C7, C8, C31, C36, C73): writing one, taking one's
// own away, and the list, oldest first. A comment is everybody's at once, under its member's name. It
// is written as a post is (./store.ts): the same key for a second try, the same limits, and the same
// order of locks, with the post's row after the member's limits.
//
// A post that is not shown has no comments to read and takes none, not from its author either. A
// comment that is not shown is left out of the list and of the number, for its writer too.

import 'server-only';
import { sealCursor } from '../data/cursor-seal';
import { sql, type Sql } from '../db';
import { IDENTITY_ID, newIdentityId } from '../identity/token';
import { memberMark } from './mark';
import { continueFrom, keyTime, packKey, type PostKey, type PostViewer } from './read';
import { postSettings } from './settings';
import { countAct, holdMember, NotMade, writeOr, type PostContext } from './store';
import { checkCommentText } from './text';
import type { CommentList, CommentsNow, CommentView, PostState } from './types';
import { commentShownWhere, shownWhere } from './visible';

/** Comments in one request of a list (C31). */
export const COMMENTS_PAGE = 50;

/* ───────────── reading ───────────── */

interface Row {
  comment_id: string;
  account_id: string | null;
  display_name: string | null;
  body: string;
  created_at: Date;
  state: PostState;
  key_at: string;
}

function toView(r: Row, me: string | null): CommentView {
  return {
    id: r.comment_id,
    name: r.display_name,
    mark: r.account_id === null ? null : memberMark(r.account_id),
    mine: me !== null && r.account_id === me,
    at: r.created_at.toISOString(),
    body: r.body,
  };
}

/** Comments with their writers, oldest first: those of a post that everybody may see, after a key; or one member's one comment, in whatever state. */
function readRows(which: { postId: string; after: PostKey | null; take: number } | { commentId: string; of: string }, db: Sql): Promise<Row[]> {
  const own = 'commentId' in which;
  return db<Row[]>`
    select c.comment_id, c.account_id, a.display_name, c.body, c.created_at, c.state, ${keyTime(sql`c.created_at`)} as key_at
      from app.post_comment c left join app.account a on a.account_id = c.account_id
     where ${
       own
         ? sql`c.comment_id = ${which.commentId} and c.account_id = ${which.of}`
         : sql`c.post_id = ${which.postId} and ${commentShownWhere('c')}
               ${which.after ? sql`and (c.created_at, c.comment_id) > (${which.after.at}::timestamptz, ${which.after.id})` : sql``}`
     }
     order by c.created_at, c.comment_id
     limit ${own ? 1 : which.take}`;
}

async function isShown(postId: string, db: Sql): Promise<boolean> {
  return IDENTITY_ID.test(postId) && (await db`select 1 from app.post p where p.post_id = ${postId} and ${shownWhere('p')}`).count === 1;
}

export interface CommentsOptions {
  /** `next` of the request before. */
  cursor?: string | null;
  viewer?: PostViewer;
}

/** The comments of a post, 50 at a time. `not_there`: no post that everybody may see. Null for a cursor that is forged or of another post. */
export async function commentsOf(postId: string, { cursor, viewer = null }: CommentsOptions = {}, db: Sql = sql): Promise<CommentList | 'not_there' | null> {
  if (!IDENTITY_ID.test(postId)) return 'not_there';
  const scope = `post:${postId}:comments`;
  const from = continueFrom(cursor, scope);
  if (!from) return null;
  const found = await readRows({ postId, after: from.after, take: COMMENTS_PAGE + 1 }, db); // one more, to know whether the list goes on
  if (found.length === 0 && !(await isShown(postId, db))) return 'not_there';

  const rows = found.slice(0, COMMENTS_PAGE);
  const last = rows.at(-1);
  const raw = last && found.length > rows.length ? packKey({ at: last.key_at, id: last.comment_id }) : null;
  const next = sealCursor(raw, scope, from.depth + 1);
  const comments = rows.map((r) => toView(r, viewer?.accountId ?? null));
  return raw && !next ? { comments, next, ended: true } : { comments, next };
}

/** How many there are to read now: the number a post carries (./read.ts), by the same condition. */
async function countOf(postId: string, db: Sql): Promise<CommentsNow> {
  const readAt = Date.now();
  const [{ n }] = await db<{ n: number }[]>`select count(*)::int as n from app.post_comment c where c.post_id = ${postId} and ${commentShownWhere('c')}`;
  return { comments: n, readAt };
}

/* ───────────── writing ───────────── */

export interface NewComment {
  accountId: string;
  postId: string;
  /** Made by the box for these words and sent with every try: 22 characters. */
  key: string;
  body: string;
}

type Refusal = { ok: false; reason: 'signed_out' | 'blocked' | 'no_such_post' | 'empty_comment' | 'comment_too_long' } | { ok: false; reason: 'comments_per_day'; retryAfterSec: number };

export type CreateComment = /** `made` is false for a second try: the comment of the first one. */ ({ ok: true; made: boolean; comment: CommentView; state: PostState } & CommentsNow) | Refusal;

/** The comment this member has made with this key, in whatever state it is. */
async function commentOfKey(accountId: string, key: string, db: Sql): Promise<string | null> {
  const [row] = await db<{ comment_id: string }[]>`select comment_id from app.post_comment where account_id = ${accountId} and client_key = ${key}`;
  return row?.comment_id ?? null;
}

/** A member's comment on a post that everybody may see, public at once (C31). The same key again gets the first one, and counts for nothing. */
export async function createComment({ accountId, postId, key, body }: NewComment, ctx: PostContext = {}): Promise<CreateComment> {
  const { db = sql, now = new Date() } = ctx;
  const { commentsPerDay } = postSettings(ctx.env);

  type Written = { ok: true; made: boolean; row: Row & { post_id?: string } } | Refusal;
  const firstOne = async (from: Sql): Promise<Written | null> => {
    const id = await commentOfKey(accountId, key, from);
    const [row] = id ? await readRows({ commentId: id, of: accountId }, from) : [];
    return row ? { ok: true, made: false, row } : null;
  };

  const write = async (): Promise<Written> => {
    const first = await firstOne(db);
    if (first) return first;
    if (!(await isShown(postId, db))) return { ok: false, reason: 'no_such_post' };
    const words = checkCommentText(body);
    if (!words.ok) return { ok: false, reason: words.reason === 'empty' ? 'empty_comment' : 'comment_too_long' };

    return writeOr<Written>(async (tx) => {
      const refused = await holdMember(tx, accountId);
      if (refused) throw new NotMade<Written>({ ok: false, reason: refused });
      const over = await countAct(tx, accountId, [{ name: 'comments_per_day', bucket: 'comments:acct:day', max: commentsPerDay, per: 'day' }], now);
      // As for a post: a first try may have been in the middle of this when it was looked for above.
      if (over) throw new NotMade<Written>((await firstOne(tx)) ?? { ok: false, ...over });
      // Held until the end: a post that is deleted or hidden now is so before this comment, which is then refused, or after it.
      const post = await tx`select 1 from app.post p where p.post_id = ${postId} and ${shownWhere('p')} for share`;
      if (post.count === 0) throw new NotMade<Written>({ ok: false, reason: 'no_such_post' });

      const commentId = newIdentityId();
      const [{ comment_id: id }] = await tx<{ comment_id: string }[]>`
        insert into app.post_comment (comment_id, post_id, account_id, client_key, body, created_at)
        values (${commentId}, ${postId}, ${accountId}, ${key}, ${words.text}, ${now})
        on conflict (account_id, client_key) do update set client_key = excluded.client_key
        returning comment_id`;
      const [row] = await readRows({ commentId: id, of: accountId }, tx);
      if (id !== commentId) throw new NotMade<Written>({ ok: true, made: false, row: row! });
      return { ok: true, made: true, row: row! };
    }, db);
  };

  const written = await write();
  if (!written.ok) return written;
  const { made, row } = written;
  return { ok: true, made, comment: toView(row, accountId), state: row.state, ...(await countOf(postId, db)) };
}

/**
 * Deletes a member's own comment at once, in any state (C7), and says how many the post has left.
 * `not_yours`: somebody else's, which everybody can read; of any other there is nothing to say but
 * that it is not there.
 */
export async function deleteComment({ accountId, commentId }: { accountId: string; commentId: string }, { db = sql }: PostContext = {}): Promise<CommentsNow | 'not_yours' | 'not_there'> {
  if (!IDENTITY_ID.test(commentId)) return 'not_there';
  const [gone] = await db<{ post_id: string }[]>`delete from app.post_comment where comment_id = ${commentId} and account_id = ${accountId} returning post_id`;
  if (gone) return countOf(gone.post_id, db);
  const theirs = await db`select 1 from app.post_comment c where c.comment_id = ${commentId} and ${commentShownWhere('c')}`;
  return theirs.count === 1 ? 'not_yours' : 'not_there';
}
