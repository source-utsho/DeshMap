// GET /api/findit?places=UN-1,UN-2 — the "Find it" list (docs/DESIGN.md "Capture and Find it"):
// per union or pourashava, the works going on now with no pin or line that are not purchases (the
// live map chip's number), open tenders first. The phone chooses the places from its own outline
// files and the place tiles; the request carries place ids only, never a position.

import type { NextRequest } from 'next/server';
import { findItWorks } from '@/lib/data/capture';
import { badRequest, clientIp, ipKey, json, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { isPlaceId } from '@/lib/ids';

export const dynamic = 'force-dynamic';

const LIMIT = { bucket: 'findit:ip', limit: 300, windowSec: 600 };
/** The place the phone is in and its nearest neighbours. */
const MAX_PLACES = 4;

export async function GET(request: NextRequest): Promise<Response> {
  const ids = (request.nextUrl.searchParams.get('places') ?? '').split(',').filter(Boolean);
  if (!ids.length || ids.length > MAX_PLACES || !ids.every(isPlaceId) || new Set(ids).size !== ids.length) return badRequest('places: 1 to 4 place ids.');
  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);
  const places = await findItWorks(ids);
  return json({ places }, { cache: 'private, max-age=60' });
}
