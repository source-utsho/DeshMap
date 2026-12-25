// What is worked out from the account id of a member, which itself never leaves the server. Stored nowhere.
//
// The colour beside their name (docs/specs/network-3-posts, C21; PLAN §2 s): one of eight, the same
// wherever the name stands. Two members of one name share a colour one time in eight: it helps a reader
// tell them apart, it proves nothing. And the tag by which their own screens tell them from another member.

import 'server-only';
import { createHash } from 'node:crypto';

export const MEMBER_MARKS = 8;

/** 0 to 7. A post or a comment without a member ("A citizen") has no mark. */
export function memberMark(accountId: string): number {
  return createHash('sha256').update(accountId).digest()[0]! % MEMBER_MARKS;
}

/** For the member alone: names are not unique, and can be changed. It says nothing else, and opens nothing. */
export function memberTag(accountId: string): string {
  return createHash('sha256').update(`tag:${accountId}`).digest('base64url').slice(0, 22);
}

/**
 * Whom a page with "Post" or a camera in it is drawn for: a member, by that tag, or nobody (`null`). So it is
 * known at once, also without a connection, whose a photo is. The name is in no page, for the phone keeps
 * the pages it has seen: a sheet asks for it.
 */
export const drawnFor = (account: { accountId: string } | null): string | null => account && memberTag(account.accountId);
