// POST /api/auth/account/delete — deletes the signed-in account (network step 2, B19, B20; PLAN
// §2 p), then signs this browser out. Behind the switch DESHMAP_NET_SIGNUP: off, the address does
// not exist. Only DeshMap's own page may call it, only for the account signed in on this browser,
// and only with the body { "confirm": true } that the screen sends after its one confirmation.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { deleteAccount } from '@/lib/auth/delete';
import { currentAccount, endSession } from '@/lib/auth/session';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { isOwnPageRequest, json, notFound, readJson } from '@/lib/http';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

const Body = z.object({ confirm: z.literal(true) }).strict();

export async function POST(request: NextRequest): Promise<Response> {
  if (!netSignup()) return notFound();
  const refused = await guardWrite(request, LIMITS.authIp);
  if (refused) return refused;
  if (!isOwnPageRequest(request)) return refuse(403, 'not_own_page');
  const body = await readJson(request, Body, 256);
  if (!body.ok) return body.response;
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  // Not found here means it was deleted a moment ago (another tab): the outcome is the same.
  await deleteAccount(account.accountId);
  await endSession();
  return json({ ok: true });
}
