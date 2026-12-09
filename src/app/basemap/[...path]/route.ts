// The basemap's tiles, from the tile server (`pmtiles serve`, the deshmap-tiles service) on the
// site's own origin. A rewrite in next.config.ts passed them through untouched, so they had none of
// the site's headers: no Cache-Control (a browser asked again for every tile on every visit), no
// nosniff, no x-robots-tag during the preview (review round 4). Here they get them.
//
// The tile server keeps its tiles gzipped and always sends them so. fetch() undid that and `next
// start` does not compress application/x-protobuf, so tiles left the site 35% larger whenever
// nothing in front compressed them (review round 5). The gzip bytes are passed through as they
// are (node:http: undici's fetch always decompresses), and unpacked only for a client that does
// not take gzip.

import { get } from 'node:http';
import { gunzipSync } from 'node:zlib';
import type { NextRequest } from 'next/server';
import { acceptsGzip, basemapCacheControl, basemapUpstreamPath } from '@/lib/map/basemap-proxy';

export const dynamic = 'force-dynamic';

const UPSTREAM = (process.env.DESHMAP_TILES_UPSTREAM || 'http://127.0.0.1:3221').replace(/\/+$/, '');

interface Upstream {
  status: number;
  etag: string | null;
  gzip: boolean;
  body: Buffer;
}

function fetchRaw(url: string): Promise<Upstream> {
  return new Promise((resolve, reject) => {
    const req = get(url, { headers: { 'accept-encoding': 'gzip' }, timeout: 10_000 }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () =>
        resolve({
          status: res.statusCode ?? 502,
          etag: typeof res.headers.etag === 'string' ? res.headers.etag : null,
          gzip: /\bgzip\b/i.test(String(res.headers['content-encoding'] ?? '')),
          body: Buffer.concat(chunks),
        }),
      );
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

export async function GET(request: NextRequest, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const { path } = await ctx.params;
  const upstreamPath = basemapUpstreamPath(path);
  if (!upstreamPath) return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

  let upstream: Upstream;
  try {
    upstream = await fetchRaw(`${UPSTREAM}${upstreamPath}`);
  } catch {
    return new Response(null, { status: 503, headers: { 'retry-after': '30', 'cache-control': 'no-store' } });
  }
  const cacheControl = basemapCacheControl(upstream.status, process.env.DESHMAP_PREVIEW_KEY);
  // The body depends on Accept-Encoding: a cache must keep the two apart.
  const headers = new Headers({ 'cache-control': cacheControl, vary: 'accept-encoding' });
  if (upstream.etag) headers.set('etag', upstream.etag);
  if (upstream.status === 200 && upstream.etag && request.headers.get('if-none-match') === upstream.etag) {
    return new Response(null, { status: 304, headers });
  }
  if (upstream.status === 200) {
    headers.set('content-type', 'application/x-protobuf');
    let body = upstream.body;
    if (upstream.gzip && acceptsGzip(request.headers.get('accept-encoding'))) headers.set('content-encoding', 'gzip');
    else if (upstream.gzip) body = gunzipSync(body);
    headers.set('content-length', String(body.length));
    return new Response(new Uint8Array(body), { status: 200, headers });
  }
  // 204: no tile there (sea, outside the extract); anything else is the tile server's trouble.
  return new Response(null, { status: upstream.status === 204 ? 204 : upstream.status === 404 ? 404 : 502, headers });
}
