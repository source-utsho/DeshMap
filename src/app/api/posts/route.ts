// POST /api/posts — a member's post on one page (docs/specs/network-3-posts, C3, C5, C8): 201 with its
// address and its state, or 200 with those of the first one when the same `key` is sent again. Words,
// or up to four photos uploaded before (POST /api/posts/photo), or both; the page is any of the four
// kinds, or the place its first photo was taken in. Seen by everybody from the next request on.
//
// The body holds the exact position of each photo. The answer never does, nor does a refusal: that
// says which photo, and why.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { guardWrite, refuse } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { MAX_PHOTOS } from '@/lib/contrib/rules';
import { clientIp, ipKey, json, notFound, problem, readJson } from '@/lib/http';
import { identityOrRefusal } from '@/lib/identity';
import { IDENTITY_ID } from '@/lib/identity/token';
import { postsLive } from '@/lib/posts/live';
import { limitReached, requireMember } from '@/lib/posts/member';
import { NewPhotoBody } from '@/lib/posts/photos';
import { createPost } from '@/lib/posts/store';
import { PAGE_KINDS } from '@/lib/posts/types';

export const dynamic = 'force-dynamic';

const PostBody = z
  .object({
    key: z.string().regex(IDENTITY_ID),
    page: z.union([z.object({ kind: z.enum(PAGE_KINDS), id: z.string().max(64) }).strict(), z.object({ kind: z.literal('here') }).strict()]),
    body: z.string(),
    photos: z.array(NewPhotoBody).max(MAX_PHOTOS).default([]),
  })
  .strict()
  .refine((post) => post.page.kind !== 'here' || post.photos.length > 0, 'Only a photo says where "here" is.');

const STATUS = { signed_out: 401, blocked: 403, no_such_page: 404, photos_not_found: 409, empty_post: 422, post_too_long: 422 } as const;

export async function POST(request: NextRequest): Promise<Response> {
  if (!postsLive()) return notFound();
  const refused = await guardWrite(request, LIMITS.postsIp);
  if (refused) return refused;
  const input = await readJson(request, PostBody);
  if (!input.ok) return input.response;
  const member = await requireMember(request);
  if (member instanceof Response) return member;

  // A pin is this device's, as every pin. Too many new devices from one address: the post goes without it.
  const device = input.data.photos.some((photo) => photo.pinHere) ? await identityOrRefusal() : null;
  const from = device && !(device instanceof Response) ? { identityId: device.identityId, address: ipKey(clientIp(request.headers)) } : null;
  const post = await createPost({ accountId: member.accountId, ...input.data, device: from });
  if (post.ok) {
    const answer = { id: post.postId, path: `/p/${post.postId}`, state: post.state, pinOffered: post.pinOffered };
    return json(answer, { status: post.made ? 201 : 200, cache: 'private, no-store' });
  }
  if ('retryAfterSec' in post) return limitReached(post.reason, post.retryAfterSec);
  if ('photoId' in post) return problem(422, post.reason, post.reason.replace(/_/g, ' '), undefined, { photoId: post.photoId });
  return refuse(STATUS[post.reason], post.reason);
}
