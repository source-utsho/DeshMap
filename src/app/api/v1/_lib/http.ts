// What every /api/v1 route shares (docs/SPEC.md §12, the guide is on /data): open CORS for reading,
// one rate limit per visitor, cache rules, RFC 9457 problems, and a 503 instead of a 500 while the
// nightly rebuild swaps `pub`. The rules themselves are in ./cors.ts.

import 'server-only';
import { pubBuiltAt } from '@/lib/data';
import { clientIp, ipKey, json, problem, siteOrigin, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { API_RATE, cachePolicy, corsHeaders, isRebuildError, rateHeaders } from './cors';
import { isoFromPg } from './query';

export { API_RATE, linkNext, preflight } from './cors';

export interface ApiContext {
  request: Request;
  url: URL;
  /** The site's origin, for the links in answers. */
  origin: string;
}

function withHeaders(response: Response, headers: Record<string, string>): Response {
  for (const [k, v] of Object.entries(headers)) response.headers.set(k, v);
  return response;
}

/**
 * Runs one API request: rate limit, the handler, and the headers every answer carries (CORS, the
 * limit, when the data was built). A failure is a problem response, never a stack trace.
 */
export async function api(request: Request, handler: (ctx: ApiContext) => Promise<Response>): Promise<Response> {
  const limit = await rateLimit({ ...API_RATE, key: ipKey(clientIp(request.headers)) });
  const limitHeaders = rateHeaders(limit.remaining, limit.resetAt);
  if (!limit.allowed) return withHeaders(tooManyRequests(limit.retryAfterSec), { ...corsHeaders(), ...limitHeaders });

  let response: Response;
  try {
    const url = new URL(request.url);
    response = await handler({ request, url, origin: siteOrigin(request) });
    const built = isoFromPg(await pubBuiltAt().catch(() => null));
    if (built) response.headers.set('x-data-built-at', built);
  } catch (error) {
    if (isRebuildError(error)) {
      response = problem(503, 'rebuilding', 'Data is being rebuilt', 'The nightly rebuild is replacing the data. Try again in a minute.', { retryAfter: 60 }, { 'retry-after': '60' });
    } else {
      console.error('[api/v1]', error);
      response = problem(500, 'server_error', 'Something went wrong', 'The request could not be answered. Try again later.');
    }
  }
  return withHeaders(response, { ...corsHeaders(), ...limitHeaders });
}

/** A successful JSON answer, cacheable as public data. */
export function ok(data: unknown, headers: Record<string, string> = {}): Response {
  return json(data, { cache: cachePolicy(), headers });
}
