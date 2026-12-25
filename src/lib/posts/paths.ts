// The addresses of posts (docs/specs/network-3-posts/PLAN.md §4). Pure; safe in the browser.

import type { PostPhotoView } from './types';

/** A post's own address (C23). Its page comes with card 5b. */
export function postPath(postId: string): string {
  return `/p/${postId}`;
}

/** A photo of a post: the small copy for lists, or the full one. `v` changes when the picture does, so a cache never shows the old one. */
export function postPhotoPath({ id, v }: Pick<PostPhotoView, 'id' | 'v'>, size: 'thumb' | 'full'): string {
  return `/api/posts/photo/${id}?v=${v}${size === 'thumb' ? '&size=thumb' : ''}`;
}
