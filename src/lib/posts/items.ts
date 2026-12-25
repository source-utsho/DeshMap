// Posts ready to draw (docs/specs/network-3-posts/PLAN.md §6 "Card 5"): what ./read.ts finds, with
// the strip of ./strip.ts under each, worded for one reader. The section of a page, "Older" and
// every later screen with posts get them here.

import 'server-only';
import { currentAccount } from '../auth/session';
import type { Lang, Translator } from '../i18n';
import { IDENTITY_ID } from '../identity/token';
import { postsLive } from './live';
import { drawnFor } from './mark';
import { latestNotices, noticesAbout, type Told } from './notices';
import { getPost, ownPosts, postsCount, postsOfPage } from './read';
import { stripsOf } from './strip';
import type { MyPosts, NoticeView, OwnItem, OwnList, OwnView, PageRef, PostItem, PostItemList, PostList, PostView } from './types';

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

/**
 * The post at an address, for whoever reads: what getPost answers, with its strip. There is none while
 * posts are off, nor where the address holds no id; then the database is not asked, the session neither.
 */
export async function postAt(id: string, reader: Reader): Promise<PostItem | 'hidden' | 'removed' | null> {
  if (!postsLive() || !IDENTITY_ID.test(id)) return null;
  const post = await getPost(id, await currentAccount());
  if (post === null || typeof post === 'string') return post;
  const [item] = await postItems([post], reader);
  return item!;
}

/** What PostsSection draws, and the link to it at the top of the page. */
export interface PagePosts {
  page: PageRef;
  first: PostItemList;
  /** All the posts of the page, those past the end of the list too. */
  count: number;
  /** The member it is drawn for, by their tag, or null (drawnFor). Their name is not said: what a page is given can end up in its HTML. */
  member: string | null;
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
    return { page, first, count, member: drawnFor(viewer) };
  } catch (error) {
    console.error(`posts of ${page.kind} ${page.id}`, error);
    return null;
  }
}

/* ───────────── "My page" ───────────── */

const noticeView = ({ id, kind, about, at, rule, note, fresh }: Told): NoticeView => ({ id, kind, about, at, rule, note, fresh });

/** Each with its strip and with what the member was told of it. */
async function ownItems(accountId: string, own: readonly OwnView[], reader: Reader): Promise<OwnItem[]> {
  const [items, told] = await Promise.all([postItems(own.flatMap((o) => (o.kind === 'post' ? [o.post] : [])), reader), noticesAbout(accountId, own.map((o) => o.id))]);
  const posts = new Map(items.map((item) => [item.id, item]));
  return own.map((o) => {
    const notices = told.filter((n) => n.aboutId === o.id).map(noticeView);
    return o.kind === 'post' ? { ...o, post: posts.get(o.id)!, notices } : { ...o, notices };
  });
}

/** One request's part of what a member has posted and commented; null for a cursor that is forged or another member's. */
export async function ownItemList(accountId: string, cursor: string | null, reader: Reader): Promise<OwnList | null> {
  const list = await ownPosts(accountId, { cursor });
  return list && { posts: await ownItems(accountId, list.posts, reader), next: list.next };
}

/** Told of what is no longer there and seen before: so many of them stand under the list. */
const MAX_TOLD = 20;

/** What "My page" shows its member of posts (C27). Null while posts are off, and when they cannot be read: the account's own page opens without them. */
export async function myPosts(accountId: string, reader: Reader): Promise<MyPosts | null> {
  if (!postsLive()) return null;
  try {
    const [list, told] = await Promise.all([ownPosts(accountId), latestNotices(accountId)]);
    const { posts: newest, next } = list!; // null only for a cursor
    // What they were told of may be older than the first 20, no longer there, or somebody else's.
    const listed = new Set(newest.map((o) => o.id));
    const { posts: rest } = (await ownPosts(accountId, { only: [...new Set(told.map((n) => n.aboutId).filter((id) => !listed.has(id)))] }))!;
    const theirs = new Set([...listed, ...rest.map((o) => o.id)]);
    const fresh = [...new Set(told.filter((n) => n.fresh && theirs.has(n.aboutId)).map((n) => n.aboutId))];
    const items = await ownItems(accountId, [...newest, ...rest.filter((o) => fresh.includes(o.id))], reader);
    const alone = told.filter((n) => !theirs.has(n.aboutId)).map(noticeView);
    return {
      first: { posts: items.filter((o) => listed.has(o.id)), next },
      news: { posts: fresh.map((id) => items.find((o) => o.id === id)!), alone: alone.filter((n) => n.fresh) },
      told: alone.filter((n) => !n.fresh).slice(0, MAX_TOLD),
    };
  } catch (error) {
    console.error('the posts of My page', error);
    return null;
  }
}
