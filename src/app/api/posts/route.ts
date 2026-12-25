// POST /api/posts — a member's post on one page (docs/specs/network-3-posts, C3, C5, C8): 201 with its
// address and its state, or 200 with those of the first one when the same `key` is sent again. Words
// only; the page is any of the four kinds. Seen by everybody from the next request on.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { json, notFound, readJson } from '@/lib/http';
import { IDENTITY_ID } from '@/lib/identity/token';
import { postsLive } from '@/lib/posts/live';
import { limitReached, requireMember } from '@/lib/posts/member';
import { createPost } from '@/lib/posts/store';
import { PAGE_KINDS } from '@/lib/posts/types';

export const dynamic = 'force-dynamic';

const PostBody = z
  .object({
    key: z.string().regex(IDENTITY_ID),
    page: z.object({ kind: z.enum(PAGE_KINDS), id: z.string().max(64) }).strict(),
    body: z.string(),
  })
  .strict();

const STATUS = { signed_out: 401, blocked: 403, no_such_page: 404, empty_post: 422, post_too_long: 422 } as const;

export async function POST(request: NextRequest): Promise<Response> {
  if (!postsLive()) return notFound();
  const refused = await guardWrite(request, LIMITS.postsIp);
  if (refused) return refused;
  const input = await readJson(request, PostBody);
  if (!input.ok) return input.response;
  const member = await requireMember();
  if (member instanceof Response) return member;

  const post = await createPost({ accountId: member.accountId, ...input.data });
  if (post.ok) {
    const answer = { id: post.postId, path: `/p/${post.postId}`, state: post.state };
    return json(answer, { status: post.made ? 201 : 200, cache: 'private, no-store' });
  }
  if ('retryAfterSec' in post) return limitReached(post.reason, post.retryAfterSec);
  return refuse(STATUS[post.reason], post.reason);
}
