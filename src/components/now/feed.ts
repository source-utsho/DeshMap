// The plain half of NowView: a list of the feed with the pages added under it, what becomes of it when it
// is asked for again behind the reader, and what this tab remembers of the feed, so that Back from a
// post's own address finds it as it was left.

import type { NowItem, NowList, NowPage } from '@/lib/data/now';
import type { Reach } from '@/lib/now/rules';
import { onForgetReader } from '@/lib/posts/forget-reader';
import type { PostPage } from '@/lib/posts/types';

/** One answer and the pages added under it ("Show more", "Older"). */
export interface Feed {
  /** The first answer: a place's page (thin, wider, fallback) or null for the followed list. */
  head: NowPage | null;
  items: NowItem[];
  /** Where the older items start, once "Older" has been asked. */
  olderFrom: number | null;
  cursor: string | null;
  older: boolean;
  ended: boolean;
  busy: boolean;
  failed: boolean;
}

/** A post that the reader has made from this feed, and the page it is on. */
export interface Posted {
  id: string;
  page: PostPage;
}

/** Whether the list that is drawn from this answer holds the post: the answer's own items, or those of the wider area that stands in for a quiet one. */
export const holds = (feed: Feed, id: string): boolean => (feed.items.length > 0 ? feed.items : (feed.head?.fallback?.items ?? [])).some((item) => item.key === `post:${id}`);

export const fromList = (head: NowPage | null, list: NowList): Feed => ({
  head,
  items: list.items,
  olderFrom: null,
  cursor: list.nextCursor,
  older: false,
  ended: !!list.ended,
  busy: false,
  failed: false,
});

/** The list with its next page under it; `older`: a page of the days before the first 30. */
export const withPage = (feed: Feed, list: NowList, older: boolean): Feed => ({
  ...feed,
  items: [...feed.items, ...list.items],
  olderFrom: feed.olderFrom ?? (older ? feed.items.length : null),
  cursor: list.nextCursor,
  older,
  ended: !!list.ended,
  busy: false,
  failed: false,
});

/**
 * The page that was asked for from this end of the list, under it. Asked for again meanwhile, the list may
 * have started anew: then this page does not go on from there, and it is left out.
 */
export const underIt = (feed: Feed, from: Pick<Feed, 'cursor' | 'older'>, list: NowList, older: boolean): Feed =>
  feed.cursor === from.cursor && feed.older === from.older ? withPage(feed, list, older) : feed;

/**
 * The list after it was asked for again: the newest as the server has them now and, under the last of
 * them, what was loaded below it before and did not come again, so that a reader far down stays where they
 * are. Where the two do not meet the list starts again: put together, items would be missing between
 * them, and nobody would see it.
 */
export function goOn(shown: Feed, fresh: Feed): Feed {
  let from: number;
  if (fresh.cursor === null) {
    // Read to its very end, or the older days were not open: this is all there is.
    if (fresh.older || shown.olderFrom === null) return fresh;
    from = shown.olderFrom;
  } else {
    const last = fresh.items.at(-1)?.key;
    from = shown.items.findIndex((i) => i.key === last) + 1;
    if (from === 0 || from === shown.items.length) return fresh;
  }
  return {
    ...shown,
    head: fresh.head,
    items: [...fresh.items, ...shown.items.slice(from)],
    olderFrom: fresh.olderFrom ?? (shown.olderFrom === null ? null : shown.olderFrom - from + fresh.items.length),
  };
}

/** More pages than a list has (ten). */
const MAX_PAGES = 10;

/**
 * The pages that were loaded under the first, read again after it. What stands on screen is older than its
 * page: a post may have been hidden since (C36), and somebody else may be reading now, whose posts
 * are others. The older days are read only if they were open. A page that does not come ends it there.
 */
export async function readAgain(first: Feed, shown: Feed, ask: (page: { older: boolean; cursor: string | null }) => Promise<NowList>): Promise<Feed> {
  let feed = first;
  for (let pages = 1; pages < MAX_PAGES && feed.items.length < shown.items.length; pages++) {
    const older = feed.cursor ? feed.older : true;
    if (!feed.cursor && (feed.older || !shown.older)) break;
    try {
      feed = withPage(feed, await ask({ older, cursor: feed.cursor }), older);
    } catch {
      break;
    }
  }
  return feed;
}

/** What is drawn: the last 30 days, and what "Older" brought. A post deleted in this tab is in neither. */
export function shownParts({ items, olderFrom }: Pick<Feed, 'items' | 'olderFrom'>, deleted: readonly string[]): { recent: NowItem[]; earlier: NowItem[] } {
  const there = (part: NowItem[]) => part.filter((i) => i.type !== 'post' || !deleted.includes(i.post.id));
  const at = olderFrom ?? items.length;
  return { recent: there(items.slice(0, at)), earlier: there(items.slice(at)) };
}

/* ───────────── what this tab remembers ───────────── */

/** How a list was left: how far it was scrolled and, once its start had gone by, the first item in view and how far below the top edge that was. */
export interface Spot {
  top: number;
  item: { key: string; below: number } | null;
}

/** A list the reader left: behind a chip, or for another page of the site. */
export interface LeftList {
  feed: Feed;
  spot: Spot;
}

export interface KeptFeed {
  /** The place on the map. */
  place: string;
  /** The same posts are another list to somebody who has signed in or out since. */
  member: boolean;
  chips: { reach: Reach; following: boolean; posts: boolean; fromEmpty: boolean };
  /** By what was asked for: the list on screen and those behind the chips. */
  lists: ReadonlyMap<string, LeftList>;
}

// In memory alone, and one feed: gone when the page is loaded anew. A phone is often shared, so nothing of it is written down.
let kept: KeptFeed | null = null;
// Whoever signs in next is a member too: which of these posts were the last one's, and which they liked, is not for them.
onForgetReader(() => {
  kept = null;
});

export function keepFeed(feed: KeptFeed): void {
  kept = feed;
}

/** The feed of this place as this reader left it, if it was the last one. */
export function keptFeed(place: string, member: boolean): KeptFeed | null {
  return kept?.place === place && kept.member === member ? kept : null;
}
