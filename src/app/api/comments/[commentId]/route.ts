// DELETE /api/comments/<id> — a member takes their own comment away, at once and for everybody
// (docs/specs/network-3-posts, C7); the answer says how many the post has left. Somebody else's is
// refused, 403, where everybody can read it; a hidden one, an unknown and a malformed id get the same 404.

import type { NextRequest } from 'next/server';
import { currentAccount } from '@/lib/auth/session';
import { guardWrite, limitByKey, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { json, notFound } from '@/lib/http';
import { deleteComment } from '@/lib/posts/comments';
import { postsLive } from '@/lib/posts/live';

export const dynamic = 'force-dynamic';

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ commentId: string }> }): Promise<Response> {
  if (!postsLive()) return notFound();
  const refused = await guardWrite(request, LIMITS.commentsIp);
  if (refused) return refused;
  // Not requireMember(): as with a post, a member who is blocked may still delete what is theirs.
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  const limited = await limitByKey(account.accountId, LIMITS.commentsDeleteAccount);
  if (limited) return limited;
  const answer = await deleteComment({ accountId: account.accountId, commentId: (await params).commentId });
  if (answer === 'not_yours') return refuse(403, answer);
  return answer === 'not_there' ? notFound() : json(answer, { cache: 'private, no-store' });
}
