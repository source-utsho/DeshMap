// The outline of one place as GeoJSON, for the selected place's 2px accent line (docs/DESIGN.md
// "The map"). The selection can be of another tier than the zoom shades (a district selected while
// its upazilas are shown), so it cannot come from the place tiles.

import type { NextRequest } from 'next/server';
import { sql } from '@/lib/db';
import { clientIp, ipKey, json, notFound, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { parsePlaceRef } from '@/lib/ids';

export const dynamic = 'force-dynamic';

/** One outline per place a person selects: 300 in ten minutes is a new place every two seconds. */
const LIMIT = { bucket: 'outline:ip', limit: 300, windowSec: 600 };

export async function GET(request: NextRequest, ctx: { params: Promise<{ placeId: string }> }): Promise<Response> {
  const { placeId } = await ctx.params;
  const ref = parsePlaceRef(placeId);
  if (!ref || !('placeId' in ref)) return notFound('No such place.');

  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);

  // About 55 m detail (`geom_z9`) for anything a person zooms into; a division or the country is
  // seen from afar, where 440 m (`geom_z6`) is less than a pixel.
  const [row] = await sql<{ g: string | null }[]>`
    select st_asgeojson(case when tier in ('national', 'division') then geom_z6 else geom_z9 end, 5) as g
      from pub.place where place_id = ${ref.placeId}`;
  if (!row) return notFound('No such place.');
  const feature = { type: 'Feature', properties: { id: ref.placeId }, geometry: row.g ? JSON.parse(row.g) : null };
  // Private: a shared cache would hand it past the own-pages check (card ND1).
  return json(feature, { cache: 'private, max-age=3600' });
}
