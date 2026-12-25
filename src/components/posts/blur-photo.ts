'use client';

// A member's own blur of a photo that is in a post already (docs/specs/network-3-posts, C17): the request,
// and what this tab remembers of it. A photo's address changes with its picture (`v`), while the post on
// screen, the lists kept for Back (./list.ts) and the pages Next has drawn before still name the old one,
// and the browser would go on showing the clear picture it has for that. So every post that is drawn
// looks here for the picture there is now.

import { useSyncExternalStore } from 'react';
import { roundedWait } from '@/components/join/join-client';
import type { Lang } from '@/lib/i18n/lang';
import type { BlurRect } from '@/lib/posts/blur-cells';
import { WRITTEN_BY, type PostItem } from '@/lib/posts/types';

/** Why a blur did not go through: a key of the words `compose.blur`, and what goes into it. No line says that nothing was blurred: an answer that never came does not tell. `another`: of a photo in the post sheet, whose member is not the one signed in now. */
export type BlurProblem = { key: 'signedOut' | 'another' | 'blocked' | 'gone' | 'offline' | 'network' | 'failed' } | { key: 'limit'; time: string };

// In memory alone, as the kept lists are: by the `v` of the picture that is no more, the `v` of the one in its place.
const replaced = new Map<string, string>();
const watching = new Set<() => void>();

function replace(before: string, now: string): void {
  if (now === before) return;
  replaced.set(before, now);
  for (const tell of watching) tell();
}

/** The post with the pictures its photos have now; the same object when none was blurred here. */
export function picturesNow(post: PostItem): PostItem {
  if (!post.photos.some((photo) => replaced.has(photo.v))) return post;
  const now = (v: string): string => (replaced.has(v) ? now(replaced.get(v)!) : v);
  return { ...post, photos: post.photos.map((photo) => ({ ...photo, v: now(photo.v) })) };
}

const watch = (tell: () => void) => {
  watching.add(tell);
  return () => void watching.delete(tell);
};

/** `picturesNow`, drawn again when a photo is blurred in this tab, wherever that is done. */
export function usePictures(post: PostItem): PostItem {
  useSyncExternalStore(watch, () => replaced.size, () => 0);
  return picturesNow(post);
}

/** Blurs parts of a photo of one's own for good. Null: done, and the clear picture is destroyed. In the post sheet its `v` is not known, and `by` says whose it is (WRITTEN_BY). */
export async function blurPhoto({ id, v, by }: { id: string; v?: string; by?: string }, spots: readonly BlurRect[], lang: Lang): Promise<BlurProblem | null> {
  if (navigator.onLine === false) return { key: 'offline' };
  try {
    const response = await fetch(`/api/posts/photo/${id}/blur`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(by && { [WRITTEN_BY]: by }) },
      body: JSON.stringify({ spots }),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (response.ok) {
      const now = ((await response.json()) as { v: string }).v;
      if (v) replace(v, now);
      return null;
    }
    switch (response.status) {
      case 401:
        return { key: 'signedOut' };
      case 403:
        return { key: ((await response.json().catch(() => null)) as { type?: unknown } | null)?.type === 'blocked' ? 'blocked' : 'failed' };
      case 404:
        return { key: 'gone' };
      case 409:
        return { key: 'another' };
      case 429:
        return { key: 'limit', time: roundedWait(Number(response.headers.get('retry-after')) || 60, lang) };
      default:
        return { key: 'failed' };
    }
  } catch {
    return { key: 'network' };
  }
}
