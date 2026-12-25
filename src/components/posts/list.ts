// The plain half of PostList and PostMenu: what a list of posts does when the page is drawn again,
// and what the answer to "Delete" is in words. Pure but for one fetch; tested beside it.

import { roundedWait } from '@/components/join/join-client';
import type { Lang } from '@/lib/i18n/lang';
import type { PostItem, PostItemList } from '@/lib/posts/types';

/** The posts on screen and where the older ones start. */
export type Shown = PostItemList;

/**
 * The list after its page was drawn again (a new post, a deleted one): the newest as the server has
 * them now and, under the last of them, the older ones that were loaded before, so that a reader
 * far down stays where they were. Where the two do not meet, or the server says that there is
 * nothing older, the list starts again.
 */
export function goOn(shown: Shown, first: Shown): Shown {
  const last = first.next ? shown.posts.findIndex((p) => p.id === first.posts.at(-1)?.id) : -1;
  const older = last < 0 ? [] : shown.posts.slice(last + 1);
  return older.length > 0 ? { ...shown, posts: [...first.posts, ...older] } : first;
}

/** The list with its next part under it. A post that is there already is not added again. */
export function withOlder(shown: Shown, part: PostItemList): Shown {
  const seen = new Set(shown.posts.map((p) => p.id));
  return { ...part, posts: [...shown.posts, ...part.posts.filter((p) => !seen.has(p.id))] };
}

/** The list without a post, the one before it (null: it was the first) and the one after it (null: the last). */
export function without(shown: Shown, id: string): { shown: Shown; before: PostItem | null; after: PostItem | null } {
  const at = shown.posts.findIndex((p) => p.id === id);
  return {
    shown: { ...shown, posts: shown.posts.filter((p) => p.id !== id) },
    before: shown.posts[at - 1] ?? null,
    after: at < 0 ? null : (shown.posts[at + 1] ?? null),
  };
}

/** Why "Delete" did not go through: a key of the `posts` words, and what goes into it. */
export type DeleteProblem = { key: 'signedOut' | 'offline' | 'network' | 'failed' } | { key: 'limit'; time: string };

/**
 * Deletes a post of one's own. `deleted`; `gone`: it was not there any more; or the line to show.
 * No line says that nothing was deleted: an answer that never came does not tell.
 */
export async function deletePost(id: string, lang: Lang): Promise<'deleted' | 'gone' | DeleteProblem> {
  if (navigator.onLine === false) return { key: 'offline' };
  let response: Response;
  try {
    response = await fetch(`/api/posts/${id}`, { method: 'DELETE', credentials: 'same-origin', cache: 'no-store' });
  } catch {
    return { key: 'network' };
  }
  if (response.ok) return 'deleted';
  switch (response.status) {
    case 404:
      return 'gone';
    case 401:
      return { key: 'signedOut' };
    case 429:
      return { key: 'limit', time: roundedWait(Number(response.headers.get('retry-after')) || 60, lang) };
    default:
      return { key: 'failed' };
  }
}
