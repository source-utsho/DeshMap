// Who owns the server-side follows of a request: the device identity (src/lib/identity) and the
// account it is signed in to (src/lib/auth, the contributions feature).

import 'server-only';
import { currentAccount } from '../auth/session';
import type { Identity } from '../identity';
import type { FollowOwner } from './store';

/**
 * The account this request is signed in to (the `dm_session` cookie), or null. Sign-in also calls
 * linkIdentityFollows() (src/app/api/auth/{login,register}/verify), so the device's list becomes
 * the account's and follows it to every device. Following is not a contribution, so a blocked
 * account keeps its list.
 */
export async function accountIdOf(identity: Identity): Promise<string | null> {
  void identity;
  return (await currentAccount())?.accountId ?? null;
}

export async function followOwner(identity: Identity): Promise<FollowOwner> {
  return { identityId: identity.identityId, accountId: await accountIdOf(identity) };
}
