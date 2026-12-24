// The Now feed of the place on the map (docs/specs/network-1-pages-feed, card C1): a page, the next
// page (`cursor`), the older 150 days (`older=1`), or what a fold item holds (`fold`). Read-only,
// for DeshMap's own pages only (src/proxy.ts), ten pages deep at most (cursor-seal.ts). Behind the
// switch DESHMAP_NET_PAGES_FEED: off, the address does not exist.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getNowFold, getNowPage } from '@/lib/data/now';
import { badRequest, clientIp, ipKey, json, notFound, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { isPlaceId } from '@/lib/ids';
import { REACHES } from '@/lib/now/rules';
import { netPagesFeed } from '@/lib/switches';

export const dynamic = 'force-dynamic';

/** The same bucket as /api/feed and /api/stories: it is one more list of cards to scroll. */
const LIMIT = { bucket: 'feed:ip', limit: 200, windowSec: 600 };

const token = z.string().min(1).max(600);

const querySchema = z.union([
  z.object({ fold: token }).strict(),
  z
    .object({
      place: z.string().max(32).refine(isPlaceId, 'not a place id'),
      reach: z.enum(REACHES).default('upazila'),
      older: z.enum(['0', '1']).default('0'),
      cursor: token.optional(),
    })
    .strict(),
]);

export async function GET(request: NextRequest): Promise<Response> {
  if (!netPagesFeed()) return notFound();
  const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return badRequest('Not a Now query.', { issues: parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })) });

  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);

  const q = parsed.data;
  const answer = 'fold' in q ? await getNowFold(q.fold) : await getNowPage(q.place, { reach: q.reach, older: q.older === '1', cursor: q.cursor });
  if (!answer) return notFound('fold' in q ? 'No such fold.' : 'No such place.');
  // Private: while the preview gate is on, a shared cache must not hand pages to people without the key.
  return json(answer, { cache: 'private, max-age=60' });
}
