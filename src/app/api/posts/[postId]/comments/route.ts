// The comments of a post (docs/specs/network-3-posts, C31, C73). GET: 50 at a time, oldest first, with
// `cursor` the ones after them; the same for everybody, the reader only decides `mine`. POST: a
// member's comment, everybody's from the next request on: 201 with the comment as its writer reads it,
// its state, and how many the post has now; 200 with the first one's when the same `key` comes again.
// A post that is hidden, removed or unknown has no comments and takes none: 404.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { currentAccount } from '@/lib/auth/session';
import { guardWrite, limitByIp, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { badRequest, json, notFound, readJson } from '@/lib/http';
import { IDENTITY_ID } from '@/lib/identity/token';
import { commentsOf, createComment } from '@/lib/posts/comments';
import { postsLive } from '@/lib/posts/live';
import { limitReached, requireMember } from '@/lib/posts/member';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ postId: string }> };

const Query = z.object({ cursor: z.string().min(1).max(600).optional() }).strict();
const CommentBody = z.object({ key: z.string().regex(IDENTITY_ID), body: z.string() }).strict();
const STATUS = { signed_out: 401, blocked: 403, no_such_post: 404, empty_comment: 422, comment_too_long: 422 } as const;

export async function GET(request: NextRequest, { params }: Context): Promise<Response> {
  if (!postsLive()) return notFound();
  const query = Query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) return badRequest('Not a list of comments.');
  const limited = await limitByIp(request, LIMITS.postsReadIp);
  if (limited) return limited;

  const list = await commentsOf((await params).postId, { cursor: query.data.cursor, viewer: await currentAccount() });
  if (list === 'not_there') return notFound();
  if (!list) return badRequest('Not a cursor of this list.');
  return json(list, { cache: 'private, no-store' });
}

export async function POST(request: NextRequest, { params }: Context): Promise<Response> {
  if (!postsLive()) return notFound();
  const refused = await guardWrite(request, LIMITS.commentsIp);
  if (refused) return refused;
  const input = await readJson(request, CommentBody);
  if (!input.ok) return input.response;
  const member = await requireMember(request);
  if (member instanceof Response) return member;

  const answer = await createComment({ accountId: member.accountId, postId: (await params).postId, ...input.data });
  if (answer.ok) {
    const { comment, state, comments, readAt } = answer;
    return json({ comment, state, comments, readAt }, { status: answer.made ? 201 : 200, cache: 'private, no-store' });
  }
  if ('retryAfterSec' in answer) return limitReached(answer.reason, answer.retryAfterSec);
  return refuse(STATUS[answer.reason], answer.reason);
}
