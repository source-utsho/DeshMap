// GET /api/posts/photo/<id>[?size=thumb] — a photo of a post, as the WebP made of it
// (docs/specs/network-3-posts, C74). Everybody gets it while its post is shown. Its member and a
// moderator get it while the post is hidden or waits, a moderator alone once it is removed, and its
// member alone while it is in no post. Anybody else is told that there is none.
//
// The browser may keep it but asks each time (`no-cache`), so a photo is gone with its post at the next
// request. `v` in the address changes with the picture and says nothing here (PostPhotoView.v).

import type { NextRequest } from 'next/server';
import { currentAdmin } from '@/lib/auth/admin';
import { currentAccount } from '@/lib/auth/session';
import { limitByIp, PHOTO_HEADERS } from '@/lib/contrib/http';
import { LIMITS } from '@/lib/contrib/limits';
import { readPhotoFile } from '@/lib/contrib/storage';
import { notFound } from '@/lib/http';
import { postsLive } from '@/lib/posts/live';
import { photoAccess, photoToServe } from '@/lib/posts/photos';
import { photoVersion } from '@/lib/posts/read';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ photoId: string }> }): Promise<Response> {
  if (!postsLive()) return notFound();
  const limited = await limitByIp(request, LIMITS.postPhotoReadIp);
  if (limited) return limited;
  const { photoId } = await params;
  const photo = await photoToServe(photoId);
  if (!photo) return notFound();
  if (!photo.shown) {
    // Only now is it asked who reads: a shown photo is the same for everybody.
    const [account, admin] = await Promise.all([currentAccount(), currentAdmin()]);
    if (!photoAccess(photo, { accountId: account?.accountId ?? null, moderator: admin !== null })) return notFound();
  }

  const size = new URL(request.url).searchParams.get('size') === 'thumb' ? 'thumb' : 'full';
  // Made of the file's name, which it does not give away: another file, another tag.
  const etag = `"${photoVersion(photo.storedName)}-${size}"`;
  const headers = { etag, 'cache-control': 'private, no-cache' };
  const known = request.headers.get('if-none-match')?.split(',').map((tag) => tag.trim().replace(/^W\//, ''));
  if (known?.includes(etag)) return new Response(null, { status: 304, headers });

  const bytes = await readPhotoFile(photo.storedName, size);
  if (!bytes) return notFound();
  return new Response(new Uint8Array(bytes), {
    headers: {
      ...PHOTO_HEADERS,
      ...headers,
      'content-length': String(bytes.length),
      'content-disposition': `inline; filename="deshmap-${photoId}${size === 'thumb' ? '-small' : ''}.webp"`,
    },
  });
}
