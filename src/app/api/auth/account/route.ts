// PATCH /api/auth/account — changes the signed-in account's display name.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { renameAccount } from '@/lib/auth/accounts';
import { currentAccount } from '@/lib/auth/session';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { checkDisplayName } from '@/lib/contrib/rules';
import { json, readJson } from '@/lib/http';

export const dynamic = 'force-dynamic';

const Body = z.object({ displayName: z.string().max(400) });

export async function PATCH(request: NextRequest): Promise<Response> {
  const refused = await guardWrite(request, LIMITS.authIp);
  if (refused) return refused;
  const body = await readJson(request, Body, 2_048);
  if (!body.ok) return body.response;
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  const name = checkDisplayName(body.data.displayName);
  if (!name.ok) return refuse(422, `name_${name.reason}`);
  await renameAccount(account.accountId, name.text);
  return json({ ok: true, displayName: name.text });
}
