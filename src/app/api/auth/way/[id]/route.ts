// DELETE /api/auth/way/<way id> — removes one email address, mobile number or Facebook identity
// of the signed-in account (network step 2, SPEC B18; PLAN §4). Never its last way in: passkeys
// and ways are counted together with the account row locked (PLAN §2 o, `removeWay`), and the
// answer then is `last_way`. A way of another account is "not found", as a way that does not exist.

import type { NextRequest } from 'next/server';
import { currentAccount } from '@/lib/auth/session';
import { removeWay } from '@/lib/auth/ways';
import { guardWrite, limitByKey, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { notFound } from '@/lib/http';
import { netSignup } from '@/lib/switches';

export const dynamic = 'force-dynamic';

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (!netSignup()) return notFound();
  const refused = await guardWrite(request, LIMITS.authIp);
  if (refused) return refused;
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  const limited = await limitByKey(account.accountId, LIMITS.wayAccount);
  if (limited) return limited;
  const { id } = await params;
  // way_id is a bigint identity; anything else is no way of this account.
  if (!/^[1-9]\d{0,14}$/.test(id)) return notFound();
  const result = await removeWay(account.accountId, Number(id));
  if (result === 'not_found') return notFound();
  if (result === 'blocked') return refuse(403, 'blocked');
  if (result === 'last') return refuse(409, 'last_way');
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}
