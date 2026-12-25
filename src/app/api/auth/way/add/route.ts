// POST /api/auth/way/add — a signed-in member adds an email address or a mobile number to their
// account (network step 2, SPEC B18, B29; PLAN §4). The code was asked for at
// POST /api/auth/code/send, exactly as at sign-up; this address checks it and adds the way, so the
// member is never signed in to another account on the way (code/check would do that for a known
// address). Facebook is added on Facebook's screen (/auth/facebook/callback), not here.
//
// Who an address belongs to is said only after the right code (SPEC §5 "Way already used"): before
// it every answer is about the code alone. A mark of another account and a refused mark (B20) get
// the same answer, `way_taken`, so a member cannot learn from it which of their addresses a
// moderator's block left refused; signing in with a refused address is refused at join/finish.
//
// A code a real sender carried takes the address back from another account that only claimed it
// (C16 A1, takeBackWay), and upgrades the member's own claimed way in place (addWay).

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { checkCode } from '@/lib/auth/code';
import { senderFor } from '@/lib/auth/send';
import { currentAccount } from '@/lib/auth/session';
import { addWay, MAX_WAYS, takeBackWay, waysOf } from '@/lib/auth/ways';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { json, notFound, problem, readJson, tooManyRequests } from '@/lib/http';
import { giveBackHit, rateLimit } from '@/lib/http/rate-limit';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

const Body = z.strictObject({
  way: z.enum(['email', 'mobile']),
  to: z.string().min(1).max(320),
  code: z.string().min(1).max(32),
});

export async function POST(request: NextRequest): Promise<Response> {
  if (!netSignup()) return notFound();
  // A code is checked here, so the limit is the code check's (PLAN §2 f); wrong codes are also
  // counted on the code itself.
  const refused = await guardWrite(request, LIMITS.codeCheckIp);
  if (refused) return refused;
  const body = await readJson(request, Body, 2_048);
  if (!body.ok) return body.response;
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  // Per account too: a member behind many networks still has one count (review of part a). Taken
  // before the code is looked at, so a full count refuses before the code is used up; given back
  // for every try that does not get past the code (wrong codes are counted on the code itself), so
  // failed tries never stop a member removing a way (C15 item 32).
  const rule = { ...LIMITS.wayAccount, key: account.accountId };
  const at = new Date();
  const limit = await rateLimit(rule, undefined, at);
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);
  const notCounted = async (response: Response) => {
    await giveBackHit(rule, undefined, at);
    return response;
  };
  // Before the code is used up: a blocked member changes nothing (PLAN §2 o).
  if (account.blocked) return notCounted(refuse(403, 'blocked'));
  const { way, to, code } = body.data;
  if (!senderFor(way)) return notCounted(refuse(409, 'not_set_up'));

  const checked = await checkCode(way, to, code);
  if (!checked.ok) {
    if (checked.why === 'wrong_code') return notCounted(problem(422, 'wrong_code', 'wrong code', undefined, { triesLeft: checked.triesLeft }));
    if (checked.why === 'code_gone') return notCounted(refuse(410, 'code_gone'));
    if (checked.why === 'not_set_up') return notCounted(refuse(409, 'not_set_up'));
    return notCounted(refuse(422, 'invalid'));
  }

  // The member's own checks before anything is taken from anyone (C16 fix round): blocked is
  // refused above, before the code; a member at the cap of ways takes nothing (addWay then answers
  // for the address: their own, upgraded or already added; another's, taken).
  if ((await waysOf(account.accountId)).length < MAX_WAYS) {
    await takeBackWay(checked.sealed.way, checked.sealed.mark, checked.transport, { keepAccount: account.accountId });
  }
  const added = await addWay(account.accountId, { ...checked.sealed, provedBy: checked.transport });
  if (added.ok) {
    const made = (await waysOf(account.accountId)).find((w) => w.wayId === added.wayId);
    return json({ ok: true, way: made }, { status: 201 });
  }
  switch (added.reason) {
    case 'way_taken':
    case 'refused':
      return refuse(409, 'way_taken');
    case 'already_added':
      return refuse(409, 'already_added');
    case 'too_many':
      return refuse(409, 'too_many_ways');
    case 'blocked':
      return refuse(403, 'blocked');
    case 'not_found':
      return refuse(401, 'signed_out');
  }
}
