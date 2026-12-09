// POST /api/auth/login/verify — the phone's answer to /login/options. Signs this browser in; the
// device's earlier contributions become the account's.

import type { NextRequest } from 'next/server';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';
import { z } from 'zod';
import { adoptDeviceContributions, findPasskey, passkeyUsed } from '@/lib/auth/accounts';
import { takeChallenge } from '@/lib/auth/challenge';
import { relyingParty } from '@/lib/auth/rp';
import { startSession } from '@/lib/auth/session';
import { verifyAuthentication } from '@/lib/auth/webauthn';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { sql } from '@/lib/db';
import { linkIdentityFollows } from '@/lib/follow/store';
import { json, readJson } from '@/lib/http';
import { identityOrRefusal } from '@/lib/identity';

export const dynamic = 'force-dynamic';

const Body = z.object({ response: z.object({ id: z.string().max(1400), rawId: z.string().max(1400), type: z.literal('public-key'), response: z.record(z.string(), z.unknown()) }).passthrough() });

export async function POST(request: NextRequest): Promise<Response> {
  const refused = await guardWrite(request, LIMITS.authIp);
  if (refused) return refused;
  const body = await readJson(request, Body, 32_768);
  if (!body.ok) return body.response;

  const ceremony = await takeChallenge(['login']);
  if (!ceremony) return refuse(400, 'expired');
  const passkey = await findPasskey(body.data.response.id);
  // A passkey the phone still has but DeshMap no longer knows (it was removed from the account).
  if (!passkey) return refuse(400, 'unknown_passkey');
  const verified = await verifyAuthentication(body.data.response as unknown as AuthenticationResponseJSON, ceremony.challenge, relyingParty(request), passkey);
  if (!verified) return refuse(400, 'not_verified');

  await passkeyUsed(passkey.credentialId, verified.counter, verified.backedUp);
  const identity = await identityOrRefusal();
  if (identity instanceof Response) return identity;
  await startSession(passkey.accountId, identity.identityId);
  await adoptDeviceContributions(identity.identityId, passkey.accountId);
  await linkIdentityFollows(sql, identity.identityId, passkey.accountId);
  return json({ ok: true });
}
