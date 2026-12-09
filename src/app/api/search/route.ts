// Instant search for the overlay on the map (src/components/search/SearchOverlay.tsx), and the
// /search page's data as JSON. Read-only. Not the public API (/api/v1/search, the open-data
// session's): its shape follows the UI.
//
//   GET /api/search?q=kapasia%20ro            the word being typed is a prefix (default)
//   GET /api/search?q=kapasia+road&mode=page&page=2

import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { badRequest, clientIp, ipKey, json, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { MAX_WORK_PAGES, search } from '@/lib/search/server';

export const dynamic = 'force-dynamic';

/**
 * Every keystroke is a request, and many phones share one address behind a carrier's NAT: a person
 * typing twenty searches of fifteen letters makes 300 requests. Generous, but it still stops a
 * script from walking the database through this door.
 */
const LIMIT = { bucket: 'search:ip', limit: 1800, windowSec: 600 };

const querySchema = z.object({
  q: z.string().max(400),
  mode: z.enum(['instant', 'page']).default('instant'),
  page: z.coerce.number().int().min(1).max(MAX_WORK_PAGES).default(1),
});

export async function GET(request: NextRequest): Promise<Response> {
  const params = request.nextUrl.searchParams;
  const parsed = querySchema.safeParse({
    q: params.get('q') ?? undefined,
    mode: params.get('mode') ?? undefined,
    page: params.get('page') ?? undefined,
  });
  if (!parsed.success) return badRequest('Not a search query.', { issues: parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })) });

  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);

  const started = performance.now();
  const results = await search(parsed.data.q, { partial: parsed.data.mode === 'instant', page: parsed.data.page });
  const ms = performance.now() - started;
  // Private: while the preview gate is on, a shared cache must not hand results to people without the key.
  return json(results, { cache: 'private, max-age=60', headers: { 'server-timing': `search;dur=${ms.toFixed(1)}` } });
}
