// POST /api/auth/code/check — checks a typed code (network step 2, B3, B4, B9, B10, B20, B28; PLAN
// §2 c, d, e). Behind DESHMAP_NET_SIGNUP: off, the address does not exist.
//
// Wrong codes are counted on the server (checkCode: five tries), and every answer before the right
// code is the same whoever the address belongs to. Only a right code looks the address up: a
// member's is signed in; a new one gets the join proof (dm_join) and goes on to the name; a refused
// one (a blocked account, deleted, B20) is told so here, after the proof and never before.
//
// A code a real sender carried (Postmark, Alpha SMS) for an address whose way was only claimed (proved
// by the screen or file sender, or nothing recorded) takes the way back from that account (C16 A1,
// settleProof): the person then goes on to the name, answered as for an address nobody holds.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { checkCode } from '@/lib/auth/code';
import { finishSignIn } from '@/lib/auth/finish';
import { setJoinProof } from '@/lib/auth/join-proof';
import { settleProof } from '@/lib/auth/ways';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { isOwnPageRequest, json, notFound, problem, readJson } from '@/lib/http';
import { identityOrRefusal } from '@/lib/identity';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

const Body = z.object({ way: z.enum(['email', 'mobile']), to: z.string().max(320), code: z.string().max(40) }).strict();

export async function POST(request: NextRequest): Promise<Response> {
  if (!netSignup()) return notFound();
  const refused = await guardWrite(request, LIMITS.codeCheckIp);
  if (refused) return refused;
  if (!isOwnPageRequest(request)) return refuse(403, 'not_own_page');
  const body = await readJson(request, Body, 1_024);
  if (!body.ok) return body.response;

  // The device identity before the code is used up: a refusal here (too many new identities from
  // this network address) must not cost the person their code. Every caller gets it alike.
  const identity = await identityOrRefusal();
  if (identity instanceof Response) return identity;

  const result = await checkCode(body.data.way, body.data.to, body.data.code);
  if (!result.ok) {
    switch (result.why) {
      case 'not_set_up':
        return refuse(400, 'not_set_up');
      case 'invalid':
        return refuse(422, 'invalid');
      case 'code_gone':
        return refuse(410, 'code_gone');
      case 'wrong_code':
        return problem(400, 'wrong_code', 'wrong code', undefined, { triesLeft: result.triesLeft });
    }
  }

  const { sealed, transport } = result;
  const settled = await settleProof(sealed.way, sealed.mark, transport);
  if (settled.kind === 'refused') return refuse(403, 'refused');
  // A code the screen showed (or the file sender wrote) for a way its holder really proved: it signs
  // in to nothing, answered as a code that is gone, so nothing new is told (C16 fix round).
  if (settled.kind === 'weaker') return refuse(410, 'code_gone');
  if (settled.kind === 'member') {
    const failed = await finishSignIn(settled.accountId, { wayId: settled.wayId });
    return failed ?? json({ ok: true, next: 'signed_in' });
  }
  await setJoinProof({ ...sealed, provedBy: transport });
  return json({ ok: true, next: 'name' });
}
