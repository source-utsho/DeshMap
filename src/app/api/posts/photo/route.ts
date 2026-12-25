// POST /api/posts/photo — a member uploads one photo for a post (the raw file as the body), as
// /api/media takes today's (docs/specs/network-3-posts, C11): 201 with its id and size. It is in no
// post yet, seen by nobody else, and forgotten after a day; the post then names it with the position it
// was taken on (POST /api/posts). Nothing about a position is sent here.

import type { NextRequest } from 'next/server';
import { guardWrite, limitByKey, readBodyCapped, refuse, refusePhoto } from '@/lib/contrib/http';
import { PhotoError } from '@/lib/contrib/image';
import { LIMITS } from '@/lib/contrib/limits';
import { MAX_UNATTACHED_UPLOADS, MAX_UPLOAD_BYTES } from '@/lib/contrib/rules';
import { json, notFound, payloadTooLarge } from '@/lib/http';
import { postsLive } from '@/lib/posts/live';
import { requireMember } from '@/lib/posts/member';
import { countUnsent, storePostPhoto } from '@/lib/posts/photos';

export const dynamic = 'force-dynamic';

const tooLarge = () => payloadTooLarge(`At most ${MAX_UPLOAD_BYTES} bytes.`);

export async function POST(request: NextRequest): Promise<Response> {
  if (!postsLive()) return notFound();
  const refused = await guardWrite(request, LIMITS.postPhotoIp);
  if (refused) return refused;
  // Before a byte is read, when the browser itself says it is too big.
  if (Number(request.headers.get('content-length') ?? 0) > MAX_UPLOAD_BYTES) return tooLarge();
  const member = await requireMember(request);
  if (member instanceof Response) return member;
  const limited = await limitByKey(member.accountId, LIMITS.postPhotoAccount);
  if (limited) return limited;
  if ((await countUnsent(member.accountId)) >= MAX_UNATTACHED_UPLOADS) return refuse(429, 'too_many_unsent');

  const bytes = await readBodyCapped(request, MAX_UPLOAD_BYTES);
  if (!bytes) return tooLarge();
  try {
    return json(await storePostPhoto(bytes, member.accountId), { status: 201, cache: 'private, no-store' });
  } catch (error) {
    if (error instanceof PhotoError) return refusePhoto(error.problem);
    throw error;
  }
}
