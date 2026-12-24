// POST /api/auth/position — a signed-in member's exact position, sent when they press "Where I am
// now" (network step 2, SPEC B30, B32; PLAN §2 m), or while "Keep my area where I am" is on (B31). DELETE — deletes the stored one and turns "Keep
// my area where I am" off. Behind the switch DESHMAP_NET_SIGNUP: off, the address does not exist.
// Only DeshMap's own page may call it, only for the account signed in on this browser.
//
// The coordinates come in this body and nowhere else: never in the address, a limit key (the
// account id and the network address) or a log line. This route logs nothing, and answers with
// places, never with the point.

import type { NextRequest } from 'next/server';
import { PositionBody, deletePosition, receivePosition } from '@/lib/auth/position';
import { currentAccount } from '@/lib/auth/session';
import { guardWrite, limitByKey, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { isOwnPageRequest, json, notFound, readJson } from '@/lib/http';
import { identityOrRefusal } from '@/lib/identity';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

/** A body of five numbers and a word: anything much bigger is not a position. */
const MAX_BODY = 512;

export async function POST(request: NextRequest): Promise<Response> {
  if (!netSignup()) return notFound();
  const refused = await guardWrite(request, LIMITS.posIp);
  if (refused) return refused;
  if (!isOwnPageRequest(request)) return refuse(403, 'not_own_page');
  const body = await readJson(request, PositionBody, MAX_BODY);
  if (!body.ok) return body.response;
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  if (account.blocked) return refuse(403, 'blocked');
  const limited = await limitByKey(account.accountId, LIMITS.posAccount);
  if (limited) return limited;
  // The area's follow is written under this device, as every follow of a signed-in account.
  const identity = await identityOrRefusal();
  if (identity instanceof Response) return identity;
  if (identity.blocked) return refuse(403, 'blocked');

  const result = await receivePosition({ accountId: account.accountId, identityId: identity.identityId }, body.data);
  if (result.ok && result.use === 'here') return json({ ok: true, here: result.here, followed: result.followed });
  if (result.ok) return json({ ok: true, area: result.area, followed: result.followed, union: result.union });
  switch (result.reason) {
    case 'here_off':
      // "Keep my area where I am" was turned off (here, or on another device): the sender stops.
      return refuse(409, 'here_off');
    case 'invalid':
      return refuse(400, 'invalid');
    case 'not_found':
      return refuse(401, 'signed_out');
    case 'blocked':
      return refuse(403, 'blocked');
    default:
      // outside, too_coarse, stale: nothing was stored and nothing changed; the screen says one line.
      return refuse(422, result.reason);
  }
}

export async function DELETE(request: NextRequest): Promise<Response> {
  if (!netSignup()) return notFound();
  const refused = await guardWrite(request, LIMITS.posIp);
  if (refused) return refused;
  if (!isOwnPageRequest(request)) return refuse(403, 'not_own_page');
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  // A blocked member may still delete what DeshMap keeps of them.
  const deleted = await deletePosition(account.accountId);
  return json({ ok: true, deleted });
}
