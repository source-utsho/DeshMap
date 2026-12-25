// Posts ready to draw (docs/specs/network-3-posts/PLAN.md §6 "Card 5"): what ./read.ts finds, with
// the strip of ./strip.ts under each, worded for one reader. The section of a page, "Older" and
// every later screen with posts get them here.

import 'server-only';
import { currentAccount } from '../auth/session';
import type { Lang, Translator } from '../i18n';
import { postsLive } from './live';
import { postsCount, postsOfPage, type PostViewer } from './read';
import { stripsOf } from './strip';
import type { PageRef, PostItem, PostItemList, PostList, PostView } from './types';

interface Reader {
  lang: Lang;
  t: Translator;
  now?: Date;
}

/** These posts, in the order given, each with its strip. */
export async function postItems(views: readonly PostView[], reader: Reader): Promise<PostItem[]> {
  if (views.length === 0) return [];
  const strips = await stripsOf(views, reader);
  return views.map((view, i) => ({ ...view, strip: strips[i] ?? null }));
}

/** One request's part of a list, ready to draw. */
export async function postItemList({ posts, ...rest }: PostList, reader: Reader): Promise<PostItemList> {
  return { posts: await postItems(posts, reader), ...rest };
}

/** What PostsSection draws, and the link to it at the top of the page. */
export interface PagePosts {
  page: PageRef;
  first: PostItemList;
  /** All the posts of the page, those past the end of the list too. */
  count: number;
  viewer: PostViewer;
}

/**
 * The posts of a page: its newest 20, and how many there are. Null while posts are off, and when
 * they cannot be read: the record's own page opens without them.
 */
export async function pagePosts(page: PageRef, reader: Reader): Promise<PagePosts | null> {
  if (!postsLive()) return null;
  try {
    const viewer = await currentAccount();
    const list = await postsOfPage(page, { viewer });
    if (!list) return null;
    // Without older ones this first request holds them all; the count looks at every post there is.
    const [first, count] = await Promise.all([postItemList(list, reader), list.next ? postsCount(page) : list.posts.length]);
    return { page, first, count, viewer };
  } catch (error) {
    console.error(`posts of ${page.kind} ${page.id}`, error);
    return null;
  }
}
