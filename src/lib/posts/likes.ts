// The heart (docs/specs/network-3-posts, C32): one for each member on a post, given and taken back.
// Who liked is told to nobody: no function here or elsewhere gives an account back, and nothing lists
// app.post_like. A post carries its own reader's heart and the number (./read.ts).

import 'server-only';
import { LIMITS } from '../contrib/limits';
import { sql, type Sql } from '../db';
import { IDENTITY_ID } from '../identity/token';
import { countAct, holdMember, NotMade, writeOr, type PostContext } from './store';
import type { LikesNow } from './types';
import { shownWhere } from './visible';

export type SetLike = ({ ok: true } & LikesNow) | { ok: false; reason: 'signed_out' | 'blocked' | 'no_such_post' } | { ok: false; reason: 'likes_per_hour'; retryAfterSec: number };

/**
 * Gives a member's like, or takes it back. The post's number goes up or down by what changed, under
 * the lock of the post's row: the same like twice is one, and one that is not there takes nothing.
 */
export async function setLike({ accountId, postId, on }: { accountId: string; postId: string; on: boolean }, { db = sql, now = new Date() }: PostContext = {}): Promise<SetLike> {
  if (!IDENTITY_ID.test(postId)) return { ok: false, reason: 'no_such_post' };
  const { bucket, limit: max } = LIMITS.likesAccount;
  const answer = await writeOr<SetLike>(async (tx: Sql) => {
    const refused = await holdMember(tx, accountId);
    if (refused) throw new NotMade<SetLike>({ ok: false, reason: refused });
    const over = await countAct(tx, accountId, [{ name: 'likes_per_hour', bucket, max, per: 'hour' }], now);
    if (over) throw new NotMade<SetLike>({ ok: false, ...over });
    const [post] = await tx<{ likes: number }[]>`select p.like_count as likes from app.post p where p.post_id = ${postId} and ${shownWhere('p')} for no key update`;
    if (!post) throw new NotMade<SetLike>({ ok: false, reason: 'no_such_post' });

    const changed = on
      ? await tx`insert into app.post_like (post_id, account_id, created_at) values (${postId}, ${accountId}, ${now}) on conflict (post_id, account_id) do nothing`
      : await tx`delete from app.post_like where post_id = ${postId} and account_id = ${accountId}`;
    const likes = post.likes + (on ? changed.count : -changed.count);
    if (changed.count > 0) await tx`update app.post set like_count = ${likes} where post_id = ${postId}`;
    return { ok: true, liked: on, likes, readAt: 0 };
  }, db);
  // After the end of it: a copy of the post that was read before this like is older than this answer.
  return answer.ok ? { ...answer, readAt: Date.now() } : answer;
}
