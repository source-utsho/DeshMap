// The Now feed of the place on the map (docs/specs/network-1-pages-feed, card C1): a page, the next
// page (`cursor`), the older 150 days (`older=1`), or what a fold item holds (`fold`). Read-only,
// for DeshMap's own pages only (src/proxy.ts), ten pages deep at most (cursor-seal.ts). Behind the
// switch DESHMAP_NET_PAGES_FEED: off, the address does not exist.
//
// While posts are on (network step 3) people's posts stand among the events, and `posts=1`, the chip
// "People's posts", asks for them alone (C24, C25).

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getNowFold, getNowPage } from '@/lib/data/now';
import { nowPosts } from '@/lib/data/now-posts';
import { badRequest, clientIp, ipKey, json, notFound, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { isPlaceId } from '@/lib/ids';
import { REACHES } from '@/lib/now/rules';
import { postsLive } from '@/lib/posts/live';
import { netPagesFeed } from '@/lib/switches';

export const dynamic = 'force-dynamic';

/** The same bucket as /api/feed and /api/stories: it is one more list of cards to scroll. */
const LIMIT = { bucket: 'feed:ip', limit: 200, windowSec: 600 };

const token = z.string().min(1).max(600);

const foldSchema = z.object({ fold: token }).strict();
const pageSchema = z
  .object({
    place: z.string().max(32).refine(isPlaceId, 'not a place id'),
    reach: z.enum(REACHES).default('upazila'),
    older: z.enum(['0', '1']).default('0'),
    cursor: token.optional(),
  })
  .strict();
const querySchema = z.union([foldSchema, pageSchema]);
/** While posts are off `posts` is refused, as any other unknown word. */
const withPostsSchema = z.union([foldSchema, pageSchema.extend({ posts: z.enum(['0', '1']).default('0') })]);

export async function GET(request: NextRequest): Promise<Response> {
  if (!netPagesFeed()) return notFound();
  const live = postsLive();
  const query = Object.fromEntries(request.nextUrl.searchParams);
  const parsed = live ? withPostsSchema.safeParse(query) : querySchema.safeParse(query);
  if (!parsed.success) return badRequest('Not a Now query.', { issues: parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })) });

  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);

  const q = parsed.data;
  const answer =
    'fold' in q
      ? await getNowFold(q.fold)
      : await getNowPage(q.place, { reach: q.reach, older: q.older === '1', cursor: q.cursor, posts: await nowPosts('posts' in q && q.posts === '1') });
  if (!answer) return notFound('fold' in q ? 'No such fold.' : 'No such place.');
  // Private: while the preview gate is on, a shared cache must not hand pages to people without the key.
  // With posts not even the phone keeps it: a member must find what they just posted.
  return json(answer, { cache: live ? 'private, no-store' : 'private, max-age=60' });
}
