// POST /api/posts/notices { seen: [ids] } — "My page" has shown its member these notices, so the link to it
// loses its mark (docs/specs/network-3-posts, C27). The page sends it itself once they are on the
// screen; reading the page marks nothing. Ids of somebody else's, or of none, change nothing.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { currentAccount } from '@/lib/auth/session';
import { guardWrite, limitByKey, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { badRequest, notFound } from '@/lib/http';
import { postsLive } from '@/lib/posts/live';
import { markSeen, MAX_NOTICES } from '@/lib/posts/notices';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ seen: z.array(z.string().regex(/^[1-9]\d{0,17}$/)).min(1).max(MAX_NOTICES) }).strict();

export async function POST(request: NextRequest): Promise<Response> {
  if (!postsLive()) return notFound();
  const refused = await guardWrite(request, LIMITS.noticesIp);
  if (refused) return refused;
  // A member who is blocked is told things too, and has seen them like anybody.
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  const limited = await limitByKey(account.accountId, LIMITS.noticesAccount);
  if (limited) return limited;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return badRequest('Not a list of notices.');
  await markSeen(account.accountId, parsed.data.seen);
  return new Response(null, { status: 204, headers: { 'cache-control': 'private, no-store' } });
}
