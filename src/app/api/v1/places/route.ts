// GET /api/v1/places — the current places (division, district, upazila, city corporation,
// pourashava, union and the country), with their main numbers, a page at a time in id order.
//   ?tier=district   ?parent=DIV-3   (together or alone)   ?limit=…(≤ 1000)   ?cursor=…

import type { NextRequest } from 'next/server';
import { badRequest } from '@/lib/http';
import { ALL_PLACE_TIERS, isPlaceTier } from '@/lib/i18n/glossary';
import { isPlaceId } from '@/lib/ids';
import { nextUrl } from '../_lib/answers';
import { api, linkNext, ok, preflight } from '../_lib/http';
import { listPlaces } from '../_lib/lists';
import { decodeApiCursor, encodeApiCursor, parseLimit } from '../_lib/query';
import { amount, apiPath } from '../_lib/shapes';
import { placePath } from '@/lib/ids';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

export async function GET(request: NextRequest): Promise<Response> {
  return api(request, async ({ url, origin }) => {
    const params = url.searchParams;
    const limit = parseLimit(params, 200, 1000);
    if (!limit.ok) return badRequest(limit.detail);
    const tier = params.get('tier') || undefined;
    if (tier && !isPlaceTier(tier)) return badRequest(`tier must be one of: ${ALL_PLACE_TIERS.join(', ')}.`);
    const parent = params.get('parent') || undefined;
    if (parent && !isPlaceId(parent)) return badRequest('parent must be a place id, like DIV-3 or D-33.');
    const kind = `l:${tier ?? ''}:${parent ?? ''}`;
    const cursor = decodeApiCursor(params.get('cursor'), kind);
    if (!cursor.ok) return badRequest(cursor.detail);
    if (cursor.value?.c && !isPlaceId(cursor.value.c)) return badRequest('cursor is not one this list gave out: start again without it.');

    const { rows, last } = await listPlaces({ tier: tier as Parameters<typeof listPlaces>[0]['tier'], parentId: parent, after: cursor.value?.c ?? null, limit: limit.value });
    const keep = new URLSearchParams();
    if (tier) keep.set('tier', tier);
    if (parent) keep.set('parent', parent);
    if (params.get('limit')) keep.set('limit', String(limit.value));
    const nextCursor = last ? encodeApiCursor({ k: kind, s: 0, c: last }) : null;
    const next = nextUrl(origin, '/api/v1/places', keep, nextCursor);
    return ok(
      {
        items: rows.map((p) => ({
          id: p.placeId,
          tier: p.tier,
          nameBn: p.nameBn,
          nameEn: p.nameEn,
          slug: p.slug,
          parentId: p.parentId,
          districtId: p.districtId,
          divisionId: p.divisionId,
          pcode: p.pcode,
          population: p.population,
          hasOutline: p.hasOutline,
          works: p.works,
          taka: amount(p.taka),
          worksThisYear: p.worksThisYear,
          takaThisYear: amount(p.takaThisYear),
          tenderOpen: p.tenderOpen,
          links: { self: origin + apiPath.place(p.placeId), html: origin + placePath(p), works: origin + apiPath.placeWorks(p.placeId) },
        })),
        nextCursor,
        next,
      },
      linkNext(next),
    );
  });
}
