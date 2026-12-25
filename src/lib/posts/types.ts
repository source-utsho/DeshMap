// The words of posts that the server, the screens and the tests share (docs/specs/network-3-posts).
// No server import: a screen may read this file.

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

/**
 * The states of a post and of a comment (PLAN §2 a): seen by everybody; waiting under a hold;
 * hidden by two members' reports; removed by a moderator. A deleted one has no state: its row is
 * gone. "Hidden by the clock" is not a state either: visible.ts compares the time.
 */
export const POST_STATES = ['public', 'waiting', 'hidden', 'removed'] as const;
export type PostState = (typeof POST_STATES)[number];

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
