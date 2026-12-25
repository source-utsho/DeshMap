// The words of posts that the server, the screens and the tests share (docs/specs/network-3-posts).
// No server import: a screen may read this file.

/** The four kinds of page a post can be for (SPEC C2). A page's id is checked by normaliseFollowId (src/lib/follow/types.ts): the same four kinds. */
export const PAGE_KINDS = ['work', 'place', 'office', 'firm'] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

/** One page: a work by its record id ("T-1048576"), a place ("U-166"), an office or a firm by its number. */
export interface PageRef {
  kind: PageKind;
  id: string;
}

/**
 * The states of a post and of a comment (PLAN §2 a): seen by everybody; waiting under a hold;
 * hidden by two members' reports; removed by a moderator. A deleted one has no state: its row is
 * gone. "Hidden by the clock" is not a state either: visible.ts compares the time.
 */
export const POST_STATES = ['public', 'waiting', 'hidden', 'removed'] as const;
export type PostState = (typeof POST_STATES)[number];
