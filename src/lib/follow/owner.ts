// Who owns the server-side follows of a request: the device identity (src/lib/identity) and, once
// the contributions feature has accounts, the account it is signed in to.

import 'server-only';
import type { Identity } from '../identity';
import type { FollowOwner } from './store';

/**
 * The account a device is signed in to. Accounts are built by the contributions feature (in
 * parallel with this one); until it replaces this function with its own lookup, nobody is signed
 * in and every list belongs to its device. When it does, it also calls linkIdentityFollows() at
 * sign-in (src/lib/follow/store.ts), and the lists follow the account to every device.
 */
export async function accountIdOf(identity: Identity): Promise<string | null> {
  void identity;
  return null;
}

export async function followOwner(identity: Identity): Promise<FollowOwner> {
  return { identityId: identity.identityId, accountId: await accountIdOf(identity) };
}
