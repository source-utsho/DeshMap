// Open reports where pages show them (docs/SPEC.md §4 and §8): on the page of their union,
// pourashava or city corporation, on their own page, and per road in the road tiles of the capture
// flow (./capture.ts roadTile). The reports themselves are in `app` (src/lib/contrib/store.ts);
// what is read here is what `pub` says of their place and road. Server only.
//
// They are never a pin or a line on the map, never part of a work, and never in /api/v1 or the
// downloads (docs/DATA.md "Open data").

import 'server-only';
import { sql, type Sql } from '../db';
import { OPEN_REPORT_TIERS, OPEN_REPORTS_LISTED } from '../contrib/open-report';
import { getOpenReport, listOpenReports, type Author, type Contribution, type OpenReportItem } from '../contrib/store';
import { getPlace } from './places';
import type { PlaceRef } from './types';

export interface RoadName {
  code: string;
  /** LGED's name, in English (the only one it has); null when it has none. */
  name: string | null;
}

/** Whether what the phone sent is a real place of the right tier and, when given, a real LGED road. */
export async function checkOpenWhere(placeId: string, roadCode: string | null, db: Sql = sql): Promise<'ok' | 'no_such_place' | 'no_such_road'> {
  const [place] = await db<{ ok: boolean }[]>`
    select tier = any(${[...OPEN_REPORT_TIERS]}) as ok from pub.place where place_id = ${placeId}`;
  if (!place?.ok) return 'no_such_place';
  if (roadCode) {
    const [road] = await db<{ n: number }[]>`select count(*)::int as n from pub.road where road_code = ${roadCode}`;
    if (!road?.n) return 'no_such_road';
  }
  return 'ok';
}

export async function roadNames(codes: string[], db: Sql = sql): Promise<Map<string, RoadName>> {
  const out = new Map<string, RoadName>();
  const wanted = [...new Set(codes)];
  if (!wanted.length) return out;
  const rows = await db<{ road_code: string; name: string | null }[]>`select road_code, name from pub.road where road_code = any(${wanted})`;
  for (const r of rows) out.set(r.road_code, { code: r.road_code, name: r.name?.trim() || null });
  return out;
}

export interface PlaceOpenReport extends OpenReportItem {
  road: RoadName | null;
}

/** The place page's section: the newest approved open reports of the place, with their roads' names. */
export async function openReportsOfPlace(placeId: string, options: { limit?: number } = {}): Promise<{ items: PlaceOpenReport[]; total: number }> {
  const { items, total } = await listOpenReports(placeId, { limit: options.limit ?? OPEN_REPORTS_LISTED });
  const roads = await roadNames(items.flatMap((i) => (i.roadCode ? [i.roadCode] : [])));
  return { items: items.map((i) => ({ ...i, road: i.roadCode ? (roads.get(i.roadCode) ?? { code: i.roadCode, name: null }) : null })), total };
}

export interface OpenReportView {
  report: Contribution;
  isAuthor: boolean;
  place: PlaceRef | null;
  road: RoadName | null;
}

/** The report's own page: null when there is none or the viewer may not see it (pending: author and moderators only). */
export async function openReportView(id: string, viewer: Author & { isAdmin: boolean }): Promise<OpenReportView | null> {
  const found = await getOpenReport(id, viewer);
  if (!found?.report.open) return null;
  const { placeId, roadCode } = found.report.open;
  const [place, roads] = await Promise.all([getPlace(placeId), roadNames(roadCode ? [roadCode] : [])]);
  return {
    ...found,
    place: place ? { placeId: place.placeId, tier: place.tier, nameBn: place.nameBn, nameEn: place.nameEn, slug: place.slug } : null,
    road: roadCode ? (roads.get(roadCode) ?? { code: roadCode, name: null }) : null,
  };
}
