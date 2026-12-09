// Who is looking: the device identity, the signed-in account and the moderator session of this
// request, read together. Read-only (server components and route handlers).

import 'server-only';
import { currentIdentity } from '../identity';
import { currentAdmin, type Admin } from './admin';
import { currentAccount, type Account } from './session';

export interface Viewer {
  identityId: string | null;
  /** This device was blocked by a moderator (it can read everything and change nothing). */
  identityBlocked: boolean;
  account: Account | null;
  admin: Admin | null;
}

export async function currentViewer(): Promise<Viewer> {
  const [identity, account, admin] = await Promise.all([currentIdentity(), currentAccount(), currentAdmin()]);
  return { identityId: identity?.identityId ?? null, identityBlocked: identity?.blocked ?? false, account, admin };
}

/** The author keys of a viewer: what "mine" means for contributions. */
export function authorOf(viewer: Pick<Viewer, 'identityId' | 'account'>): { identityId: string | null; accountId: string | null } {
  return { identityId: viewer.identityId, accountId: viewer.account?.accountId ?? null };
}
