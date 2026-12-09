// GET /api/v1/places/{id or slug}/works — the works placed in this place (and the places inside it),
// stage by stage; the same list as /api/v1/works?place={id}. Works known only at a coarser level
// ("somewhere in this district") are not in a smaller place's list: ask the district for them.

import type { NextRequest } from 'next/server';
import { resolvePlace } from '@/lib/data';
import { badRequest, notFound } from '@/lib/http';
import { WORKS_LIMIT, worksAnswer } from '../../../_lib/answers';
import { api, preflight } from '../../../_lib/http';
import { placeListKind, placeWorks } from '../../../_lib/lists';
import { decodeApiCursor, filtersToParams, parseApiFilters, parseLimit } from '../../../_lib/query';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ placeId: string }> }): Promise<Response> {
  return api(request, async ({ url, origin }) => {
    const { placeId } = await params;
    const query = url.searchParams;
    const limit = parseLimit(query, WORKS_LIMIT.fallback, WORKS_LIMIT.max);
    if (!limit.ok) return badRequest(limit.detail);
    const filters = parseApiFilters(query);
    if (!filters.ok) return badRequest(filters.detail);
    const place = await resolvePlace(placeId);
    if (!place) return notFound('No such place. Places are listed at /api/v1/places.');
    if (place.status !== 'current') return notFound(`This place is no longer current${place.successorId ? `; its works are under ${place.successorId}` : ''}.`);
    const cursor = decodeApiCursor(query.get('cursor'), placeListKind(place.placeId, filters.value));
    if (!cursor.ok) return badRequest(cursor.detail);
    const page = await placeWorks(place.placeId, filters.value, cursor.value, limit.value);
    if (!page) return notFound('No such place.');
    const keep = filtersToParams(filters.value);
    if (query.get('limit')) keep.set('limit', String(limit.value));
    return worksAnswer(page, origin, `/api/v1/places/${encodeURIComponent(placeId)}/works`, keep);
  });
}
