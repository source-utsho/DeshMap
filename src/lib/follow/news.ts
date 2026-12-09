// "What is new since the last visit" (docs/SPEC.md §9), as pure rules: which open tenders of a
// place or contracts of a firm are news, whether a work changed stage, and what the device keeps
// for next time. Shared by /api/follow/updates (server) and the /following page (browser).

import { toInstant } from '../format';
import type { Seen } from './state';

/** An item that can be news: a tender or contract record id, and the date it carries. */
export interface Tracked {
  id: string;
  /** Publication (tenders) or signing (contracts): ISO date or timestamp. */
  at: string | null;
}

/**
 * The ids in `current` that are news. Someone who looked before has `seen` (the ids they were
 * shown): everything else is new, however old its date, because DeshMap may learn of a tender days
 * after it was published. Someone who never looked since following has no `seen`: then only what is
 * dated after they followed counts, so following a place does not flood them with its old tenders.
 */
export function newIds(current: readonly Tracked[], seen: readonly string[] | null | undefined, followedAt: string): string[] {
  if (seen) {
    const known = new Set(seen);
    return current.filter((c) => !known.has(c.id)).map((c) => c.id);
  }
  const since = toInstant(followedAt);
  if (since === null) return [];
  return current.filter((c) => {
    const at = toInstant(c.at);
    return at !== null && at > since;
  }).map((c) => c.id);
}

export interface StageNews {
  /** null when the stage before is not known (followed, then never looked until it changed). */
  from: string | null;
  to: string;
}

/**
 * Whether a followed work changed stage since it was last looked at. Never looked at: a change is
 * reported only when the work reached its stage after it was followed (from unknown).
 */
export function stageNews(seenStage: string | null | undefined, stage: string, stageAt: string | null, followedAt: string): StageNews | null {
  if (seenStage) return seenStage === stage ? null : { from: seenStage, to: stage };
  const at = toInstant(stageAt);
  const since = toInstant(followedAt);
  // stage_at is a date: the day it happened counts from midnight in Dhaka, so the day of following itself never does.
  return at !== null && since !== null && at > since ? { from: null, to: stage } : null;
}

/** How long something found new stays marked new, so a reload or a quick look elsewhere does not lose it. */
export const FRESH_MS = 60 * 60 * 1000;

/**
 * What to send as `seen` for an item: what was seen at the last visit, minus what was new then and
 * is still marked new (so the server sends those cards again).
 */
export function seenForRequest(seen: Seen | undefined, now: Date): string[] | null {
  if (!seen?.ids) return null;
  const fresh = stillFresh(seen, now) ? new Set(seen.fresh ?? []) : new Set<string>();
  return fresh.size ? seen.ids.filter((id) => !fresh.has(id)) : seen.ids;
}

function stillFresh(seen: Seen, now: Date): boolean {
  return !!seen.freshUntil && Date.parse(seen.freshUntil) > now.getTime();
}

/**
 * What the device keeps after a visit: everything now shown counts as seen; what was new keeps its
 * mark for FRESH_MS from when it was first found.
 */
export function afterVisit(
  previous: Seen | undefined,
  now: Date,
  current: { ids?: string[]; newIds?: string[]; stage?: string; stageNews?: StageNews | null },
): Seen {
  const at = now.toISOString();
  const keepOld = previous && stillFresh(previous, now);
  const fresh = current.newIds ?? [];
  const freshStage = current.stageNews
    ? { from: current.stageNews.from ?? '', to: current.stageNews.to }
    : keepOld && previous?.freshStage && previous.freshStage.to === current.stage
      ? previous.freshStage
      : undefined;
  const anyNew = fresh.length > 0 || !!freshStage;
  // Found new on an earlier visit and still marked: the mark keeps its first deadline.
  const freshUntil = anyNew ? (keepOld && previous?.freshUntil ? previous.freshUntil : new Date(now.getTime() + FRESH_MS).toISOString()) : undefined;
  return {
    at,
    ...(current.stage ? { stage: current.stage } : {}),
    ...(current.ids ? { ids: current.ids } : {}),
    ...(fresh.length ? { fresh } : {}),
    ...(freshStage ? { freshStage } : {}),
    ...(freshUntil ? { freshUntil } : {}),
  };
}

/**
 * A work's stage news to show now: found on this visit, or found on an earlier one and still marked.
 * (The device saves the stage it showed, so on a reload `stageNews` finds nothing new.)
 */
export function shownStageNews(previous: Seen | undefined, found: StageNews | null, now: Date): StageNews | null {
  if (found) return found;
  if (previous?.freshStage && stillFresh(previous, now)) return { from: previous.freshStage.from || null, to: previous.freshStage.to };
  return null;
}
