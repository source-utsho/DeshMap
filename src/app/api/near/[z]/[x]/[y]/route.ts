// GET /api/near/12/<x>/<y> — the works with a pin or a road line in one zoom-12 tile (about 10 km),
// with their sites' shapes and keys (src/lib/data/capture.ts). The capture flow picks "the nearest
// work" from it on the phone, and the camera view may use it for its cards: the request names a
// 10 km square, never a position. Callers always ask for the 3×3 block around the phone's own tile
// (src/components/capture/near.ts tilesAround / nearWorks), never only the neighbours it is close
// to, so the requests together reveal the centre tile and nothing finer (docs/DESIGN.md "Camera
// view", "Capture and Find it"). Only zoom 12 is served.

import type { NextRequest } from 'next/server';
import { nearTile, NEAR_ZOOM } from '@/lib/data/capture';
import { clientIp, ipKey, json, notFound, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { validTile } from '@/lib/map/tiers';
import { postsLive } from '@/lib/posts/live';

export const dynamic = 'force-dynamic';

/**
 * One camera or capture opening asks the nine tiles of its 3×3 block, and the same nine again only
 * when the phone moves into another 10 km square: 180 is twenty openings in ten minutes. Lower than
 * before card ND1 (600): Bangladesh is about 4,600 such tiles, so one address now needs over four
 * hours to ask for every one of them.
 */
const LIMIT = { bucket: 'near:ip', limit: 180, windowSec: 600 };

export async function GET(request: NextRequest, ctx: { params: Promise<{ z: string; x: string; y: string }> }): Promise<Response> {
  const { z: zs, x: xs, y: ys } = await ctx.params;
  const [z, x, y] = [zs, xs, ys.replace(/\.json$/, '')].map((s) => (/^\d{1,7}$/.test(s) ? Number(s) : Number.NaN));
  if (z !== NEAR_ZOOM || !validTile(z, x, y)) return notFound('Only zoom-12 tiles are served here.');
  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);
  try {
    // A member's photo is of one of these: their own titles tell apart works that share a headline (C15).
    const works = await nearTile(x, y, { titles: postsLive() });
    // Private: a shared cache would hand it past the own-pages check. Approved citizen pins appear here at once.
    return json({ z, x, y, works }, { cache: 'private, max-age=120' });
  } catch (error) {
    console.warn('[near]', z, x, y, error instanceof Error ? error.message : error);
    return new Response(null, { status: 503, headers: { 'retry-after': '30', 'cache-control': 'no-store' } });
  }
}
