// The basemap's tiles, from the tile server (`pmtiles serve`, the deshmap-tiles service) on the
// site's own origin. A rewrite in next.config.ts passed them through untouched, so they had none of
// the site's headers: no Cache-Control (a browser asked again for every tile on every visit), no
// nosniff, no x-robots-tag during the preview (review round 4). Here they get them.
//
// Tiles leave unpacked, about 35% larger than the tile server's gzip (review round 5). Both ways
// round it were tried and refused: a route handler cannot send its own content-encoding (Next
// drops it: FORBIDDEN_HEADERS in next/dist/server/send-response.js; the gzip bytes then arrived
// as a broken tile), and passing tiles on in the gate (src/proxy.ts) keeps the gzip but puts this
// year-long Cache-Control on the 500 Next answers while the tile server restarts, which Chromium
// then kept and served for that tile (seen). Compression is the front's job (docs/ARCHITECTURE.md).

import type { NextRequest } from 'next/server';
import { basemapCacheControl, basemapUpstreamPath } from '@/lib/map/basemap-proxy';

export const dynamic = 'force-dynamic';

const UPSTREAM = (process.env.DESHMAP_TILES_UPSTREAM || 'http://127.0.0.1:3221').replace(/\/+$/, '');

export async function GET(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await ctx.params;
  const upstreamPath = basemapUpstreamPath(path);
  if (!upstreamPath) return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

  let upstream: Response;
  try {
    // fetch undoes the tile server's gzip; Next would drop a route's own content-encoding anyway,
    // and the site's front (Cloudflare) compresses application/x-protobuf (see /api/tiles).
    upstream = await fetch(`${UPSTREAM}${upstreamPath}`, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  } catch {
    return new Response(null, { status: 503, headers: { 'retry-after': '30', 'cache-control': 'no-store' } });
  }
  const cacheControl = basemapCacheControl(upstream.status, process.env.DESHMAP_PREVIEW_KEY);
  const headers = new Headers({ 'cache-control': cacheControl });
  const etag = upstream.headers.get('etag');
  if (etag) headers.set('etag', etag);
  if (upstream.status === 200 && etag && request.headers.get('if-none-match') === etag) {
    await upstream.body?.cancel();
    return new Response(null, { status: 304, headers });
  }
  if (upstream.status === 200) {
    headers.set('content-type', 'application/x-protobuf');
    return new Response(upstream.body, { status: 200, headers });
  }
  await upstream.body?.cancel();
  // 204: no tile there (sea, outside the extract); anything else is the tile server's trouble.
  return new Response(null, { status: upstream.status === 204 ? 204 : upstream.status === 404 ? 404 : 502, headers });
}
