// GET /api/media/<id>[?size=thumb] — a photo of a contribution, as the re-encoded WebP (never the
// original; it was never stored). Approved photos are served to everyone and may be kept for an
// hour (a photo can be taken down later); a photo still waiting is served only to its author
// and to moderators, and is not kept; anything else is answered as if it did not exist.

import type { NextRequest } from 'next/server';
import { currentViewer } from '@/lib/auth/viewer';
import { limitByIp } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { mediaAccess, mediaCacheControl } from '@/lib/contrib/rules';
import { readPhotoFile } from '@/lib/contrib/storage';
import { mediaForServing } from '@/lib/contrib/store';
import { notFound } from '@/lib/http';

export const dynamic = 'force-dynamic';

const MEDIA_ID = /^[A-Za-z0-9_-]{22}$/;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  if (!MEDIA_ID.test(id)) return notFound();
  const limited = await limitByIp(request, LIMITS.mediaIp);
  if (limited) return limited;

  const media = await mediaForServing(id);
  if (!media) return notFound();

  let access = mediaAccess({ contributionStatus: media.contributionStatus, removed: media.removed, isAuthor: false, isAdmin: false });
  if (access !== 'public') {
    // Only now are the visitor's cookies read: approved photos are the same for everyone.
    const viewer = await currentViewer();
    const isAuthor = viewer.identityId === media.identityId || (viewer.account !== null && viewer.account.accountId === media.accountId);
    access = mediaAccess({ contributionStatus: media.contributionStatus, removed: media.removed, isAuthor, isAdmin: viewer.admin !== null });
  }
  if (access === 'none') return notFound();

  const size = request.nextUrl.searchParams.get('size') === 'thumb' ? 'thumb' : 'full';
  const bytes = await readPhotoFile(media.storedName, size);
  if (!bytes) return notFound();

  // An hour, then asked again: a photo taken down stops showing (mediaCacheControl). The stored
  // file under an id never changes, so the id and size make the validator.
  const cacheControl = mediaCacheControl(access, Boolean(process.env.DESHMAP_PREVIEW_KEY));
  const etag = `"${id}-${size}"`;
  if (access === 'public' && request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers: { etag, 'cache-control': cacheControl } });
  }
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      'content-type': 'image/webp',
      'content-length': String(bytes.length),
      'cache-control': cacheControl,
      ...(access === 'public' ? { etag } : {}),
      'content-disposition': `inline; filename="deshmap-${id}${size === 'thumb' ? '-small' : ''}.webp"`,
      // An image and nothing else, even if opened on its own.
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      'cross-origin-resource-policy': 'same-origin',
    },
  });
}
