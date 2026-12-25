// POST /api/auth/facebook/start — begins sign-in with Facebook (network step 2, B5; PLAN §2 j).
// Body { purpose: 'join' | 'add', returnTo }: 'join' signs in or starts an account, 'add' adds
// Facebook to the signed-in account. Answers { url }, Facebook's screen, for the page to go to
// with a full-page navigation (no SDK, no popup). The random state, the purpose and the screen to
// return to go into the signed dm_join cookie (SameSite=Lax, httpOnly, ten minutes), which the
// callback (src/app/auth/facebook/callback) reads. Behind DESHMAP_NET_SIGNUP, and only where the
// Facebook app is set up: otherwise the address does not exist.

import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { CALLBACK_PATH, dialogUrl, facebookConfig, flowValue, FLOW_SECONDS, newState, safeReturnTo } from '@/lib/auth/facebook';
import { JOIN_COOKIE } from '@/lib/auth/join-proof';
import { secureCookies } from '@/lib/auth/rp';
import { waysSetUp } from '@/lib/auth/send';
import { currentAccount } from '@/lib/auth/session';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { isOwnPageRequest, json, notFound, readJson, siteOrigin } from '@/lib/http';
import { sessionKey } from '@/lib/identity/token';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

const Body = z.object({ purpose: z.enum(['join', 'add']).default('join'), returnTo: z.unknown().optional() }).strict();

export async function POST(request: NextRequest): Promise<Response> {
  if (!netSignup()) return notFound();
  const config = facebookConfig();
  if (!config || !waysSetUp().includes('facebook')) return notFound();
  const limited = await guardWrite(request, LIMITS.authIp);
  if (limited) return limited;
  if (!isOwnPageRequest(request)) return refuse(403, 'not_own_page');
  const body = await readJson(request, Body, 1024);
  if (!body.ok) return body.response;
  const { purpose, returnTo: asked } = body.data;
  const returnTo = asked === undefined ? '/' : safeReturnTo(asked);
  if (!returnTo) return refuse(400, 'bad_return');

  let accountId: string | null = null;
  if (purpose === 'add') {
    const account = await currentAccount();
    if (!account) return refuse(401, 'signed_out');
    accountId = account.accountId;
  }

  const state = newState();
  (await cookies()).set(JOIN_COOKIE, flowValue({ state, purpose, returnTo, accountId }, { key: sessionKey(), now: new Date() }), {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookies(),
    path: '/',
    maxAge: FLOW_SECONDS,
  });
  return json({ url: dialogUrl(config, { redirectUri: siteOrigin(request) + CALLBACK_PATH, state }) }, { headers: { 'cache-control': 'no-store' } });
}
