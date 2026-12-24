// POST /api/auth/here — turns "Keep my area where I am" on or off (network step 2, SPEC B31, B34;
// PLAN §2 n). Body `{ on: true }` or `{ on: false }`, nothing else. On: only a flag; the positions
// themselves come to /api/auth/position with use 'here'. Off: the stored position is deleted, the
// "here now" place cleared and its automatic follow removed, in this same request, also for a
// blocked member (deleting what is kept of you is never refused). Behind DESHMAP_NET_SIGNUP: off,
// the address does not exist. Only DeshMap's own page may call it, for the account signed in here.
//
// GET → `{ on }` only (card C15 item 37): whether it is still on for the member signed in here. A
// tab's sender asks before it reads a position after the tab was hidden or asleep, and before every
// read where the browser cannot hear the other tabs' "stop". No place, no time, no position; not
// cached. Like every read of /api/, only DeshMap's own pages may read it (src/proxy.ts).

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { hereOf, setHere } from '@/lib/auth/area';
import { currentAccount } from '@/lib/auth/session';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { isOwnPageRequest, json, notFound, readJson } from '@/lib/http';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

const HereBody = z.object({ on: z.boolean() }).strict();

export async function GET(): Promise<Response> {
  if (!netSignup()) return notFound();
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  // A blocked member's positions are refused: the sender stops.
  if (account.blocked) return json({ on: false });
  return json({ on: (await hereOf(account.accountId)).on });
}

export async function POST(request: NextRequest): Promise<Response> {
  if (!netSignup()) return notFound();
  const refused = await guardWrite(request, LIMITS.posIp);
  if (refused) return refused;
  if (!isOwnPageRequest(request)) return refuse(403, 'not_own_page');
  const body = await readJson(request, HereBody, 64);
  if (!body.ok) return body.response;
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  if (body.data.on && account.blocked) return refuse(403, 'blocked');

  const result = await setHere({ accountId: account.accountId }, { on: body.data.on });
  if (!result.ok) return result.reason === 'blocked' ? refuse(403, 'blocked') : refuse(401, 'signed_out');
  return json(result.on ? { ok: true, on: true } : { ok: true, on: false, deleted: result.deleted === true });
}
