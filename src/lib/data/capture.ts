// The capture session's reads of `pub` (docs/DESIGN.md "Capture and Find it", docs/LOCATE.md
// method 8). Neither takes a position: the phone picks the 10 km tile or the unions itself and asks
// by them, as the map does, so the server learns no more than map browsing tells it.
//
//   nearTile(x, y)        the works with a pin or a road line in one z12 tile, cancelled ones left
//                         out as in the camera (19 Dec 2026), with their sites' shapes and keys: the
//                         capture flow (and the camera view) measure distances on the phone;
//   findItWorks(ids)      per union or pourashava: the works the map's "Find it" chip counts (any
//                         stage but cancelled, FIND_IT_ORDER; no pin or line, not a purchase), the
//                         works now first.

import 'server-only';
import { sql } from '../db';
import { placeKey } from '../contrib/confirm';
import { FIND_IT_ORDER } from '../map/camera-tile';
import { loadCards } from './card';
import { getPlace } from './places';
import { getWork } from './works';
import { feedClock } from './sections';
import type { PlaceRef, WorkCardData } from './types';
import { parseStretch } from '../loc/how';

/** The only zoom the near tiles come at: about 10 km a tile in Bangladesh (the camera view's z12). */
export const NEAR_ZOOM = 12;
/** A dense tile in Dhaka has a few hundred exact works; more than this is not a list to choose from. */
const NEAR_MAX = 600;

export type NearSite = { key: string; pin: [number, number] } | { key: string; line: [number, number][][] };

export interface NearWork {
  /** The work's address (anchor record id). */
  rid: string;
  headlineBn: string | null;
  headlineEn: string | null;
  stage: string | null;
  workType: string | null;
  sites: NearSite[];
}

const lineParts = (g: { type: string; coordinates: unknown }): [number, number][][] =>
  g.type === 'LineString' ? [g.coordinates as [number, number][]] : g.type === 'MultiLineString' ? (g.coordinates as [number, number][][]) : [];

/** Works with a pin or a line in tile 12/x/y, current or not (a finished road can be photographed too). */
export async function nearTile(x: number, y: number): Promise<NearWork[]> {
  const rows = await sql<
    {
      rid: string;
      headline_bn: string | null;
      headline_en: string | null;
      stage: string | null;
      work_type: string | null;
      precision: number;
      road_code: string | null;
      feature_id: string | null;
      stretch_m: string | null;
      citizen_id: string | null;
      geometry: string;
    }[]
  >`
    with env as (select st_transform(st_tileenvelope(${NEAR_ZOOM}, ${x}, ${y}), 4326) as g),
    exact as (
      select w.work_id, w.anchor_record_id as rid, w.headline_bn, w.headline_en, w.stage, w.work_type,
             wp.precision, wp.road_code, to_jsonb(wp) ->> 'feature_id' as feature_id, (to_jsonb(wp) ->> 'stretch_m') as stretch_m,
             null::text as citizen_id,
             -- pins exactly as the work page reads them (6 decimals: the key is made from them); lines thinned to about 5 m
             case when wp.precision = 1 then st_asgeojson(wp.geom, 6) else st_asgeojson(st_simplify(wp.geom, 0.00005), 5) end as geometry
        from pub.work_place wp join pub.work w on w.work_id = wp.work_id, env
       where wp.precision <= 2 and wp.geom && env.g and st_intersects(wp.geom, env.g) and w.stage is distinct from 'cancelled'
    ),
    citizen as (
      select w.work_id, w.anchor_record_id, w.headline_bn, w.headline_en, w.stage, w.work_type,
             1, null::text, null::text, null::text, c.contribution_id::text,
             json_build_object('type', 'Point', 'coordinates', json_build_array(c.lng, c.lat))::text
        from app.citizen_place c join pub.record r on r.record_id = c.record_id join pub.work w on w.work_id = r.work_id, env
       where c.lng between st_xmin(env.g) and st_xmax(env.g) and c.lat between st_ymin(env.g) and st_ymax(env.g)
         and w.stage is distinct from 'cancelled'
    )
    select rid, headline_bn, headline_en, stage, work_type, precision, road_code, feature_id, stretch_m, citizen_id, geometry
      from (select * from exact union all select * from citizen) a
     order by work_id
     limit ${NEAR_MAX * 3}`;
  const byWork = new Map<string, NearWork>();
  for (const r of rows) {
    const g = JSON.parse(r.geometry) as { type: string; coordinates: unknown };
    const point = r.precision === 1 && g.type === 'Point' ? (g.coordinates as [number, number]) : null;
    const key = placeKey({ precision: r.precision, featureId: r.feature_id, roadCode: r.road_code, stretch: parseStretch(r.stretch_m), point, citizenId: r.citizen_id });
    const line = lineParts(g);
    if (!key || (!point && !line.length)) continue;
    let work = byWork.get(r.rid);
    if (!work) {
      if (byWork.size >= NEAR_MAX) continue;
      work = { rid: r.rid, headlineBn: r.headline_bn, headlineEn: r.headline_en, stage: r.stage, workType: r.work_type, sites: [] };
      byWork.set(r.rid, work);
    }
    if (!work.sites.some((s) => s.key === key)) work.sites.push(point ? { key, pin: point } : { key, line });
  }
  return [...byWork.values()];
}

export interface FindItPlace {
  place: PlaceRef;
  items: WorkCardData[];
  /** Works here whose site people have confirmed or pinned (approved), for the one quiet line of progress. */
  confirmed: number;
  /** The chip's number for this place: how many such works there are in all (the list stops at its limit). */
  total: number;
}

/** Works to find per union or pourashava (the map's `nx`, src/lib/map/server/tiles.ts): the works now first. */
export async function findItWorks(placeIds: string[], options: { limit?: number; now?: Date } = {}): Promise<FindItPlace[]> {
  const limit = options.limit ?? 20;
  const clock = feedClock(options.now);
  const out: FindItPlace[] = [];
  for (const placeId of placeIds) {
    const detail = await getPlace(placeId);
    if (!detail || (detail.tier !== 'union' && detail.tier !== 'pourashava')) continue;
    const rows = await sql<{ work_id: string; stage: string; n: number }[]>`
      select wp.work_id::text as work_id, wp.stage, count(*) over ()::int as n
        from pub.work_place wp join pub.work w on w.work_id = wp.work_id
       where wp.union_id = ${placeId} and wp.stage = any(${[...FIND_IT_ORDER]})
         and (wp.stage <> 'tender_open' or wp.sort_date >= ${clock.today}::date)
         and coalesce(w.best_precision, 6) > 2 and w.site_kind is distinct from 'purchase'
       order by array_position(${[...FIND_IT_ORDER]}::text[], wp.stage), wp.sort_date desc nulls last, wp.work_id
       limit ${limit}`;
    const [confirmed] = await sql<{ n: number }[]>`
      select count(distinct r.work_id)::int as n
        from app.citizen_place c join pub.record r on r.record_id = c.record_id
       where c.union_id = ${placeId}`;
    const items = await loadCards(
      rows.map((r) => ({ workId: r.work_id, stage: r.stage })),
      clock.today,
    );
    out.push({
      place: { placeId: detail.placeId, tier: detail.tier, nameBn: detail.nameBn, nameEn: detail.nameEn, slug: detail.slug },
      items,
      confirmed: confirmed?.n ?? 0,
      total: rows[0]?.n ?? 0,
    });
  }
  return out;
}

export interface CaptureWork {
  rid: string;
  headlineBn: string | null;
  headlineEn: string | null;
  stage: string;
  precision: number;
  purchase: boolean;
  place: PlaceRef | null;
  /** Its pins and lines with their keys (none: "Pin it here" may be offered). */
  sites: NearSite[];
}

/** One work as the capture flow needs it, once the person has chosen it (Find it, search, a story). */
export async function captureWork(recordId: string): Promise<CaptureWork | null> {
  const work = await getWork(recordId);
  if (!work) return null;
  const sites: NearSite[] = [];
  for (const p of work.places) {
    if (!p.placeKey || !p.geometry) continue;
    const g = p.geometry as { type: string; coordinates: unknown };
    if (g.type === 'Point') sites.push({ key: p.placeKey, pin: g.coordinates as [number, number] });
    else if (lineParts(g).length) sites.push({ key: p.placeKey, line: lineParts(g) });
  }
  return {
    rid: work.recordId,
    headlineBn: work.card.headlineBn,
    headlineEn: work.card.headlineEn,
    stage: work.card.stage,
    precision: work.bestPrecision,
    purchase: work.siteKind === 'purchase',
    place: work.card.place,
    sites,
  };
}
