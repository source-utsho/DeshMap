// What everybody may see of posts, comments and photos (docs/specs/network-3-posts/PLAN.md §2 a).
// One rule, in one file, compared when a row is read: a post is gone from every page, feed and photo
// address at the next request after it is hidden, with no job in between (C36, C74).
//
// Under src and worker, every read of app.post and of app.post_comment has its own call of one of these
// two in the same query, and app.post_photo is read with its post. So a list of posts with the number of
// their comments takes both, and the two halves of a union take one each (./visible.test.ts reads the
// code and says where one is missing):
//
//   sql`select … from app.post p where p.page_id = ${id} and ${shownWhere('p')}`
//   sql`select … from app.post_photo f join app.post p using (post_id) where ${shownWhere('p')}`
//   sql`select count(*) from app.post_comment c where c.post_id = ${id} and ${commentShownWhere('c')}`
//
// Each is a condition in brackets, true or false and never null, so it can stand beside `or` (the
// author's own, too) and be read as a column (`${shownWhere('p')} as shown`).

import 'server-only';
import type { Fragment } from 'postgres';
import { sql } from '../db';

/** The name a query gives the table: written in code, never taken from input. */
export type PostAlias = 'p' | 'post';
export type CommentAlias = 'c' | 'comment';

/** Public, and no request for removal has waited its 24 hours: the same for a post and a comment. */
function openToAll(alias: PostAlias | CommentAlias | 'post_of_comment'): Fragment {
  const row = sql(alias);
  return sql`${row}.state = 'public' and (${row}.clock_due_at is null or ${row}.clock_due_at > now())`;
}

/** True for a post everybody may see. `alias` is app.post in the query. */
export function shownWhere(alias: PostAlias): Fragment {
  return sql`(${openToAll(alias)})`;
}

/** True for a comment everybody may see: its own state and clock, and its post shown. `alias` is app.post_comment. */
export function commentShownWhere(alias: CommentAlias): Fragment {
  return sql`(${openToAll(alias)} and exists (
    select 1 from app.post post_of_comment where post_of_comment.post_id = ${sql(alias)}.post_id and ${openToAll('post_of_comment')}))`;
}
