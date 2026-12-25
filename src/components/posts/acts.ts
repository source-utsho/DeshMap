// What a reader does under a post (docs/specs/network-3-posts, C7, C31, C32): the requests for a like,
// a comment, its deletion and the next comments, and what stands in the way in words.

import { roundedWait } from '@/components/join/join-client';
import type { Lang, Translator } from '@/lib/i18n';
import { WRITTEN_BY, type CommentList, type CommentsNow, type CommentView, type LikesNow, type PostState } from '@/lib/posts/types';

/** Why it did not go through; at a limit, for how long. `another`: a comment, and somebody else is signed in now than when it was written. */
export type ActProblem = { key: 'signedOut' | 'another' | 'blocked' | 'notYours' | 'gone' | 'offline' | 'network' | 'failed' } | { key: 'limit' | 'day'; time: string };

export type SentComment = { comment: CommentView; state: PostState } & CommentsNow;

/** After this long without an answer the reader can try again. */
const PATIENCE_MS = 30_000;

/** `is`: a field of every good answer. Only an answer of our own server is one: a hotel's sign-in page can come in its place. */
async function ask<Answer extends object>(path: string, is: keyof Answer & string, lang: Lang, method = 'GET', body?: object, by?: string): Promise<Answer | ActProblem> {
  if (navigator.onLine === false) return { key: 'offline' };
  let response: Response;
  let said: Record<string, unknown> | null;
  try {
    response = await fetch(path, {
      method,
      ...(body && { headers: { 'content-type': 'application/json', ...(by && { [WRITTEN_BY]: by }) }, body: JSON.stringify(body) }),
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout?.(PATIENCE_MS),
    });
    said = (await response.json().catch(() => null)) as typeof said;
  } catch {
    return { key: 'network' };
  }
  if (response.ok) return said && is in said ? (said as Answer) : { key: 'network' };
  switch (response.status) {
    case 401:
      return { key: 'signedOut' };
    case 403:
      return { key: said?.type === 'blocked' ? 'blocked' : said?.type === 'not_yours' ? 'notYours' : 'failed' };
    case 404:
      return { key: 'gone' };
    case 409:
      return { key: said?.type === 'another_member' ? 'another' : 'failed' };
    case 429:
      return { key: said?.type === 'comments_per_day' ? 'day' : 'limit', time: roundedWait(Number(response.headers.get('retry-after')) || 60, lang) };
    default:
      return { key: 'failed' };
  }
}

export const sendLike = (postId: string, on: boolean, lang: Lang) => ask<LikesNow>(`/api/posts/${postId}/like`, 'liked', lang, 'POST', { on });

/** `key`: the same for every try with the same words, so that a second one after a lost answer makes no second comment. `by`: who has written it (WRITTEN_BY). */
export const sendComment = (postId: string, comment: { key: string; body: string }, by: string, lang: Lang) => ask<SentComment>(`/api/posts/${postId}/comments`, 'comment', lang, 'POST', comment, by);

export const dropComment = (commentId: string, lang: Lang) => ask<CommentsNow>(`/api/comments/${commentId}`, 'comments', lang, 'DELETE');

export const askComments = (postId: string, cursor: string, lang: Lang) => ask<CommentList>(`/api/posts/${postId}/comments?${new URLSearchParams({ cursor })}`, 'comments', lang);

/** The line for it. That of a reader who is signed out is the heart's: elsewhere there is a button to sign in. */
export function actLine(problem: ActProblem, t: Translator): string {
  switch (problem.key) {
    case 'limit':
      return t('posts.delete.limit', { time: problem.time });
    case 'day':
      return t('posts.act.day', { time: problem.time });
    case 'offline':
    case 'network':
    case 'failed':
      return t(`posts.delete.${problem.key}`);
    case 'notYours':
      return t('posts.comment.delete.notYours');
    case 'another':
      return t('compose.comment.another'); // The box of a comment has these words, and nothing else gets this answer.
    default:
      return t(`posts.act.${problem.key}`);
  }
}

/** 128 random bits as the addresses take them (src/lib/identity/token.ts). */
export function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** The comments after their page was drawn again: the first part as the server has it now and, after its last, those that were loaded before. */
export function goOnReading(shown: CommentList, first: CommentList): CommentList {
  const last = first.next ? shown.comments.findIndex((c) => c.id === first.comments.at(-1)?.id) : -1;
  const later = last < 0 ? [] : shown.comments.slice(last + 1);
  return later.length > 0 ? { ...shown, comments: [...first.comments, ...later] } : first;
}
