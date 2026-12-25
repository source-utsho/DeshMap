// GET /api/posts/mine?cursor — the older ones of what the signed-in member has posted and commented, 20 at a
// time, for "My page" (docs/specs/network-3-posts, C27). It answers about the member whose session asks
// and nobody else: it takes no account, and a cursor is one member's own.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { currentAccount } from '@/lib/auth/session';
import { limitByIp, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { badRequest, json, notFound } from '@/lib/http';
import { getT } from '@/lib/i18n/server';
import { ownItemList } from '@/lib/posts/items';
import { postsLive } from '@/lib/posts/live';

export const dynamic = 'force-dynamic';

const querySchema = z.object({ cursor: z.string().min(1).max(600).optional() }).strict();

export async function GET(request: NextRequest): Promise<Response> {
  if (!postsLive()) return notFound();
  const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return badRequest('Not a request for one’s own posts.');
  const limited = await limitByIp(request, LIMITS.postsReadIp);
  if (limited) return limited;
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  const list = await ownItemList(account.accountId, parsed.data.cursor ?? null, await getT());
  return list ? json(list, { cache: 'private, no-store' }) : badRequest('Not a cursor of this list.');
}
