// The stories pane's first view (docs/DESIGN.md "Stories"): the feed of the place on the map, the
// same sections in the same order as the sheet (getPlaceFeed, src/lib/data/works.ts), a few more
// cards per section than the sheet shows. More of a section comes from /api/feed (its cursor), the
// whole country's five pages deep at most (src/lib/data/cursor-seal.ts, card ND1). Read-only, for
// DeshMap's own pages only (src/proxy.ts).
//
//   GET /api/stories?place=<id>&stage=…&type=…&fy=…&min=…&max=   (no place = the whole country)

import type { NextRequest } from 'next/server';
import { getPlaceFeed } from '@/lib/data';
import { clientIp, ipKey, json, notFound, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { parseHomeParams } from '@/lib/map/home-url';

export const dynamic = 'force-dynamic';

/** The feed's own bucket (200, /api/feed says why): a person opening the pane is a person scrolling the feed. */
const LIMIT = { bucket: 'feed:ip', limit: 200, windowSec: 600 };
/** Cards per section in the first view; the rest loads as the list is scrolled. */
const FIRST = 8;

export async function GET(request: NextRequest): Promise<Response> {
  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);
  const state = parseHomeParams(request.nextUrl.searchParams);
  const feed = await getPlaceFeed(state.place ?? 'BD', { filters: state.filters, limit: FIRST });
  if (!feed) return notFound('No such place.');
  // Private: a shared cache would hand it past the own-pages check.
  return json(feed, { cache: 'private, max-age=60' });
}
