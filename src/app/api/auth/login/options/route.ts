// POST /api/auth/login/options — starts signing in with a passkey. No name is asked for: the phone
// offers the passkeys it holds for this site.

import type { NextRequest } from 'next/server';
import { saveChallenge } from '@/lib/auth/challenge';
import { relyingParty } from '@/lib/auth/rp';
import { authenticationOptions } from '@/lib/auth/webauthn';
import { guardWrite } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { json } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest): Promise<Response> {
  const refused = await guardWrite(request, LIMITS.authIp);
  if (refused) return refused;
  const options = await authenticationOptions(relyingParty(request));
  await saveChallenge({ purpose: 'login', challenge: options.challenge, accountId: null, webauthnUserId: null, displayName: null });
  return json(options);
}
