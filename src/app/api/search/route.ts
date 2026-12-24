// Instant search for the overlay on the map (src/components/search/SearchOverlay.tsx), and the
// /search page's data as JSON. Read-only, for DeshMap's own pages only (src/proxy.ts, card ND1);
// its shape follows the UI.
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
 * Every keystroke is a request (fewer: the overlay waits for a pause in typing and remembers what
 * it asked), so a person typing twenty searches of fifteen letters makes at most 300. 600 is twice
 * that; it was 1,800 before card ND1. Many phones share one address behind a carrier's NAT, which
 * is why it is not lower.
 */
const LIMIT = { bucket: 'search:ip', limit: 600, windowSec: 600 };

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
