// DeshMap's own vector tiles (docs/SPEC.md "Routes": /api/tiles/[layer]/[z]/[x]/[y]):
//   places  the shaded places of the zoom's tier, with their count chips
//   works   P1 pins and P2 road lines
//   cards   the camera view's works and union counts, JSON, at zoom 12 only (src/lib/map/camera-tile.ts)
// The query string holds the map route's filters (src/lib/map/home-url.ts) and `v`, the data
// version (only there to keep a browser from reusing a tile of an older build).

import type { NextRequest } from 'next/server';
import { parseFeedFilters } from '@/lib/data/filters';
import { clientIp, ipKey, notFound, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/http/rate-limit';
import { filterQuery } from '@/lib/map/home-url';
import { mapClock, mapDataVersion } from '@/lib/map/server/data';
import { CAMERA_ZOOM } from '@/lib/map/camera-tile';
import { cameraTile } from '@/lib/map/server/camera';
import { cachedTile } from '@/lib/map/server/tile-cache';
import { placesTile, worksTile } from '@/lib/map/server/tiles';
import { isTileLayer, tileLang } from '@/lib/map/tile-schema';
import { validTile } from '@/lib/map/tiers';

export const dynamic = 'force-dynamic';

/** A map being panned around loads a few hundred tiles in a few minutes; this is far above that. */
const LIMIT = { bucket: 'tiles:ip', limit: 6000, windowSec: 600 };

export async function GET(request: NextRequest, ctx: { params: Promise<{ layer: string; z: string; x: string; y: string }> }): Promise<Response> {
  const { layer, z: zs, x: xs, y: ys } = await ctx.params;
  const [z, x, y] = [zs, xs, ys.replace(/\.(mvt|pbf)$/, '')].map((s) => (/^\d{1,7}$/.test(s) ? Number(s) : Number.NaN));
  const cards = layer === 'cards';
  // The camera's tiles exist at one coarse zoom only: a phone can never ask for a finer square.
  if (!(cards ? z === CAMERA_ZOOM : isTileLayer(layer)) || !validTile(z, x, y)) return notFound('No such tile.');

  const limit = await rateLimit({ ...LIMIT, key: ipKey(clientIp(request.headers)) });
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);

  const filters = parseFeedFilters(request.nextUrl.searchParams);
  const lang = tileLang(request.nextUrl.searchParams.get('lang'));
  const clock = mapClock();
  const started = performance.now();
  try {
    const version = await mapDataVersion();
    const key = `${layer}/${z}/${x}/${y}?${filterQuery(filters)}|${layer === 'places' ? lang : ''}|${version}|${clock.today}`;
    const { tile, hit } = cards
      ? await cachedTile(`cards/${x}/${y}|${version}|${clock.today}`, async () => new TextEncoder().encode(JSON.stringify(await cameraTile(x, y, clock))))
      : await cachedTile(key, () => (layer === 'places' ? placesTile(z, x, y, filters, clock, lang) : worksTile(z, x, y, filters, clock)));
    const headers = new Headers({
      // Private while the preview gate is on: a shared cache must not hand tiles to people without the key.
      'cache-control': process.env.DESHMAP_PREVIEW_KEY ? 'private, max-age=300' : 'public, max-age=300, stale-while-revalidate=3600',
      'server-timing': `tile;dur=${(performance.now() - started).toFixed(1)};desc="${hit ? 'hit' : 'cut'}"`,
    });
    if (cards) {
      headers.set('content-type', 'application/json');
      return new Response(tile as unknown as BodyInit, { status: 200, headers });
    }
    if (tile.byteLength === 0) return new Response(null, { status: 204, headers });
    // Next drops a route's own `content-encoding` (server/send-response.js) and does not gzip
    // this type itself, so the site's front (the Cloudflare tunnel) compresses it. Cloudflare
    // compresses `application/x-protobuf` by default and not `application/vnd.mapbox-vector-tile`
    // (its compression docs, checked 9 Dec 2026): a busy tile is 50–70 KB raw, about half gzipped
    // (review rounds 1-2). MapLibre reads the bytes whatever the type says.
    headers.set('content-type', 'application/x-protobuf');
    return new Response(tile as unknown as BodyInit, { status: 200, headers });
  } catch (error) {
    // Most likely `pub` being swapped by the nightly build: the map asks again later.
    console.warn('[tiles]', layer, z, x, y, error instanceof Error ? error.message : error);
    return new Response(null, { status: 503, headers: { 'retry-after': '30', 'cache-control': 'no-store' } });
  }
}
