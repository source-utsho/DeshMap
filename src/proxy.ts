// The request gate. Runs before every request (Next.js "Proxy", the former middleware):
//   1. the preview key — while DESHMAP_PREVIEW_KEY is set, 404 for everyone without the key cookie;
//   2. ?lang= — remembers the language and renders this very response in it;
//   3. the Content-Security-Policy with its per-request nonce, for pages;
//   4. an address whose escapes are not UTF-8: the not-found page (404) for a page, 403 for the API
//      (an escaped "/" there too);
//   5. a read of /api/ (all but the uptime check and the share card, under any spelling: "/%61pi/",
//      "/API/") that does not come from DeshMap's own pages: 403 (card ND1, src/lib/http);
//   6. a POST to anything but /api/ (a server action, on any path) from another site: 403; one
//      whose body Next could not decode: 400, or 413 over the action limit.

import { NextResponse, type NextRequest } from 'next/server';
import { LANG_COOKIE, LANG_HEADER, parseLang } from '@/lib/i18n/lang';
import { buildCsp } from '@/lib/security/csp';
import { isOwnPageRequest, isOwnPagesOnlyPath, isRefusedApiPath, isSameOrigin, problem } from '@/lib/http';
import {
  actionPostProblem,
  BAD_ADDRESS_PATH,
  decideGate,
  httpsTarget,
  PREVIEW_COOKIE,
  PREVIEW_COOKIE_MAX_AGE,
  privateStaticCacheControl,
  tidyPath,
  undecodablePath,
} from '@/lib/security/gate';

const YEAR = 60 * 60 * 24 * 365;

/** Requests for files and data need neither a nonce nor a language. */
function isDocumentRequest(pathname: string): boolean {
  if (pathname.startsWith('/_next/') || pathname.startsWith('/api/') || pathname.startsWith('/basemap/')) return false;
  return !/\.[a-z0-9]{2,5}$/i.test(pathname);
}

function isHttps(request: NextRequest): boolean {
  return request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const previewKey = process.env.DESHMAP_PREVIEW_KEY;

  // Before anything else: over http the key cookie would be dropped by the browser.
  const secureTarget = httpsTarget(request.headers.get('cf-visitor'), process.env.DESHMAP_ORIGIN, pathname, search);
  if (secureTarget) {
    const response = NextResponse.redirect(secureTarget, 308);
    response.headers.set('cache-control', 'no-store');
    if (previewKey) response.headers.set('x-robots-tag', 'noindex, nofollow');
    return response;
  }

  const gate = decideGate({ key: previewKey, pathname, search, cookie: request.cookies.get(PREVIEW_COOKIE)?.value });
  if (gate.action === 'deny') {
    // Indistinguishable from a site that does not exist.
    return new NextResponse('Not found', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' },
    });
  }
  if (gate.action === 'grant') {
    const target = request.nextUrl.clone();
    target.search = gate.search;
    const response = NextResponse.redirect(target, 303);
    response.cookies.set(PREVIEW_COOKIE, gate.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps(request),
      path: '/',
      maxAge: PREVIEW_COOKIE_MAX_AGE,
    });
    response.headers.set('cache-control', 'no-store');
    response.headers.set('x-robots-tag', 'noindex, nofollow');
    return response;
  }

  // Only now, past the gate: "/w/C-1/" → "/w/C-1" (next.config.ts skipTrailingSlashRedirect).
  const tidy = tidyPath(pathname);
  if (tidy) {
    // A plain URL: NextURL keeps the slash it was parsed with, which made this redirect to itself.
    const redirect = NextResponse.redirect(new URL(`${tidy}${search}`, request.url), 308);
    if (previewKey) redirect.headers.set('x-robots-tag', 'noindex, nofollow');
    return redirect;
  }

  // An API address no page of ours sends: a broken escape, or an escaped "/" that could be read as
  // a path a check below never saw (review of card ND1). Refused before anything else reads it.
  if (isRefusedApiPath(pathname)) {
    const refused = problem(403, 'forbidden', 'Forbidden', 'This address answers DeshMap’s own pages only.');
    const response = new NextResponse(refused.body, { status: refused.status, headers: refused.headers });
    if (previewKey) response.headers.set('x-robots-tag', 'noindex, nofollow');
    return response;
  }

  // A broken escape ("/place/%E0%A4", a Bangla link cut short): Next would fail decoding it
  // after the gate and answer a bare 500 (review round 4).
  const undecodable = undecodablePath(pathname);
  if (undecodable && !isDocumentRequest(pathname)) {
    const bad = new Response('Bad request', { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
    const response = new NextResponse(bad.body, { status: bad.status, headers: bad.headers });
    if (previewKey) response.headers.set('x-robots-tag', 'noindex, nofollow');
    return response;
  }

  // The data is for people using the site, one place or one record at a time; nobody may collect it
  // (owner, 24 Dec 2026). Reads only: every write route checks its own origin (requireSameOrigin).
  const method = request.method.toUpperCase();
  if ((method === 'GET' || method === 'HEAD' || method === 'OPTIONS') && isOwnPagesOnlyPath(pathname) && !isOwnPageRequest(request)) {
    const refused = problem(403, 'forbidden', 'Forbidden', 'This address answers DeshMap’s own pages only.');
    const response = new NextResponse(refused.body, { status: refused.status, headers: refused.headers });
    if (previewKey) response.headers.set('x-robots-tag', 'noindex, nofollow');
    return response;
  }

  // A server action posted from another site: Next refuses to run it, but answers a bare 500 and
  // logs a stack trace each time, so anyone could fill the log and trip error alerts (review round
  // 5). Any path but the API takes one, "/w/x.html" and "/x.js" too (round 6), so every such POST
  // is checked here, before Next reads it; and a body Next would fail to decode, even with the
  // site's own Origin (a script can send it), gets 400 or 413 instead of Next's 500 (round 6).
  if (request.method === 'POST' && !pathname.startsWith('/api/')) {
    const status = !isSameOrigin(request) ? 403 : await actionPostProblem(request);
    if (status) {
      const words = { 403: 'Forbidden', 400: 'Bad request', 413: 'Payload too large' }[status];
      const response = new NextResponse(words, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
      if (previewKey) response.headers.set('x-robots-tag', 'noindex, nofollow');
      return response;
    }
  }

  let response: NextResponse;
  if (isDocumentRequest(pathname)) {
    const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
    const csp = buildCsp({ nonce, dev: process.env.NODE_ENV === 'development' });
    const headers = new Headers(request.headers);
    // Next.js reads the nonce out of this request header and puts it on its own scripts.
    headers.set('content-security-policy', csp);
    headers.delete(LANG_HEADER);

    const lang = parseLang(request.nextUrl.searchParams.get('lang'));
    if (lang) headers.set(LANG_HEADER, lang);

    response = undecodable
      ? NextResponse.rewrite(new URL(BAD_ADDRESS_PATH, request.url), { request: { headers } })
      : NextResponse.next({ request: { headers } });
    response.headers.set('content-security-policy', csp);
    if (lang) {
      response.cookies.set(LANG_COOKIE, lang, { sameSite: 'lax', secure: isHttps(request), path: '/', maxAge: YEAR });
    }
  } else {
    response = NextResponse.next();
  }

  // A private preview must not end up in a search index.
  if (previewKey) response.headers.set('x-robots-tag', 'noindex, nofollow');
  const staticCache = privateStaticCacheControl(previewKey, pathname);
  if (staticCache) response.headers.set('cache-control', staticCache);
  return response;
}

export const config = {
  // Everything: the gate has to cover static files and tiles as well as pages.
  matcher: '/:path*',
};
