// The posts a page lists (docs/specs/network-3-posts, C18, C73): 20 at a time, newest first, with
// `cursor` the older ones, each with the strip of its page in the reader's language. The list is the
// same for everybody; the member who reads only decides `mine` and `liked`, so no answer is kept by
// a cache. For DeshMap's own pages only (src/proxy.ts), and never deeper than the page's newest 200
// posts (src/lib/data/cursor-seal.ts). While posts are off the address does not exist.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { currentAccount } from '@/lib/auth/session';
import { limitByIp } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { normaliseFollowId } from '@/lib/follow/types';
import { badRequest, json, notFound } from '@/lib/http';
import { getT } from '@/lib/i18n/server';
import { postItemList } from '@/lib/posts/items';
import { postsLive } from '@/lib/posts/live';
import { postsOfPage } from '@/lib/posts/read';
import { PAGE_KINDS } from '@/lib/posts/types';

export const dynamic = 'force-dynamic';

const querySchema = z
  .object({ kind: z.enum(PAGE_KINDS), id: z.string().max(64), cursor: z.string().min(1).max(600).optional() })
  .strict()
  .refine(({ kind, id }) => normaliseFollowId(kind, id) !== null, { path: ['id'], message: 'not an id of that kind' });

export async function GET(request: NextRequest): Promise<Response> {
  if (!postsLive()) return notFound();
  const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return badRequest('Not a list of posts.', { issues: parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })) });

  const limited = await limitByIp(request, LIMITS.postsReadIp);
  if (limited) return limited;

  const { kind, id, cursor } = parsed.data;
  const list = await postsOfPage({ kind, id }, { cursor, viewer: await currentAccount() });
  if (!list) return badRequest('Not a cursor of this list.');
  return json(await postItemList(list, await getT()), { cache: 'private, no-store' });
}
