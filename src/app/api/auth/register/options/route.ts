// POST /api/auth/register/options — starts making a passkey. Signed out, with a display name: a new
// account. Signed in: one more passkey for the same account (another phone, a security key).

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { passkeyIdsOf, webauthnUserIdOf } from '@/lib/auth/accounts';
import { saveChallenge } from '@/lib/auth/challenge';
import { relyingParty } from '@/lib/auth/rp';
import { currentAccount } from '@/lib/auth/session';
import { newWebauthnUserId, registrationOptions } from '@/lib/auth/webauthn';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { checkDisplayName } from '@/lib/contrib/rules';
import { json, readJson } from '@/lib/http';

export const dynamic = 'force-dynamic';

const Body = z.object({ displayName: z.string().max(400).optional() });

export async function POST(request: NextRequest): Promise<Response> {
  const refused = await guardWrite(request, LIMITS.authIp);
  if (refused) return refused;
  const body = await readJson(request, Body, 2_048);
  if (!body.ok) return body.response;
  const rp = relyingParty(request);

  const account = await currentAccount();
  if (account) {
    const webauthnUserId = await webauthnUserIdOf(account.accountId);
    const options = await registrationOptions({ rp, webauthnUserId, displayName: account.displayName, exclude: await passkeyIdsOf(account.accountId) });
    await saveChallenge({ purpose: 'add_passkey', challenge: options.challenge, accountId: account.accountId, webauthnUserId, displayName: null });
    return json(options);
  }

  const name = checkDisplayName(body.data.displayName ?? '');
  if (!name.ok) return refuse(422, `name_${name.reason}`);
  const webauthnUserId = newWebauthnUserId();
  const options = await registrationOptions({ rp, webauthnUserId, displayName: name.text, exclude: [] });
  await saveChallenge({ purpose: 'register', challenge: options.challenge, accountId: null, webauthnUserId, displayName: name.text });
  return json(options);
}
