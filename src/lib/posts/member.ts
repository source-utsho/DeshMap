// Who is asking, for every address where a member writes, and the answer when they are at one of
// their own limits (docs/specs/network-3-posts, C1, C8). Such an address refuses in one order: the
// switch, another site, the network address's limit, the body, the member, what the request names, its
// words, the member's own limits. The model is src/app/api/posts/route.ts.

import 'server-only';
import { currentAccount, type Account } from '../auth/session';
import { refuse } from '../contrib/http';
import { problem } from '../http';
import { currentIdentity } from '../identity';
import { memberTag } from './mark';
import { WRITTEN_BY } from './types';

/** What was sent says that it is a member's (WRITTEN_BY), and that is not who is signed in now. */
export function ofAnother(request: Request, account: Account | null): boolean {
  const by = request.headers.get(WRITTEN_BY);
  return by !== null && (account === null || by !== memberTag(account.accountId));
}

/**
 * The signed-in member, or the refusal to answer with: 401 `signed_out`; 403 `blocked` for their
 * account or for this device. Not for an address that only deletes what is one's own: a blocked
 * member may do that too (C7, "at any time").
 *
 * With the request also 409 `another_member`, when it says that its words or its photo are those of
 * another one: somebody else has signed in on this phone since, and with a photo goes the spot where the
 * one who took it stood.
 */
export async function requireMember(request?: Request): Promise<Account | Response> {
  const [account, device] = await Promise.all([currentAccount(), currentIdentity()]);
  if (!account) return refuse(401, 'signed_out');
  if (account.blocked || device?.blocked) return refuse(403, 'blocked');
  if (request && ofAnother(request, account)) return refuse(409, 'another_member');
  return account;
}

/** 429 with the limit's own name (`posts_per_day`), so that the screen can say which, and when the member can go on. */
export function limitReached(limit: string, retryAfterSec: number): Response {
  return problem(429, limit, limit.replace(/_/g, ' '), undefined, { retryAfter: retryAfterSec }, { 'retry-after': String(retryAfterSec) });
}
