// The words of posts that the server, the screens and the tests share (docs/specs/network-3-posts).
// No server import: a screen may read this file.

import type { PhotoTag } from '../contrib/rules';
import type { PlanStale } from '../data/types';
import type { StageKey, WorkType } from '../i18n/glossary';

/** The four kinds of page a post can be for (SPEC C2). A page's id is checked by normaliseFollowId (src/lib/follow/types.ts): the same four kinds. */
export const PAGE_KINDS = ['work', 'place', 'office', 'firm'] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

/** One page: a work by its record id ("T-1048576"), a place ("U-166"), an office or a firm by its number. */
export interface PageRef {
  kind: PageKind;
  id: string;
}

/** A page a post is for, with its name as its own header gives it to this reader. */
export interface PostPage extends PageRef {
  name: string;
}

/** Where the post of a photo of no work goes (C15): the page of the union, else the upazila, its first photo was taken in. Only the server knows which that is; the phone has these words for it. */
export interface HerePage {
  kind: 'here';
  id: '';
  name: string;
}
/** What a post sheet can be for. */
export type SheetPage = PostPage | HerePage;

/**
 * The states of a post and of a comment (PLAN §2 a): seen by everybody; waiting under a hold;
 * hidden by two members' reports; removed by a moderator. A deleted one has no state: its row is
 * gone. "Hidden by the clock" is not a state either: visible.ts compares the time.
 */
export const POST_STATES = ['public', 'waiting', 'hidden', 'removed'] as const;
export type PostState = (typeof POST_STATES)[number];

/**
 * The header under which a screen says whose the words or the photo are that it sends: the tag of the
 * member it has shown (memberTag, from GET /api/auth/account). Another tab may have signed somebody else
 * in since, and then nothing is taken (requireMember).
 */
export const WRITTEN_BY = 'x-deshmap-member';

/** The most notices that are looked for, or said to be seen, at once. */
export const MAX_NOTICES = 100;

/** What a photo's position must keep to: the owner's settings, handed to the phone by the page (photoLimits in settings.ts). */
export interface PhotoLimits {
  /** Metres: the roughest one. */
  maxAccuracyM: number;
  /** How far its time may lie from the photo's. */
  maxAgeSec: number;
}

/* ───────────── card 3: the strip ───────────── */

/**
 * The strip under a post, "In the record: …" (SPEC C22): the facts of the post's page as that
 * page's header gives them today, worded for one reader. src/lib/posts/strip.ts makes it on the
 * server; RecordStrip lays it out, there or on the phone. `href` is the page's own address.
 */
export type Strip =
  /** Its words are in the glossary, which the phone has. `thatDay`: its stage on the day of the post, when it is another now. */
  | { kind: 'work'; href: string; stage: StageKey; planStale?: PlanStale; workType: WorkType; thatDay?: { stage: StageKey; planStale?: PlanStale } }
  | { kind: 'place'; href: string; where: string; population: string | null }
  | { kind: 'office'; href: string; organization: string | null; district: string | null }
  /** `label` says what the address is, for a screen reader. */
  | { kind: 'firm'; href: string; label: string; address: string }
  /** An office or a firm whose header has no fact: its name, so that the line does not end at its colon. */
  | { kind: 'name'; href: string; name: string };

/* ───────────── card 4: a post as a reader gets it ───────────── */

/** The page a post is for, as it is now. */
export interface PostPageView extends PageRef {
  /** The page's own heading today. */
  titleBn: string;
  titleEn: string;
  /** The page is no longer in the data: `id` and the titles are those of the day of the post (C30). */
  gone: boolean;
}

/** A photo of a post. Where it was taken is said in words only; the exact spot is for the moderator (C12, C14). */
export interface PostPhotoView {
  /** In its address: /api/posts/photo/<id>. */
  id: string;
  /** Goes into the address too (`?v=`): it changes when the picture does, so a blurred photo is never the old one from a cache. */
  v: string;
  width: number;
  height: number;
  thumbWidth: number;
  thumbHeight: number;
  tag: PhotoTag | null;
  /** "Shimultoli Union, Alopara Upazila", or the upazila alone when `rough`; null when that place is no longer in the data. */
  placeBn: string | null;
  placeEn: string | null;
  rough: boolean;
  /** Taken at the work's drawn site (C13). */
  atSite: boolean;
}

/**
 * A post as every screen gets it (./read.ts makes it). It goes to the browser, so it holds what a
 * reader may know and no more: no account id, no coordinate, nothing of who reported it.
 */
export interface PostView {
  id: string;
  /** `public` in every list. At its own address its author also reads it `waiting` or `hidden`; one that the clock has hidden is `hidden`. */
  state: PostState;
  /** The name its member has now; null for a post left up by a member who has gone: "A citizen". */
  name: string | null;
  /** The member's colour, 0 to 7 (./mark.ts); null without a member. */
  mark: number | null;
  /** This reader wrote it. */
  mine: boolean;
  /** When it was posted (ISO). */
  at: string;
  page: PostPageView;
  /** A work's stage on the day of the post (C22); null for the other pages. With `planStaleThen` a view is a StripPost: stripsOf() of ./strip.ts takes it as it is. */
  stageThen: StageKey | null;
  /** The work's plan was old by that day, in which words: "no tender seen" (true) or "no later news" ('council'). */
  planStaleThen: PlanStale | false;
  /** As typed: plain text. */
  body: string;
  photos: PostPhotoView[];
  likes: number;
  /** This reader likes it. */
  liked: boolean;
  /** The comments everybody can see. */
  comments: number;
  /** When the server looked, in milliseconds. A tab can hold several copies of one post (Back shows an old page): the counts of the newest are the ones to show. */
  readAt: number;
}

/** One request's part of a list of posts, newest first. */
export interface PostList {
  posts: PostView[];
  /** The cursor of the older ones; null: there are none, or `ended`. */
  next: string | null;
  /** There are older ones, but no list goes deeper (C73): they are read at their own addresses. */
  ended?: true;
}

/* ───────────── card 5: a post as a card draws it ───────────── */

/** A post with the strip of its page (./items.ts makes it); null: that page is no longer in the data (C30). */
export interface PostItem extends PostView {
  strip: Strip | null;
}

/** One request's part of a list, ready to draw. */
export interface PostItemList extends Omit<PostList, 'posts'> {
  posts: PostItem[];
}

/* ───────────── comments ───────────── */

/** A comment as its readers get it: never whose account it is. */
export interface CommentView {
  id: string;
  /** The name the member has now; null for somebody who has left. */
  name: string | null;
  /** Their colour, as on a post. */
  mark: number | null;
  /** It is the reader's own: they can delete it. */
  mine: boolean;
  at: string;
  body: string;
}

/** One request's part of the comments of a post, oldest first. */
export interface CommentList {
  comments: CommentView[];
  /** For the next request; null: there are no more, or the list ends here (`ended`). */
  next: string | null;
  ended?: true;
}

/** What one's own act has made of a post's counts, and when the server counted. */
export interface LikesNow {
  liked: boolean;
  likes: number;
  readAt: number;
}
export interface CommentsNow {
  comments: number;
  readAt: number;
}

/* ───────────── card 15: "My page" ───────────── */

/** What a member can be told of a post or a comment (app.member_notice.kind). `report_decided` is about somebody else's, which this member reported: with a rule it was removed by it, without one it stays up. */
export const NOTICE_KINDS = ['hidden', 'removed', 'blurred', 'removal_asked', 'put_back', 'report_decided', 'let_through', 'refused'] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

/** Something a member was told, as they read it: never who asked or who reported. */
export interface NoticeView {
  id: string;
  kind: NoticeKind;
  about: 'post' | 'comment';
  at: string;
  /** The rule named: a key of ./rule-keys.ts. */
  rule: string | null;
  /** The moderator's own words. */
  note: string | null;
  /** Not seen before this. */
  fresh: boolean;
}

/** A comment of the reader's own. */
export interface OwnComment {
  /** The post it stands under. */
  postId: string;
  /** That post's page; null while the post is not open to everybody, and then nobody sees the comment. */
  page: PostPageView | null;
  body: string;
}

/** What a member has posted or commented, for that member alone (C27). Once it is removed its words and photos are the moderator's to see (C63): `body` is empty then, and `photos`. */
interface Own {
  id: string;
  at: string;
  state: PostState;
  /** Removed: by which rule (./rule-keys.ts). */
  rule: string | null;
}
export type OwnView = Own & ({ kind: 'post'; post: PostView } | { kind: 'comment'; comment: OwnComment });
/** The same ready to draw, with what they were told of it, the newest first. */
export type OwnItem = Own & { notices: NoticeView[] } & ({ kind: 'post'; post: PostItem } | { kind: 'comment'; comment: OwnComment });

/** One request's part of them, newest first: the shape of every list of posts. */
export interface OwnList {
  posts: OwnItem[];
  next: string | null;
}

/** What "My page" shows of posts. */
export interface MyPosts {
  first: OwnList;
  /** Not seen before this, whenever it was posted: the posts and comments something new was told of, and what was told of one that is no longer there or is somebody else's. */
  news: { posts: OwnItem[]; alone: NoticeView[] };
  /** Seen before, of what is no longer there. */
  told: NoticeView[];
}
