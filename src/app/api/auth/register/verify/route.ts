// POST /api/auth/register/verify — the phone's answer to /register/options. A new account is made
// and signed in (and this device's earlier contributions become the account's), or the passkey is
// added to the signed-in account.

import type { NextRequest } from 'next/server';
import type { RegistrationResponseJSON } from '@simplewebauthn/server';
import { z } from 'zod';
import { addPasskey, adoptDeviceContributions, createAccount } from '@/lib/auth/accounts';
import { takeChallenge } from '@/lib/auth/challenge';
import { relyingParty } from '@/lib/auth/rp';
import { currentAccount, startSession } from '@/lib/auth/session';
import { verifyRegistration } from '@/lib/auth/webauthn';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { sql } from '@/lib/db';
import { linkIdentityFollows } from '@/lib/follow/store';
import { json, readJson } from '@/lib/http';
import { identityOrRefusal } from '@/lib/identity';

export const dynamic = 'force-dynamic';

const Body = z.object({ response: z.object({ id: z.string().max(1400), rawId: z.string().max(1400), type: z.literal('public-key'), response: z.record(z.string(), z.unknown()) }).passthrough() });

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';
}

export async function POST(request: NextRequest): Promise<Response> {
  const refused = await guardWrite(request, LIMITS.authIp);
  if (refused) return refused;
  const body = await readJson(request, Body, 32_768);
  if (!body.ok) return body.response;

  const ceremony = await takeChallenge(['register', 'add_passkey']);
  if (!ceremony) return refuse(400, 'expired');
  const passkey = await verifyRegistration(body.data.response as unknown as RegistrationResponseJSON, ceremony.challenge, relyingParty(request));
  if (!passkey) return refuse(400, 'not_verified');

  try {
    if (ceremony.purpose === 'add_passkey') {
      const account = await currentAccount();
      if (!account || account.accountId !== ceremony.accountId) return refuse(401, 'signed_out');
      await addPasskey(account.accountId, passkey);
      return json({ ok: true, added: true });
    }
    // The device identity first: refused (too many new ones from this address), no account is left without it.
    const identity = await identityOrRefusal();
    if (identity instanceof Response) return identity;
    const accountId = await createAccount({ displayName: ceremony.displayName!, webauthnUserId: ceremony.webauthnUserId!, passkey });
    await startSession(accountId, identity.identityId);
    await adoptDeviceContributions(identity.identityId, accountId);
    await linkIdentityFollows(sql, identity.identityId, accountId);
    return json({ ok: true, created: true }, { status: 201 });
  } catch (error) {
    if (isUniqueViolation(error)) return refuse(409, 'already_registered');
    throw error;
  }
}
