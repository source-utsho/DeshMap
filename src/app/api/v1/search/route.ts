// GET /api/v1/search?q=…[&limit=…≤20] — places (any spelling, Bangla or English), works (title
// words, tender number, package number), firms and offices. A record id or an e-GP tender number
// fills `exact` with the work it names.

import type { NextRequest } from 'next/server';
import { search } from '@/lib/data';
import { badRequest } from '@/lib/http';
import { api, ok, preflight } from '../_lib/http';
import { parseLimit } from '../_lib/query';
import { searchJson } from '../_lib/shapes';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

export async function GET(request: NextRequest): Promise<Response> {
  return api(request, async ({ url, origin }) => {
    const q = (url.searchParams.get('q') ?? '').trim();
    if (q.length < 2 || q.length > 100) return badRequest('q must be 2 to 100 characters.');
    const limit = parseLimit(url.searchParams, 8, 20);
    if (!limit.ok) return badRequest(limit.detail);
    return ok(searchJson(await search(q, { limit: limit.value }), origin));
  });
}
