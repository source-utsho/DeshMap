// DELETE /api/auth/passkeys/<credential id> — removes one passkey of the signed-in account, never
// its last way in: passkeys and contact ways are counted together (network step 2, PLAN §2 o), so
// `last_passkey` is answered only when no other passkey and no way is left.

import type { NextRequest } from 'next/server';
import { removePasskey } from '@/lib/auth/accounts';
import { currentAccount } from '@/lib/auth/session';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { notFound } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const refused = await guardWrite(request, LIMITS.authIp);
  if (refused) return refused;
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{16,1400}$/.test(id)) return notFound();
  const result = await removePasskey(account.accountId, id);
  if (result === 'not_found') return notFound();
  if (result === 'last') return refuse(409, 'last_passkey');
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}
