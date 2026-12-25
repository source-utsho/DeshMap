// POST /api/auth/area — sets or clears the signed-in member's area (network step 2, B15, B16; PLAN
// §2 l): `{ placeId }` sets it and follows it, `{ placeId: null }` clears it (the follow stays, as
// any follow does until it is unfollowed). Behind DESHMAP_NET_SIGNUP: off, the address does not exist.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { setArea } from '@/lib/auth/area';
import { currentAccount } from '@/lib/auth/session';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { isOwnPageRequest, json, notFound, readJson } from '@/lib/http';
import { identityOrRefusal } from '@/lib/identity';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

const Body = z.object({ placeId: z.string().max(64).nullable() }).strict();

export async function POST(request: NextRequest): Promise<Response> {
  if (!netSignup()) return notFound();
  const refused = await guardWrite(request, LIMITS.authIp);
  if (refused) return refused;
  if (!isOwnPageRequest(request)) return refuse(403, 'not_own_page');
  const body = await readJson(request, Body, 512);
  if (!body.ok) return body.response;
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  // The follow row of the area is written under this device (app.follow needs one).
  const identity = await identityOrRefusal();
  if (identity instanceof Response) return identity;

  const result = await setArea({ accountId: account.accountId, identityId: identity.identityId }, body.data.placeId);
  if (result.ok) return json({ ok: true, area: result.area, followed: result.followed });
  if (result.reason === 'not_a_place') return refuse(422, 'not_a_place');
  if (result.reason === 'blocked') return refuse(403, 'blocked');
  return refuse(401, 'signed_out');
}
