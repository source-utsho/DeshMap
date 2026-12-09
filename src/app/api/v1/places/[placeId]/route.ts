// GET /api/v1/places/{id or slug} — one place: who it is, the places above and inside it, its totals
// and its works counted by stage, type and fiscal year. ?outline=z6|z9|full adds its outline as
// GeoJSON (simplified to about 440 m, 55 m, or not at all; COD-AB / geoBoundaries, CC BY-IGO).
// A work counts in every place it has a row for and in their ancestors, with its whole value: the
// numbers of sibling places do not add up to their parent's (docs/DATA.md "place_stat").

import type { NextRequest } from 'next/server';
import { getPlaceAncestors, getPlaceChildren, getPlaceOutline, getPlaceStats, getPlaceSummary, resolvePlace } from '@/lib/data';
import { badRequest, notFound } from '@/lib/http';
import { api, ok, preflight } from '../../_lib/http';
import { childPlaceJson, placeJson, placeRefJson, placeSummaryJson, statJson } from '../../_lib/shapes';

export const dynamic = 'force-dynamic';

export function OPTIONS() {
  return preflight();
}

const OUTLINES = ['z6', 'z9', 'full'] as const;

export async function GET(request: NextRequest, { params }: { params: Promise<{ placeId: string }> }): Promise<Response> {
  return api(request, async ({ url, origin }) => {
    const { placeId } = await params;
    const outline = url.searchParams.get('outline');
    if (outline && !(OUTLINES as readonly string[]).includes(outline)) return badRequest('outline must be z6, z9 or full.');
    const place = await resolvePlace(placeId);
    if (!place) return notFound('No such place. Places are listed at /api/v1/places.');
    const id = place.placeId;
    const [ancestors, children, summary, byStage, byType, byYear, geometry] = await Promise.all([
      getPlaceAncestors(id, { includeNational: true }),
      getPlaceChildren(id),
      getPlaceSummary(id),
      getPlaceStats(id, 'stage'),
      getPlaceStats(id, 'type'),
      getPlaceStats(id, 'year'),
      outline ? getPlaceOutline(id, outline as (typeof OUTLINES)[number]) : Promise.resolve(null),
    ]);
    return ok({
      ...placeJson(place, origin),
      ancestors: ancestors.map((a) => placeRefJson(a, origin)),
      summary: placeSummaryJson(summary),
      stats: { byStage: statJson(byStage), byType: statJson(byType), byYear: statJson(byYear) },
      children: children.map((c) => childPlaceJson(c, origin)),
      ...(outline ? { outline: geometry ? JSON.parse(geometry) : null, outlineSource: place.hasOutline ? 'COD-AB v03 or geoBoundaries (BBS, OCHA), CC BY-IGO' : null } : {}),
    });
  });
}
