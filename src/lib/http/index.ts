// Small pieces every route handler needs: JSON and problem responses, the same-origin check for
// requests that change something, the own-pages check for reads (src/proxy.ts), the visitor's IP behind Cloudflare, and reading a JSON body
// safely. The rate limiter is in ./rate-limit.ts (it needs the database).
//
// Pure functions over Web Request/Headers, so they run in route handlers, server actions and tests.

import type { z } from 'zod';

/* ───────────── responses ───────────── */

export interface JsonOptions {
  status?: number;
  headers?: HeadersInit;
  /**
   * Cache-Control. Default "no-store": nothing is cached unless the route says so. Data says
   * "private, max-age=…": never "public", or a shared cache would hand it past the own-pages check.
   */
  cache?: string;
}

export function json(data: unknown, options: JsonOptions = {}): Response {
  const headers = new Headers(options.headers);
  if (!headers.has('cache-control')) headers.set('cache-control', options.cache ?? 'no-store');
  return Response.json(data, { status: options.status ?? 200, headers });
}

/** RFC 9457 "problem details": `{ type, title, status, detail }` as application/problem+json. */
export interface Problem {
  /** A short code a client can switch on: "not_found", "rate_limited", "bad_request" … */
  type: string;
  title: string;
  status: number;
  detail?: string;
  [extra: string]: unknown;
}

export function problem(status: number, type: string, title: string, detail?: string, extra: Record<string, unknown> = {}, headers?: HeadersInit): Response {
  const body: Problem = { type, title, status, ...(detail ? { detail } : {}), ...extra };
  const h = new Headers(headers);
  h.set('content-type', 'application/problem+json; charset=utf-8');
  h.set('cache-control', 'no-store');
  return new Response(JSON.stringify(body), { status, headers: h });
}

export const badRequest = (detail?: string, extra?: Record<string, unknown>) => problem(400, 'bad_request', 'Bad request', detail, extra);
export const forbidden = (detail?: string) => problem(403, 'forbidden', 'Forbidden', detail);
export const notFound = (detail?: string) => problem(404, 'not_found', 'Not found', detail);
export const payloadTooLarge = (detail?: string) => problem(413, 'payload_too_large', 'Payload too large', detail);
export const methodNotAllowed = (allow: string[]) => problem(405, 'method_not_allowed', 'Method not allowed', undefined, {}, { allow: allow.join(', ') });

export function tooManyRequests(retryAfterSec: number): Response {
  const wait = Math.max(1, Math.ceil(retryAfterSec));
  return problem(429, 'rate_limited', 'Too many requests', `Try again in ${wait} s.`, { retryAfter: wait }, { 'retry-after': String(wait) });
}

/* ───────────── same origin ───────────── */

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** The site's own origin: DESHMAP_ORIGIN when set (production), else the host the request came to. */
export function siteOrigin(request: Request, configured = process.env.DESHMAP_ORIGIN): string {
  if (configured) return new URL(configured).origin;
  const url = new URL(request.url);
  const host = request.headers.get('x-forwarded-host')?.split(',')[0].trim() || request.headers.get('host') || url.host;
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim() || url.protocol.replace(':', '');
  return `${proto}://${host}`;
}

/**
 * True when a request that changes something comes from DeshMap's own pages. Browsers send
 * `Origin` on every cross-site and every non-GET request; where it is missing, `Sec-Fetch-Site` says
 * whether the page was ours. A request with neither (curl, a server) is refused: state-changing
 * endpoints are for the site's own pages. Reads are checked by isOwnPageRequest.
 */
export function isSameOrigin(request: Request, configured = process.env.DESHMAP_ORIGIN): boolean {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return true;
  const origin = request.headers.get('origin');
  if (origin && origin !== 'null') return origin === siteOrigin(request, configured);
  const site = request.headers.get('sec-fetch-site');
  return site === 'same-origin';
}

/** `const refused = requireSameOrigin(request); if (refused) return refused;` */
export function requireSameOrigin(request: Request): Response | null {
  return isSameOrigin(request) ? null : forbidden('This request must come from the DeshMap site.');
}

/* ───────────── reads only for DeshMap's own pages (card ND1) ───────────── */

/**
 * True when a read comes from one of DeshMap's own pages (or its service worker). Owner, 24 Dec
 * 2026: nobody may collect the data from DeshMap; the map shows works one place or one record at
 * a time, to people using it. Browsers send `Sec-Fetch-Site` on every fetch to an https (or local)
 * address, and only a fetch made by this site's own pages says `same-origin`; an address typed into
 * the bar says `none`, another site `cross-site` or `same-site`. Where the header is missing (a
 * browser too old to send it), `Origin`, else `Referer` (the site sends it within itself:
 * Referrer-Policy strict-origin-when-cross-origin), must be the site's own origin. A call with
 * none of them (curl, a script) is refused.
 *
 * Every header here can be forged by a script that knows to: this keeps casual scrapers, other
 * sites and copy-paste API users out, and the rate limits slow the rest. Bot rules at Cloudflare
 * are the next layer (docs/handoff/64-no-data-giveaway.md).
 */
export function isOwnPageRequest(request: Request, configured = process.env.DESHMAP_ORIGIN): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const own = siteOrigin(request, configured);
  const origin = request.headers.get('origin');
  if (origin && origin !== 'null') return origin === own;
  const referer = request.headers.get('referer');
  if (!referer) return false;
  try {
    return new URL(referer).origin === own;
  } catch {
    return false;
  }
}

/**
 * The /api/ paths any caller may read: the uptime check, and the share card (a picture of one
 * record, fetched by chat apps and social sites to show a shared link; they send none of the
 * headers above).
 */
const OPEN_API = /^\/api\/(?:health$|card\/)/;

/**
 * A path read the loosest way a router might read it, so the own-page lock cannot be stepped round
 * with "/%61pi/feed", "/api/%66eed", "//api/feed" or "/API/feed" (review of card ND1; Next 16 sends
 * none of these to the API today, but a later release or a proxy in front might). Each segment is
 * decoded where it can be, runs of slashes become one, letters go to lower case. `clean` is false
 * when a segment is not UTF-8 or the path holds an escaped "/" or "\", which nothing of ours sends.
 */
export function readPath(pathname: string): { path: string; clean: boolean } {
  let clean = !/%(?:2f|5c)/i.test(pathname);
  const segments = pathname.split('/').map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      clean = false;
      return segment;
    }
  });
  return { path: segments.join('/').replace(/\/{2,}/g, '/').toLowerCase(), clean };
}

function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/');
}

/** True for an address only DeshMap's own pages may read: everything under /api/ but OPEN_API. */
export function isOwnPagesOnlyPath(pathname: string): boolean {
  const { path } = readPath(pathname);
  return isApiPath(path) && !OPEN_API.test(path);
}

/** True for an /api/ address that holds a broken escape or an escaped slash: refused (403) for every caller, the open ones too. */
export function isRefusedApiPath(pathname: string): boolean {
  const { path, clean } = readPath(pathname);
  return !clean && isApiPath(path);
}

/** `const refused = requireOwnPage(request); if (refused) return refused;` */
export function requireOwnPage(request: Request): Response | null {
  return isOwnPageRequest(request) ? null : forbidden('This address answers DeshMap’s own pages only.');
}

/* ───────────── the visitor's IP ───────────── */

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const IPV6 = /^[0-9a-f:.]{2,45}$/i;

function cleanIp(value: string | null | undefined): string | null {
  if (!value) return null;
  let ip = value.trim();
  if (ip.startsWith('[') && ip.includes(']')) ip = ip.slice(1, ip.indexOf(']'));
  if (ip.toLowerCase().startsWith('::ffff:') && IPV4.test(ip.slice(7))) ip = ip.slice(7);
  if (IPV4.test(ip)) return ip;
  if (ip.includes(':') && IPV6.test(ip)) return ip.toLowerCase();
  return null;
}

/**
 * The visitor's address. The app listens only on 127.0.0.1 behind Cloudflare's tunnel or a local
 * proxy, so these headers were set by them, not by the visitor: `CF-Connecting-IP` (Cloudflare),
 * else `X-Real-IP`, else the first `X-Forwarded-For` entry. "unknown" when none is usable — such
 * requests then share one rate-limit bucket, which is the safe direction.
 */
export function clientIp(headers: Headers): string {
  return (
    cleanIp(headers.get('cf-connecting-ip')) ??
    cleanIp(headers.get('x-real-ip')) ??
    cleanIp(headers.get('x-forwarded-for')?.split(',')[0]) ??
    'unknown'
  );
}

/** Expands "2001:db8::1" to its eight groups, for cutting off the /64. Null when it is not IPv6. */
function ipv6Groups(ip: string): string[] | null {
  const [head, tail = ''] = ip.split('::');
  if (ip.split('::').length > 2) return null;
  const h = head ? head.split(':') : [];
  const tl = ip.includes('::') ? (tail ? tail.split(':') : []) : [];
  if (tl.some((g) => g.includes('.')) || h.some((g) => g.includes('.'))) return null;
  const missing = 8 - h.length - tl.length;
  if ((ip.includes('::') && missing < 1) || (!ip.includes('::') && h.length !== 8)) return null;
  return [...h, ...Array<string>(ip.includes('::') ? missing : 0).fill('0'), ...tl].map((g) => g.padStart(4, '0'));
}

/**
 * The part of an address that names one subscriber: the whole IPv4 address, or the /64 of an IPv6
 * address (a phone gets a whole /64 and can change the rest at will).
 */
export function ipKey(ip: string): string {
  if (ip.includes(':')) {
    const groups = ipv6Groups(ip);
    return groups ? `${groups.slice(0, 4).join(':')}::/64` : ip;
  }
  return ip;
}

/* ───────────── reading a JSON body ───────────── */

export type BodyResult<T> = { ok: true; data: T } | { ok: false; response: Response };

/**
 * Reads and validates a JSON body: refuses anything over `maxBytes` (default 16 KB) before parsing,
 * anything that is not JSON, and anything the schema rejects (400 with the zod issues).
 */
export async function readJson<S extends z.ZodType>(request: Request, schema: S, maxBytes = 16_384): Promise<BodyResult<z.infer<S>>> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > maxBytes) return { ok: false, response: payloadTooLarge(`At most ${maxBytes} bytes.`) };
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) return { ok: false, response: payloadTooLarge(`At most ${maxBytes} bytes.`) };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, response: badRequest('The body is not JSON.') };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, response: badRequest('The body does not have the expected shape.', { issues: parsed.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })) }) };
  }
  return { ok: true, data: parsed.data };
}
