// The plain half of PostList and PostMenu: what a list of posts does when the page is drawn again,
// what this tab remembers of the lists and the posts it has shown, and what the answer to "Delete" is in words.

import { useEffect, useSyncExternalStore } from 'react';
import { roundedWait } from '@/components/join/join-client';
import type { Translator } from '@/lib/i18n';
import type { Lang } from '@/lib/i18n/lang';
import { forgetSavedWith } from '@/lib/offline/saved';
import { onForgetReader } from '@/lib/posts/forget-reader';
import type { CommentsNow, LikesNow, OwnItem, OwnList, PageRef, PostItem, PostItemList } from '@/lib/posts/types';

/** A list on screen and where the older ones start: of posts, or on "My page" of one's own posts and comments. */
export interface Listed<T extends { id: string }> {
  posts: T[];
  next: string | null;
  ended?: true;
}
export type Shown = PostItemList;

/**
 * The list after its page was drawn again (a new post, a deleted one): the newest as the server has
 * them now and, under the last of them, the older ones that were loaded before, so that a reader
 * far down stays where they were. Where the two do not meet, or the server says that there is
 * nothing older, the list starts again.
 */
export function goOn<T extends { id: string }>(shown: Listed<T>, first: Listed<T>): Listed<T> {
  const last = first.next ? shown.posts.findIndex((p) => p.id === first.posts.at(-1)?.id) : -1;
  const older = last < 0 ? [] : shown.posts.slice(last + 1);
  return older.length > 0 ? { ...shown, posts: [...first.posts, ...older] } : first;
}

/** Where a part was asked for: the cursor, and the post that stood last then. */
export interface End {
  cursor: string;
  last: string | null;
}

/** Where the older posts start; null when there are none. */
export function endOf(shown: Listed<{ id: string }>): End | null {
  return shown.next ? { cursor: shown.next, last: shown.posts.at(-1)?.id ?? null } : null;
}

/**
 * The list with its next part under it, each post once. Null where the two do not meet: the page was
 * drawn again while the part was on its way, with a new post on top, and the post it goes on from is no
 * longer among the first. Put together, a post would be missing between them, and nobody would see it.
 */
export function withOlder<T extends { id: string }>(shown: Listed<T>, part: Listed<T>, from: End): Listed<T> | null {
  const seen = new Set(shown.posts.map((p) => p.id));
  const meet = shown.next === from.cursor || (from.last !== null && seen.has(from.last)) || part.posts.some((p) => seen.has(p.id));
  return meet ? { ...part, posts: [...shown.posts, ...part.posts.filter((p) => !seen.has(p.id))] } : null;
}

/** The next part of a page's posts. Rejects with a TypeError when no answer came. */
export async function askPart(page: PageRef, cursor: string, signal: AbortSignal): Promise<PostItemList> {
  const response = await fetch(`/api/posts/page?${new URLSearchParams({ kind: page.kind, id: page.id, cursor })}`, { signal, credentials: 'same-origin' });
  if (!response.ok) throw new Error(`posts ${response.status}`);
  return (await response.json()) as PostItemList;
}

/** The next part of what the signed-in member has posted and commented. */
export async function askOwnPart(cursor: string, signal: AbortSignal): Promise<OwnList> {
  const response = await fetch(`/api/posts/mine?${new URLSearchParams({ cursor })}`, { signal, credentials: 'same-origin' });
  if (!response.ok) throw new Error(`own posts ${response.status}`);
  return (await response.json()) as OwnList;
}

/** More parts than a list has (C73: 200 posts, 20 at a time). */
const MAX_PARTS = 10;

/**
 * A page's first part, as it was drawn just now, and the older posts under it read again (`ask`), until there
 * are `many`. What was loaded before is older than the page: a moderator may have taken a post away since, or
 * another member may be signed in, who can delete other posts.
 */
export async function readAgain<T extends { id: string }>(ask: (cursor: string, signal: AbortSignal) => Promise<Listed<T>>, first: Listed<T>, many: number, signal: AbortSignal): Promise<Listed<T>> {
  let list = first;
  for (let parts = 1; parts < MAX_PARTS && list.posts.length < many; parts++) {
    const end = endOf(list);
    if (!end) break;
    list = withOlder(list, await ask(end.cursor, signal), end) ?? list;
  }
  return list;
}

/** The posts on both sides of one: `before` is null for the first, `after` for the last. The feed asks it of all its items. */
export function beside(posts: readonly { id: string }[], id: string): { before: string | null; after: string | null } {
  const at = posts.findIndex((p) => p.id === id);
  return { before: posts[at - 1]?.id ?? null, after: at < 0 ? null : (posts[at + 1]?.id ?? null) };
}

/* ───────────── what this tab remembers ───────────── */

// In memory alone: gone when the page is loaded anew. A phone is often shared, so nothing of it is written down.

const lists = new Map<string, Shown>();
/** On "My page": the member's own. */
let own: Listed<OwnItem> | null = null;
const deleted = new Set<string>();
/** Posts made in this tab, each with its page, until a drawing of that page has brought them. */
const made = new Map<string, string>();
const pageName = ({ kind, id }: PageRef) => `${kind} ${id}`;
const lookers = new Set<() => void>();
const look = (tell: () => void) => {
  lookers.add(tell);
  return () => void lookers.delete(tell);
};
const tellAll = () => lookers.forEach((tell) => tell());

/** Whose list it is: the same posts are another list to somebody who has signed out since. */
const nameOf = (page: PageRef, member: boolean) => `${pageName(page)} ${member}`;

/** For Back to this page: the posts that were loaded, so that the reader finds the one they left from. */
export function keepList(page: PageRef, member: boolean, shown: Shown): void {
  lists.set(nameOf(page, member), shown);
}

export function keptList(page: PageRef, member: boolean): Shown | null {
  return lists.get(nameOf(page, member)) ?? null;
}

export function keepOwn(shown: Listed<OwnItem>): void {
  own = shown;
}

export function keptOwn(): Listed<OwnItem> | null {
  return own;
}

/** A post, or on "My page" a comment, its author has deleted in this tab. The copy of a page that Back shows was drawn before that. */
export function keepDeleted(id: string): void {
  deleted.add(id);
}

export function deletedHere(): readonly string[] {
  return [...deleted];
}

/** A post that everybody can see, made in this tab. What it holds of the post's page was drawn before it. */
export function keepMade(id: string, page: PageRef): void {
  made.set(id, pageName(page));
  tellAll();
}

/** Whether no drawing of its page has brought this post yet. */
export function madeHere(id: string): boolean {
  return made.has(id);
}

/** Whether a post is missing on this page, which was made here since. */
export function useMade(page: PageRef): boolean {
  const name = pageName(page);
  return useSyncExternalStore(
    look,
    () => [...made.values()].includes(name),
    () => false,
  );
}

/** A page was drawn, with these posts on it. */
export function drawnWith(posts: readonly { id: string }[]): void {
  if (posts.filter(({ id }) => made.delete(id)).length > 0) tellAll();
}

/** The hearts and comments of a post, and when the server counted them. */
export type Counts = LikesNow & CommentsNow;
type Counted = Counts & Pick<PostItem, 'id'>;

/** Of each post the newest counts this tab has heard of. A page that Back brings again, a list that was kept, an answer that was on its way: each holds a copy of its own time. */
const counts = new Map<string, Counts>();

/** What the server has just said of a post's counts: with the post, or as its answer to a like or a comment. The newer stays. */
export function keepCounts(id: string, { liked, likes, comments, readAt }: Counts): void {
  if (readAt <= (counts.get(id)?.readAt ?? -1)) return;
  counts.set(id, { liked, likes, comments, readAt });
  tellAll();
}

/** The counts of a post as they are to be shown: those of this copy, or newer ones. */
export function countsOf(post: Counted): Counts {
  const kept = counts.get(post.id);
  return kept && kept.readAt > post.readAt ? kept : post;
}

/** countsOf for a post on screen, and for every other copy of it on every screen of the visit. */
export function useCounts(post: Counted): Counts {
  useSyncExternalStore(
    look,
    () => counts.get(post.id),
    () => undefined,
  );
  useEffect(() => keepCounts(post.id, post), [post]);
  return countsOf(post);
}

// At "Sign out": which posts were the member's own, and which they liked, is nobody else's to see.
onForgetReader(() => {
  lists.clear();
  own = null;
  counts.clear();
});

/** The focus is still in this part of the page, or nowhere. Else the reader has gone on, and an answer that comes late leaves it where it is. */
export function stillIn(box: HTMLElement | null): boolean {
  const at = document.activeElement;
  return at === document.body || !!box?.contains(at);
}

/* ───────────── "Delete" ───────────── */

/** Why "Delete" did not go through: a key of the `posts` words, and what goes into it. */
export type DeleteProblem = { key: 'signedOut' | 'notYours' | 'offline' | 'network' | 'failed' } | { key: 'limit'; time: string };

/**
 * Deletes a post of one's own. `deleted`; `gone`: it was not there any more; or the line to show.
 * No line says that nothing was deleted: an answer that never came does not tell. `notYours`: another
 * member has signed in here since the page was drawn, in another tab.
 */
export async function deletePost(id: string, lang: Lang): Promise<'deleted' | 'gone' | DeleteProblem> {
  if (navigator.onLine === false) return { key: 'offline' };
  let response: Response;
  try {
    response = await fetch(`/api/posts/${id}`, { method: 'DELETE', credentials: 'same-origin', cache: 'no-store' });
  } catch {
    return { key: 'network' };
  }
  if (response.ok || response.status === 404) {
    made.delete(id);
    void forgetSavedWith(id); // nor does it stay on the phone, for reading offline
  }
  if (response.ok) {
    keepDeleted(id);
    return 'deleted';
  }
  switch (response.status) {
    case 404:
      return 'gone';
    case 401:
      return { key: 'signedOut' };
    case 403:
      return { key: await whyRefused(response) };
    case 429:
      return { key: 'limit', time: roundedWait(Number(response.headers.get('retry-after')) || 60, lang) };
    default:
      return { key: 'failed' };
  }
}

/** The line that says so. */
export function deleteLine(problem: DeleteProblem, t: Translator): string {
  return problem.key === 'limit' ? t('posts.delete.limit', { time: problem.time }) : t(`posts.delete.${problem.key}`);
}

async function whyRefused(response: Response): Promise<'notYours' | 'failed'> {
  const said = (await response.json().catch(() => null)) as { type?: unknown } | null;
  return said?.type === 'not_yours' ? 'notYours' : 'failed';
}
