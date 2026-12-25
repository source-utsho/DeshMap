// DELETE /api/posts/<id> — a member takes their own post away, at once and for everybody, with its
// comments and photos (docs/specs/network-3-posts, C7). There is no editing. Somebody else's post is
// refused, 403, where everybody can read it; a hidden one, an unknown and a malformed id get the same 404.

import type { NextRequest } from 'next/server';
import { currentAccount } from '@/lib/auth/session';
import { guardWrite, limitByKey, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { notFound } from '@/lib/http';
import { postsLive } from '@/lib/posts/live';
import { deletePost } from '@/lib/posts/store';

export const dynamic = 'force-dynamic';

/**
 * Nothing is read or sent here. Without these, an address beside this one that is not built yet
 * (/api/posts/report) would come here and answer 405, not "not found" (C70).
 */
export const GET = (): Response => notFound();
export const POST = GET;

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ postId: string }> }): Promise<Response> {
  if (!postsLive()) return notFound();
  const refused = await guardWrite(request, LIMITS.postsIp);
  if (refused) return refused;
  // Not requireMember(): a member who is blocked writes nothing, but may delete what is theirs "at any
  // time", as they may their position and their account.
  const account = await currentAccount();
  if (!account) return refuse(401, 'signed_out');
  const limited = await limitByKey(account.accountId, LIMITS.postsDeleteAccount);
  if (limited) return limited;
  const answer = await deletePost({ accountId: account.accountId, postId: (await params).postId });
  if (answer === 'not_yours') return refuse(403, answer);
  return answer === 'deleted' ? new Response(null, { status: 204, headers: { 'cache-control': 'private, no-store' } }) : notFound();
}
