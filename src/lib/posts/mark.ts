// The colour beside a member's name (docs/specs/network-3-posts, C21; PLAN §2 s): one of eight, the
// same for one member wherever their name stands. Worked out here from the account id, which never
// leaves the server, and stored nowhere. Two members of one name share a colour one time in eight:
// it helps a reader tell them apart, it proves nothing.

import 'server-only';
import { createHash } from 'node:crypto';

export const MEMBER_MARKS = 8;

/** 0 to 7. A post or a comment without a member ("A citizen") has no mark. */
export function memberMark(accountId: string): number {
  return createHash('sha256').update(accountId).digest()[0]! % MEMBER_MARKS;
}
