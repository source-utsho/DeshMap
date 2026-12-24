// GET /api/roads/12/<x>/<y> — every LGED road line in one zoom-12 tile (about 10 km), and per road the
// works whose title names it while the gate road_named is on, and its approved open reports (src/lib/data/capture.ts roadTile,
// docs/LOCATE.md method 9). The capture flow snaps the phone's position to a road on the phone
// (src/components/capture/road-snap.ts): like /api/near, the request names a 10 km square, never a
// position, and callers ask for the same 3×3 block around the phone's own tile. A route of its own,
// not part of /api/near, so a failure here cannot break the near list. Only zoom 12 is served.

import type { NextRequest } from 'next/server';
import { NEAR_ZOOM, roadNamedOpen, roadsCacheControl, roadTile } from '@/lib/data/capture';
import { clientIp, ipKey, json, notFound, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { validTile } from '@/lib/map/tiers';

export const dynamic = 'force-dynamic';

// Nine tiles a photo, asked again only when the phone moves 10 km: 180 is twenty in ten minutes,
// the same as /api/near (card ND1; it was 300).
const LIMIT = { bucket: 'roads:ip', limit: 180, windowSec: 600 };

export async function GET(request: NextRequest, ctx: { params: Promise<{ z: string; x: string; y: string }> }): Promise<Response> {
  const { z: zs, x: xs, y: ys } = await ctx.params;
  const [z, x, y] = [zs, xs, ys.replace(/\.json$/, '')].map((s) => (/^\d{1,7}$/.test(s) ? Number(s) : Number.NaN));
  if (z !== NEAR_ZOOM || !validTile(z, x, y)) return notFound('Only zoom-12 tiles are served here.');
  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);
  try {
    // The gate is read once, here: the links sent and how long they may be kept go together.
    const open = await roadNamedOpen();
    const roads = await roadTile(x, y, { links: open });
    const changing = open || roads.some((r) => r.reportsTotal > 0);
    return json({ z, x, y, roads }, { cache: roadsCacheControl(changing) });
  } catch (error) {
    console.warn('[roads]', z, x, y, error instanceof Error ? error.message : error);
    return new Response(null, { status: 503, headers: { 'retry-after': '30', 'cache-control': 'no-store' } });
  }
}
