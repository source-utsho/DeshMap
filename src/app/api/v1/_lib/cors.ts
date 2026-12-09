// The HTTP rules of /api/v1 that need no database: CORS, cache rules, preflight, the Link header,
// and telling a rebuild from a failure. Tests: cors.test.ts.

/** One bucket for the whole API: 600 requests per 10 minutes per visitor (an IPv4 address or an IPv6 /64). */
export const API_RATE = { bucket: 'api:ip', limit: 600, windowSec: 600 } as const;

/** Anyone's page may read the API: it is public data, and it never uses cookies. */
export function corsHeaders(): Record<string, string> {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, HEAD, OPTIONS',
    'access-control-allow-headers': 'Accept, Content-Type, Range',
    'access-control-expose-headers': 'Link, RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset, Retry-After, X-Data-Built-At',
    'access-control-max-age': '86400',
  };
}

/**
 * Cache-Control for an answer. Public data may be kept by shared caches — except while the preview
 * key is set: then the site is private and a shared cache must not hand it to people without the key.
 */
export function cachePolicy(previewKey: string | undefined = process.env.DESHMAP_PREVIEW_KEY): string {
  return previewKey ? 'private, max-age=60' : 'public, max-age=300, stale-while-revalidate=600';
}

/** The answer to a CORS preflight. */
export function preflight(): Response {
  return new Response(null, { status: 204, headers: { ...corsHeaders(), 'cache-control': 'public, max-age=86400' } });
}

/** Postgres "relation … does not exist": the nightly rebuild is swapping `pub` this very moment. */
export function isRebuildError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '42P01';
}

/** RFC 8288 Link header for the next page. */
export function linkNext(next: string | null): Record<string, string> {
  return next ? { link: `<${next}>; rel="next"` } : {};
}

/** The rate-limit headers (IETF RateLimit fields) for a window that resets at `resetAt`. */
export function rateHeaders(remaining: number, resetAt: Date, now: Date = new Date()): Record<string, string> {
  return {
    'ratelimit-limit': String(API_RATE.limit),
    'ratelimit-remaining': String(Math.max(0, remaining)),
    'ratelimit-reset': String(Math.max(0, Math.ceil((resetAt.getTime() - now.getTime()) / 1000))),
  };
}
