// GET /api/v1/works — works, a page at a time:
//   ?place=<id or slug>  the works in a place (default: the whole country), stage by stage, with
//                        the filters stage, type, fy, min, max;
//   ?firm=<id>           the works a firm holds the (largest) contract of, newest signing first;
//   ?office=<id>         the works an office buys, newest first.
// → { items, nextCursor, next }; follow `next` until it is null. A page can be short, even empty,
// while `next` is not null: a rare filter is read a bounded slice at a time.

import type { NextRequest } from 'next/server';
import { resolvePlace } from '@/lib/data';
import { badRequest, notFound } from '@/lib/http';
import { parseNumericId } from '@/lib/ids';
import { WORKS_LIMIT, worksAnswer } from '../_lib/answers';
import { api, preflight } from '../_lib/http';
import { firmWorks, officeWorks, placeListKind, placeWorks } from '../_lib/lists';
import { decodeApiCursor, filtersToParams, parseApiFilters, parseLimit } from '../_lib/query';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

export async function GET(request: NextRequest): Promise<Response> {
  return api(request, async ({ url, origin }) => {
    const params = url.searchParams;
    const limit = parseLimit(params, WORKS_LIMIT.fallback, WORKS_LIMIT.max);
    if (!limit.ok) return badRequest(limit.detail);
    if (['place', 'firm', 'office'].filter((k) => params.get(k)).length > 1) return badRequest('Give one of place, firm or office.');
    const keep = new URLSearchParams();
    if (params.get('limit')) keep.set('limit', String(limit.value));

    const firmParam = params.get('firm');
    const officeParam = params.get('office');
    if (firmParam || officeParam) {
      if (['stage', 'type', 'fy', 'min', 'max'].some((k) => params.get(k))) return badRequest('The works of a firm or an office take no filters: filter a place’s works instead.');
      const id = parseNumericId(firmParam ?? officeParam);
      if (!id) return badRequest(`${firmParam ? 'firm' : 'office'} must be a numeric id.`);
      const cursor = decodeApiCursor(params.get('cursor'), firmParam ? `f:${id}` : `o:${id}`);
      if (!cursor.ok) return badRequest(cursor.detail);
      keep.set(firmParam ? 'firm' : 'office', id);
      const page = firmParam ? await firmWorks(id, cursor.value, limit.value) : await officeWorks(id, cursor.value, limit.value);
      return worksAnswer(page, origin, '/api/v1/works', keep);
    }

    const filters = parseApiFilters(params);
    if (!filters.ok) return badRequest(filters.detail);
    const placeParam = params.get('place') || 'BD';
    const place = await resolvePlace(placeParam);
    if (!place) return notFound('No such place. Places are listed at /api/v1/places.');
    if (place.status !== 'current') {
      return notFound(`This place is no longer current${place.successorId ? `; its works are under ${place.successorId}` : ''}.`);
    }
    const cursor = decodeApiCursor(params.get('cursor'), placeListKind(place.placeId, filters.value));
    if (!cursor.ok) return badRequest(cursor.detail);
    if (params.get('place')) keep.set('place', placeParam);
    filtersToParams(filters.value, keep);
    const page = await placeWorks(place.placeId, filters.value, cursor.value, limit.value);
    if (!page) return notFound('No such place.');
    return worksAnswer(page, origin, '/api/v1/works', keep);
  });
}
