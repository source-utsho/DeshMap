// The rules of the "Now" feed (docs/specs/network-1-pages-feed/SPEC.md A3, A7, A9, A10, A11):
// which events a work gives, the window, folding, and when a reach is too thin. Pure, so they are
// tested without a database; src/lib/data/now.ts carries the same event rules in SQL, and its
// integration test checks the two agree on real works.

import { dhakaParts } from '../format';

/** The three kinds of event, in the order they sort within one day. */
export const NOW_EVENTS = ['tender', 'signed', 'due'] as const;
export type NowEvent = (typeof NOW_EVENTS)[number];

/** How far the feed reaches from the place on the map, nearest first. */
export const REACHES = ['union', 'upazila', 'district', 'country'] as const;
export type Reach = (typeof REACHES)[number];

/** The first view: the last 30 days, today included. */
export const NOW_DAYS = 30;
/** "Older" goes back this far. */
export const NOW_OLDER_DAYS = 180;
/** Items in one answer, at most (A9, A26). */
export const NOW_PAGE = 50;
/** More than this many events of one kind, from one office, on one day, become one item (A10). */
export const FOLD_ABOVE = 3;
/** Fewer events than this in 30 days and the reach is thin (A11). */
export const THIN_BELOW = 5;

export function isNowEvent(value: unknown): value is NowEvent {
  return typeof value === 'string' && (NOW_EVENTS as readonly string[]).includes(value);
}

export function isReach(value: unknown): value is Reach {
  return typeof value === 'string' && (REACHES as readonly string[]).includes(value);
}

/** A calendar date "YYYY-MM-DD" moved by `days`. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

/**
 * The days a page of the feed covers, both ends included. "Older" is the 150 days before the first
 * view, so scrolling on from the first view never repeats an item.
 */
export function nowWindow(today: string, older: boolean): { from: string; to: string } {
  return older
    ? { from: addDays(today, -(NOW_OLDER_DAYS - 1)), to: addDays(today, -NOW_DAYS) }
    : { from: addDays(today, -(NOW_DAYS - 1)), to: today };
}

/** What a work's events are read from (columns of pub.work). */
export interface WorkDates {
  stage: string | null;
  /** When the tender was published: a time with its zone. */
  publishedAt: string | null;
  signedAt: string | null;
  plannedCompletion: string | null;
  statusEnd: string | null;
  /** DeshMap's overdue rule (the Overdue list, the overdue indicator). */
  overdue: boolean | null;
}

/** The end date the overdue rule uses: the later of the planned completion and the status's end. */
export function dueDate(work: Pick<WorkDates, 'plannedCompletion' | 'statusEnd'>): string | null {
  const dates = [work.plannedCompletion, work.statusEnd].filter((d): d is string => !!d).map((d) => d.slice(0, 10));
  return dates.length ? dates.sort().at(-1)! : null;
}

function dhakaDay(at: string | null): string | null {
  const p = dhakaParts(at);
  return p ? `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}` : null;
}

/**
 * The events a work gives, each written from the record (A3, A7): a new tender on the Dhaka day it
 * was published (never for a cancelled work), a contract on the day it was signed, and "end date
 * passed" on the due date, only when DeshMap counts the work as overdue — a work whose completion
 * the source never publishes is not announced. Nothing dated after today; a due date of today has
 * not passed yet.
 */
export function eventsOf(work: WorkDates, today: string): { event: NowEvent; date: string }[] {
  const out: { event: NowEvent; date: string }[] = [];
  const published = work.stage === 'cancelled' ? null : dhakaDay(work.publishedAt);
  if (published && published <= today) out.push({ event: 'tender', date: published });
  const signed = work.signedAt?.slice(0, 10);
  if (signed && signed <= today) out.push({ event: 'signed', date: signed });
  const due = work.overdue === true ? dueDate(work) : null;
  if (due && due < today) out.push({ event: 'due', date: due });
  return out;
}

/** Events of one kind from one office on one day. A group with no office is one work's own event. */
export interface EventGroup {
  date: string;
  event: NowEvent;
  officeId: string | null;
  /** How many events the group holds. */
  n: number;
  /** Its works, newest id first: all of them up to FOLD_ABOVE (the rest are behind the fold). */
  workIds: string[];
}

export type Folded = { kind: 'event'; group: EventGroup; workId: string } | { kind: 'fold'; group: EventGroup };

/** What a group shows: one fold item above FOLD_ABOVE events of an office, else an item for each event. */
function itemsOf(group: EventGroup): Folded[] {
  const fold = group.officeId !== null && group.n > FOLD_ABOVE;
  return fold ? [{ kind: 'fold', group }] : group.workIds.slice(0, Math.max(group.n, 1)).map((workId) => ({ kind: 'event', group, workId }));
}

/**
 * Groups, in feed order, as items (A10): more than FOLD_ABOVE events from one office become one
 * fold item, the rest one item each. Stops before the group that would take the page past `max`,
 * so a group is never split between pages; `used` is how many groups made it in.
 */
export function foldGroups(groups: EventGroup[], max = NOW_PAGE): { items: Folded[]; used: number } {
  const items: Folded[] = [];
  let used = 0;
  for (const group of groups) {
    const add = itemsOf(group);
    if (items.length + add.length > max) break;
    items.push(...add);
    used += 1;
  }
  return { items, used };
}

/** One item of a page that holds people's posts too (step 3, C24). */
export type Merged<Post> = { kind: 'post'; post: Post } | Folded;

/**
 * A page of the record's events and people's posts (step 3, C24): the newest day first and, in one
 * day, its posts and then its events, because the record gives a day and no hour. Both come in their
 * own order, and as many of each as a page can use. A group that does not fit ends the page: nothing
 * below it goes first. `used` is how many of each made it in.
 */
export function mergeDays<Post extends { date: string }>(groups: readonly EventGroup[], posts: readonly Post[], max = NOW_PAGE): { items: Merged<Post>[]; used: { groups: number; posts: number } } {
  const items: Merged<Post>[] = [];
  const used = { groups: 0, posts: 0 };
  while (items.length < max) {
    const group = groups[used.groups];
    const post = posts[used.posts];
    if (post && (!group || post.date >= group.date)) {
      items.push({ kind: 'post', post });
      used.posts += 1;
      continue;
    }
    const add = group ? itemsOf(group) : [];
    if (!group || items.length + add.length > max) break;
    items.push(...add);
    used.groups += 1;
  }
  return { items, used };
}

/** The events behind the items: a fold counts as its n. */
export function eventCount(items: Folded[]): number {
  return items.reduce((n, item) => n + (item.kind === 'fold' ? item.group.n : 1), 0);
}

/** A reach with fewer than 5 events in 30 days says so and offers the next wider one (A11). */
export function isThin(n30: number): boolean {
  return n30 < THIN_BELOW;
}

export function widerReach(reach: Reach): Reach | null {
  const i = REACHES.indexOf(reach);
  return REACHES[i + 1] ?? null;
}
