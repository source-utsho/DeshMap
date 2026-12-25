// How many people follow a page (docs/specs/network-1-pages-feed/SPEC.md A18). Only signed-in
// accounts count: a device's follows live on the device, and a device with alerts on is not a
// person who chose to be counted. Never says who follows. Takes the database as an argument, like
// store.ts, so the tests run it on deshmap_test.

import type { Sql } from 'postgres';
import type { FollowKind } from './types';

/** Below this a count would point at a few people, and "0 followers" reads as a verdict. */
export const FOLLOWER_COUNT_FROM = 5;

/** The count to show, or null: nothing at all is shown below FOLLOWER_COUNT_FROM. */
export function followerCountShown(n: number): number | null {
  return Number.isSafeInteger(n) && n >= FOLLOWER_COUNT_FROM ? n : null;
}

/**
 * Accounts that follow this page; read per page view (index follow_target). A follow "Keep my area
 * where I am" made (`auto`) is not counted: it moves with the member, and a number that moves with
 * a member shows where they are (network step 2, C16 A2).
 */
export async function followerCount(db: Sql, kind: FollowKind, targetId: string): Promise<number> {
  const [row] = await db<{ n: number }[]>`
    select count(distinct account_id)::int as n
    from app.follow
    where kind = ${kind} and target_id = ${targetId} and account_id is not null and not auto`;
  return row?.n ?? 0;
}
