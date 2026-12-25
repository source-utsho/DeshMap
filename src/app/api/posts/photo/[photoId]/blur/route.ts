// POST /api/posts/photo/<id>/blur — a member blurs parts of a photo of their own, in a post or in none
// yet, for good (docs/specs/network-3-posts, C17): `{ spots: [{ x, y, w, h }] }` in fractions of the
// photo. 200 with the photo's id and its new `v`; the clear picture's files are destroyed by then.

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { guardWrite, limitByKey, refusePhoto } from '@/lib/contrib/http';
import { PhotoError } from '@/lib/contrib/image';
import { LIMITS } from '@/lib/contrib/limits';
import { json, notFound, readJson } from '@/lib/http';
import { markBox } from '@/lib/posts/blur-cells';
import { postsLive } from '@/lib/posts/live';
import { requireMember } from '@/lib/posts/member';
import { blurOwnPhoto } from '@/lib/posts/photos';
import { photoVersion } from '@/lib/posts/read';

export const dynamic = 'force-dynamic';

/** In one request, so that one cannot keep the server busy for long. The member may send another: how many parts are blurred has no limit. */
const MAX_SPOTS = 50;

const Spot = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).strict();
const BlurBody = z
  .object({ spots: z.array(Spot.refine((spot) => markBox(spot, 1, 1) !== null, 'No part of the photo.')).min(1).max(MAX_SPOTS) })
  .strict();

export async function POST(request: NextRequest, { params }: { params: Promise<{ photoId: string }> }): Promise<Response> {
  if (!postsLive()) return notFound();
  const refused = await guardWrite(request, LIMITS.postPhotoBlurIp);
  if (refused) return refused;
  const input = await readJson(request, BlurBody);
  if (!input.ok) return input.response;
  const member = await requireMember();
  if (member instanceof Response) return member;
  const limited = await limitByKey(member.accountId, LIMITS.postPhotoBlurAccount);
  if (limited) return limited;

  const { photoId } = await params;
  try {
    const blurred = await blurOwnPhoto({ accountId: member.accountId, photoId, spots: input.data.spots });
    return blurred ? json({ id: photoId, v: photoVersion(blurred.storedName) }, { cache: 'private, no-store' }) : notFound();
  } catch (error) {
    if (error instanceof PhotoError) return refusePhoto(error.problem);
    throw error;
  }
}
