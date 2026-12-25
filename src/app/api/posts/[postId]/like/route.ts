// POST /api/posts/<id>/like — a member's heart on a post, `{ on: true }`, or taken back, `{ on: false }`
// (docs/specs/network-3-posts, C32). The answer is the number and the member's own heart: who else has
// liked is told to nobody.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { json, notFound, readJson } from '@/lib/http';
import { setLike } from '@/lib/posts/likes';
import { postsLive } from '@/lib/posts/live';
import { limitReached, requireMember } from '@/lib/posts/member';

export const dynamic = 'force-dynamic';

const LikeBody = z.object({ on: z.boolean() }).strict();
const STATUS = { signed_out: 401, blocked: 403, no_such_post: 404 } as const;

export async function POST(request: NextRequest, { params }: { params: Promise<{ postId: string }> }): Promise<Response> {
  if (!postsLive()) return notFound();
  const refused = await guardWrite(request, LIMITS.likesIp);
  if (refused) return refused;
  const input = await readJson(request, LikeBody);
  if (!input.ok) return input.response;
  const member = await requireMember();
  if (member instanceof Response) return member;

  const answer = await setLike({ accountId: member.accountId, postId: (await params).postId, on: input.data.on });
  if (answer.ok) return json({ liked: answer.liked, likes: answer.likes, readAt: answer.readAt }, { cache: 'private, no-store' });
  if ('retryAfterSec' in answer) return limitReached(answer.reason, answer.retryAfterSec);
  return refuse(STATUS[answer.reason], answer.reason);
}
