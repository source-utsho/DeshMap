// POST /api/auth/join/finish — makes the account of a new member (network step 2, B6, B13, B20;
// PLAN §2 d). The browser holds the join proof (dm_join, set by a right code or Facebook's yes) and
// sends the public name; the account and its first way are made in one transaction, so no account
// exists without a name, then this browser is signed in. Behind DESHMAP_NET_SIGNUP: off, the
// address does not exist.
//
// Signing in (finishSignIn) is not in the account's transaction: it opens its own. The device
// identity is made before the account, so its refusal leaves nothing made. Any later failure leaves
// the account with its way and the proof in the browser: finishing again with the same proof (or a
// new code) signs in to that account, so nobody is locked out and the address is never blocked.
//
// The proof says what proved the way (C16 A1); the way is made saying so. A proof by a real code
// first takes the address back from a way only claimed (as code/check does), and a proof that was
// only a claim never signs in to a way its holder really proved (maySignInByProof).

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { finishSignIn } from '@/lib/auth/finish';
import { clearJoinProof, readJoinCookie } from '@/lib/auth/join-proof';
import { maySignInByProof } from '@/lib/auth/proved';
import { accountByMark, createAccountByWay, takeBackWay } from '@/lib/auth/ways';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { checkPublicName } from '@/lib/contrib/rules';
import { sql } from '@/lib/db';
import { isOwnPageRequest, json, notFound, readJson } from '@/lib/http';
import { identityOrRefusal } from '@/lib/identity';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

const Body = z.object({ name: z.string().max(400) }).strict();

async function nameOf(accountId: string): Promise<string> {
  const [row] = await sql<{ display_name: string }[]>`select display_name from app.account where account_id = ${accountId}`;
  return row?.display_name ?? '';
}

export async function POST(request: NextRequest): Promise<Response> {
  if (!netSignup()) return notFound();
  const refused = await guardWrite(request, LIMITS.authIp);
  if (refused) return refused;
  if (!isOwnPageRequest(request)) return refuse(403, 'not_own_page');
  const body = await readJson(request, Body, 2_048);
  if (!body.ok) return body.response;

  const proof = await readJoinCookie();
  if (!proof) return refuse(401, 'no_proof');
  const name = checkPublicName(body.data.name);
  if (!name.ok) return refuse(422, `name_${name.reason}`);

  const identity = await identityOrRefusal();
  if (identity instanceof Response) return identity;

  await takeBackWay(proof.way, proof.mark, proof.provedBy);
  const made = await createAccountByWay({ displayName: name.text, way: { ...proof, locked: Buffer.from(proof.locked) } });
  if (made.ok) {
    const failed = await finishSignIn(made.accountId, { wayId: made.wayId });
    return failed ?? json({ ok: true, created: true, displayName: name.text }, { status: 201 });
  }
  if (made.reason === 'refused') {
    await clearJoinProof();
    return refuse(403, 'refused');
  }
  // way_taken: the account of this proof was made already (a retry after a failure, a second tab).
  // The proof shows the person holds the address, as a right code does: sign in to it.
  const known = await accountByMark(proof.way, proof.mark);
  if (!known) return refuse(409, 'try_again');
  if (!maySignInByProof(proof.way, known.provedBy, proof.provedBy)) {
    await clearJoinProof();
    return refuse(409, 'try_again');
  }
  const failed = await finishSignIn(known.accountId, { wayId: known.wayId });
  return failed ?? json({ ok: true, created: false, displayName: await nameOf(known.accountId) });
}
