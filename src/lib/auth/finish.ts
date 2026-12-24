// Signing a browser in after a way was proved (a right code, Facebook, or a new account made by
// join/finish): the same four calls the passkey routes make (src/app/api/auth/login/verify), so an
// account reached by email, number or Facebook gets the same session, takes over this device's
// contributions and follows alike. Route handlers only (it sets cookies).

import 'server-only';
import { sql as defaultSql, type Sql } from '../db';
import { linkIdentityFollows } from '../follow/store';
import { identityOrRefusal } from '../identity';
import { adoptDeviceContributions } from './accounts';
import { clearJoinProof } from './join-proof';
import { startSession } from './session';
import { wayUsed } from './ways';

/**
 * Signs this browser in to the account. Null when done; a Response (the device-identity refusal,
 * e.g. too many new identities from this network address) for the route to return as it is.
 * `wayId` is the way that was proved, marked used. The join proof, if any, is deleted.
 *
 * Not in the account's transaction (join/finish makes the account first): linkIdentityFollows
 * opens its own, and a failure after the account exists leaves an account the person signs in to
 * with the same code way next time, which is the state they asked for.
 */
export async function finishSignIn(accountId: string, opts: { wayId?: number; db?: Sql } = {}): Promise<Response | null> {
  const db = opts.db ?? defaultSql;
  const identity = await identityOrRefusal(db);
  if (identity instanceof Response) return identity;
  await startSession(accountId, identity.identityId, db);
  await adoptDeviceContributions(identity.identityId, accountId, db);
  await linkIdentityFollows(db, identity.identityId, accountId);
  if (opts.wayId !== undefined) await wayUsed(opts.wayId, db);
  await clearJoinProof();
  return null;
}
