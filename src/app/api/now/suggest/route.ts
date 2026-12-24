// Pages to follow for the place on the map (docs/specs/network-1-pages-feed, card C6): the upazila and
// its district, and at most six offices, six firms and six works under way, each with its number.
// Only what the row and "See all" show; read-only, for DeshMap's own pages only (src/proxy.ts),
// rate-limited like /api/now. Behind the switch DESHMAP_NET_PAGES_FEED: off, the address does not exist.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { suggestFor } from '@/lib/data/suggest';
import { badRequest, clientIp, ipKey, json, notFound, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { isPlaceId } from '@/lib/ids';
import { netPagesFeed } from '@/lib/switches';

export const dynamic = 'force-dynamic';

/** The same bucket as /api/now: one more read made while scrolling the feed. */
const LIMIT = { bucket: 'feed:ip', limit: 200, windowSec: 600 };

const querySchema = z.object({ place: z.string().max(32).refine(isPlaceId, 'not a place id') }).strict();

export async function GET(request: NextRequest): Promise<Response> {
  if (!netPagesFeed()) return notFound();
  const parsed = querySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return badRequest('Not a suggest query.', { issues: parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })) });

  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);

  const answer = await suggestFor(parsed.data.place);
  if (!answer) return notFound('No such place.');
  // Private: while the preview gate is on, a shared cache must not hand it to people without the key.
  return json(answer, { cache: 'private, max-age=300' });
}
