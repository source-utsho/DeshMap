// POST /api/media — upload one photo (the raw file as the body). It is checked, its capture time
// and GPS are read, it is re-encoded to WebP without metadata and stored; the answer is its id,
// which the photo set then names (POST /api/contrib). One photo per request, so on a slow
// connection each photo arrives (or is retried) on its own.

import type { NextRequest } from 'next/server';
import { currentAccount } from '@/lib/auth/session';
import { guardWrite, limitByKey, readBodyCapped, refuse } from '@/lib/contrib/http';
import { PhotoError } from '@/lib/contrib/image';
import { LIMITS } from '@/lib/contrib/limits';
import { storeUpload } from '@/lib/contrib/media';
import { MAX_UNATTACHED_UPLOADS, MAX_UPLOAD_BYTES } from '@/lib/contrib/rules';
import { countUnattached } from '@/lib/contrib/store';
import { json, payloadTooLarge } from '@/lib/http';
import { identityOrRefusal } from '@/lib/identity';

export const dynamic = 'force-dynamic';

const PHOTO_STATUS: Record<PhotoError['problem'], number> = {
  empty: 400,
  too_big: 413,
  not_an_image: 415,
  unreadable: 422,
  too_small: 422,
  too_many_pixels: 413,
  too_narrow: 422,
  busy: 503,
};

export async function POST(request: NextRequest): Promise<Response> {
  const refused = await guardWrite(request, LIMITS.uploadIp);
  if (refused) return refused;

  // Refused before a byte is read when the browser says it is too big.
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_UPLOAD_BYTES) return payloadTooLarge(`At most ${MAX_UPLOAD_BYTES} bytes.`);

  const identity = await identityOrRefusal();
  if (identity instanceof Response) return identity;
  const account = await currentAccount();
  if (identity.blocked || account?.blocked) return refuse(403, 'blocked');
  const limited = await limitByKey(identity.identityId, LIMITS.uploadIdentity);
  if (limited) return limited;
  if ((await countUnattached(identity.identityId)) >= MAX_UNATTACHED_UPLOADS) return refuse(429, 'too_many_unsent');

  const bytes = await readBodyCapped(request, MAX_UPLOAD_BYTES);
  if (!bytes) return payloadTooLarge(`At most ${MAX_UPLOAD_BYTES} bytes.`);

  try {
    const stored = await storeUpload(bytes, identity.identityId);
    return json(stored, { status: 201 });
  } catch (error) {
    if (error instanceof PhotoError) return refuse(PHOTO_STATUS[error.problem], error.problem);
    throw error;
  }
}
