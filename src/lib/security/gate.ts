// The preview gate (docs/SPEC.md "Routes"): while DESHMAP_PREVIEW_KEY is set the site is private.
// Every path answers 404 unless the visitor carries the key cookie; opening any page with
// ?key=<key> sets the cookie. The decision is a pure function so it can be tested without a server.

import { createHash, timingSafeEqual } from 'node:crypto';

export const PREVIEW_COOKIE = 'dm_preview';
export const PREVIEW_PARAM = 'key';
export const PREVIEW_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

/** Paths that answer even without the key: uptime checks must not need a secret. */
const EXEMPT = new Set(['/api/health']);

/** What the cookie holds: a digest of the key, so the key itself is never stored in a browser. */
export function previewToken(key: string): string {
  return createHash('sha256').update(`deshmap-preview-v1:${key}`).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export type GateDecision =
  /** Let the request through. */
  | { action: 'allow' }
  /** Answer 404, as if nothing were here. */
  | { action: 'deny' }
  /** The right key was presented: set the cookie and redirect to the same address without it. */
  | { action: 'grant'; token: string; search: string };

export interface GateInput {
  /** DESHMAP_PREVIEW_KEY; empty or undefined means the site is public. */
  key: string | undefined;
  pathname: string;
  /** The query string, with or without the leading "?". */
  search: string;
  /** Value of the preview cookie, if the visitor sent one. */
  cookie: string | undefined;
}

export function decideGate({ key, pathname, search, cookie }: GateInput): GateDecision {
  if (!key) return { action: 'allow' };
  if (EXEMPT.has(pathname)) return { action: 'allow' };

  const token = previewToken(key);
  const params = new URLSearchParams(search);
  const presented = params.get(PREVIEW_PARAM);
  if (presented !== null) {
    if (!safeEqual(presented, key)) return { action: 'deny' };
    // The key must not stay in the address bar, the history or a shared link.
    params.delete(PREVIEW_PARAM);
    const rest = params.toString();
    return { action: 'grant', token, search: rest ? `?${rest}` : '' };
  }

  return cookie && safeEqual(cookie, token) ? { action: 'allow' } : { action: 'deny' };
}

/**
 * True while the site is the private preview: the same test as decideGate (a key that is not
 * empty). The preview sender of sign-up codes (src/lib/auth/send/screen.ts) works only then.
 */
export function previewGateOn(env: Record<string, string | undefined> = process.env): boolean {
  return !!env.DESHMAP_PREVIEW_KEY;
}

/**
 * The address without a trailing slash or doubled slashes ("/w/C-1/" → "/w/C-1", "//api/feed" →
 * "/api/feed"), or null when it is already so. Next.js made this redirect itself, before the gate
 * ran: a 308 without the security headers, telling anyone without the key that a Next.js site is
 * there (review round 2). With `skipTrailingSlashRedirect` the gate decides first, then redirects.
 */
export function tidyPath(pathname: string): string | null {
  if (pathname === '/') return null;
  const tidy = pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
  return tidy === pathname ? null : tidy;
}

/**
 * The cache rule for the build's own files (/_next/static) while the preview key keeps the site
 * private: Next sends them as `public, … immutable`, and a CDN that caches by extension (Cloudflare
 * caches .js, .css and .woff2 by default) would then hand them to anyone, past the gate (review
 * round 3). `private` keeps them in the browser only. Null: leave Next's header as it is.
 */
export function privateStaticCacheControl(previewKey: string | undefined, pathname: string): string | null {
  return previewKey && pathname.startsWith('/_next/static/') ? 'private, max-age=31536000, immutable' : null;
}

/**
 * True when a path segment holds a percent-escape that is not UTF-8 ("/place/%E0%A4", a Bangla
 * link cut short in an SMS; "/w/%C0%AF"). Next fails to decode such a path after the gate and
 * answers a bare 500 "Internal Server Error" without the site's headers (review round 4); the
 * gate answers it instead: the site's not-found page, or a problem+json 400 for the API.
 */
export function undecodablePath(pathname: string): boolean {
  if (!pathname.includes('%')) return false;
  try {
    for (const segment of pathname.split('/')) decodeURIComponent(segment);
    return false;
  } catch {
    return true;
  }
}

/** Where the gate sends a page address it cannot decode: no route matches it, so Next renders not-found.tsx with 404. */
export const BAD_ADDRESS_PATH = '/_dm-bad-address';

/* ───────────── server action bodies ───────────── */

/** Next's limit for a server action's body (next.config.ts sets none: the default 1 MB). */
export const ACTION_BODY_LIMIT = 1024 * 1024;

/**
 * Why a page POST that is a server action cannot be one, before Next reads it: 413 over the body
 * limit, 400 for a body Next cannot decode (JSON arguments that are not JSON, a multipart body
 * without its boundary or cut short, a type an action never has). Next itself answers these with
 * a bare 500 and a stack trace in the log (review round 6), so anyone could fill the log and trip
 * the error-rate alert with the site's own Origin header. Null: not an action, or a well-formed one.
 */
export async function actionPostProblem(request: Request): Promise<400 | 413 | null> {
  // (the boundary keeps its case: browsers write "----WebKitFormBoundaryAbC…")
  const header = request.headers.get('content-type') ?? '';
  const type = header.toLowerCase();
  const multipart = type.startsWith('multipart/form-data');
  const urlencoded = type.startsWith('application/x-www-form-urlencoded');
  if (!request.headers.has('next-action') && !multipart && !urlencoded) return null;
  if (Number(request.headers.get('content-length')) > ACTION_BODY_LIMIT) return 413;
  let body: ArrayBuffer;
  try {
    body = await request.clone().arrayBuffer();
  } catch {
    return 400;
  }
  if (body.byteLength > ACTION_BODY_LIMIT) return 413;
  if (urlencoded) return null;
  if (multipart) {
    if (!/;\s*boundary=/.test(type)) return 400;
    try {
      await new Request('http://action.invalid/', { method: 'POST', headers: { 'content-type': header }, body }).formData();
      return null;
    } catch {
      return 400;
    }
  }
  // A call made by the page's script: its arguments, as JSON text.
  if (!type.startsWith('text/plain')) return 400;
  try {
    JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
    return null;
  } catch {
    return 400;
  }
}

/**
 * Where to send a request that reached the site over plain http, or null. A browser drops a
 * Secure cookie set over http, so "http://…/?key=…" let the visitor in and then said "Not found"
 * on the very next page (10 Dec 2026): Cloudflare passes http through to the tunnel unchanged.
 * The visitor's scheme is read from Cloudflare's `cf-visitor` header ({"scheme":"http"}), not
 * x-forwarded-proto, which Next's own server sets to "http" for every local request (the deploy's
 * health check was redirected). Nothing moves unless the site's own address is https.
 */
export function httpsTarget(cfVisitor: string | null, origin: string | undefined, pathname: string, search: string): string | null {
  if (!cfVisitor || !/"scheme"\s*:\s*"http"/.test(cfVisitor)) return null;
  const base = (origin ?? '').replace(/\/+$/, '');
  if (!/^https:\/\/[^/]+$/.test(base)) return null;
  return `${base}${pathname}${search}`;
}
