// The daily counts at the foot of the rules page (docs/specs/network-3-posts, C53; PLAN §2 t). Kept
// in a table of their own because a deleted post leaves nothing to count, and the numbers of the
// last 30 days must not fall when a member deletes one. No id is kept.

import 'server-only';
import type { Sql } from '../db';

/** What is counted: posts made, hidden by reports, put back, removed; requests for removal, those answered within a day; blurs asked. */
export const TALLY_WORDS = ['made', 'hidden', 'put_back', 'removed', 'asks', 'asks_in_day', 'blurs'] as const;
export type TallyWord = (typeof TALLY_WORDS)[number];

/**
 * Counts one act, on today in Dhaka, in the act's own transaction: undone with it.
 *
 * Call it LAST in the transaction. The day's row is one row for everybody, and whoever raised it
 * holds it until the commit: anything slow, and every lock on a post, comes before it. An act that
 * counts two things counts them in the order of TALLY_WORDS, so two such acts never wait on each other.
 */
export async function tally(tx: Sql, what: TallyWord, now: Date = new Date()): Promise<void> {
  await tx`
    insert into app.post_tally (day, what, n)
    values ((${now}::timestamptz at time zone 'Asia/Dhaka')::date, ${what}, 1)
    on conflict (day, what) do update set n = app.post_tally.n + 1`;
}
