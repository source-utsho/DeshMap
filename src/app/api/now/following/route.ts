// The Now feed of what the device follows, from anywhere in the country (card C1). The list lives
// on the device and arrives in the body; it is read and never stored (A13). POST only because the
// list does not fit in an address; same-origin like every POST. Behind DESHMAP_NET_PAGES_FEED.
//
// While posts are on (network step 3) people's posts stand among the events, as in /api/now, and
// `posts: true` asks for them alone (C24, C25).

import { z } from 'zod';
import { getNowFollowing, getNowFollowingFold } from '@/lib/data/now';
import { nowPosts } from '@/lib/data/now-posts';
import { FOLLOW_KINDS, MAX_FOLLOWS, normaliseFollowId } from '@/lib/follow/types';
import { clientIp, ipKey, json, notFound, readJson, requireSameOrigin, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { postsLive } from '@/lib/posts/live';
import { netPagesFeed } from '@/lib/switches';

export const dynamic = 'force-dynamic';

/** As /api/follow/updates: each look at the chip is one request. */
const LIMIT = { bucket: 'now:following:ip', limit: 120, windowSec: 600 };

const itemSchema = z
  .object({ kind: z.enum(FOLLOW_KINDS), id: z.string().max(64) })
  .transform((value, ctx) => {
    const id = normaliseFollowId(value.kind, value.id);
    if (!id) {
      ctx.issues.push({ code: 'custom', message: `not a ${value.kind} id`, input: value.id, path: ['id'] });
      return z.NEVER;
    }
    return { kind: value.kind, id };
  });

const token = z.string().min(1).max(600);

const bodySchema = z
  .object({
    items: z.array(itemSchema).max(MAX_FOLLOWS),
    older: z.boolean().optional(),
    cursor: token.nullish(),
    fold: token.optional(),
  })
  .strict();
/** While posts are off `posts` is refused, as any other unknown word. */
const withPostsSchema = bodySchema.extend({ posts: z.boolean().optional() });

export async function POST(request: Request): Promise<Response> {
  if (!netPagesFeed()) return notFound();
  const refused = requireSameOrigin(request);
  if (refused) return refused;
  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);
  const body = await readJson(request, postsLive() ? withPostsSchema : bodySchema, 256 * 1024);
  if (!body.ok) return body.response;

  const { items, older, cursor, fold } = body.data;
  if (fold) {
    const opened = await getNowFollowingFold(items, fold);
    return opened ? json(opened, { cache: 'private, no-store' }) : notFound('No such fold.');
  }
  const posts = await nowPosts('posts' in body.data && body.data.posts === true);
  return json(await getNowFollowing(items, { older, cursor, posts }), { cache: 'private, no-store' });
}
