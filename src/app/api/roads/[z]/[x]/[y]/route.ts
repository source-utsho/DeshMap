// GET /api/roads/12/<x>/<y> — every LGED road line in one zoom-12 tile (about 10 km), and per road the
// works whose title names it while the gate road_named is on (src/lib/data/capture.ts roadTile,
// docs/LOCATE.md method 9). The capture flow snaps the phone's position to a road on the phone
// (src/components/capture/road-snap.ts): like /api/near, the request names a 10 km square, never a
// position, and callers ask for the same 3×3 block around the phone's own tile. A route of its own,
// not part of /api/near, so a failure here cannot break the near list. Only zoom 12 is served.

import type { NextRequest } from 'next/server';
import { NEAR_ZOOM, roadTile } from '@/lib/data/capture';
import { clientIp, ipKey, json, notFound, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { validTile } from '@/lib/map/tiers';

export const dynamic = 'force-dynamic';

// Nine tiles a photo; a person photographing a road all afternoon stays well under this.
const LIMIT = { bucket: 'roads:ip', limit: 300, windowSec: 600 };

export async function GET(request: NextRequest, ctx: { params: Promise<{ z: string; x: string; y: string }> }): Promise<Response> {
  const { z: zs, x: xs, y: ys } = await ctx.params;
  const [z, x, y] = [zs, xs, ys.replace(/\.json$/, '')].map((s) => (/^\d{1,7}$/.test(s) ? Number(s) : Number.NaN));
  if (z !== NEAR_ZOOM || !validTile(z, x, y)) return notFound('Only zoom-12 tiles are served here.');
  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);
  try {
    const roads = await roadTile(x, y);
    // Roads and their links change only at the nightly build: an hour. Private while the preview gate is on.
    return json({ z, x, y, roads }, { cache: process.env.DESHMAP_PREVIEW_KEY ? 'private, max-age=3600' : 'public, max-age=3600' });
  } catch (error) {
    console.warn('[roads]', z, x, y, error instanceof Error ? error.message : error);
    return new Response(null, { status: 503, headers: { 'retry-after': '30', 'cache-control': 'no-store' } });
  }
}
