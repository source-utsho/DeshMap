// The capture session's reads of `pub` (docs/DESIGN.md "Capture and Find it", docs/LOCATE.md
// method 8). Neither takes a position: the phone picks the 10 km tile or the unions itself and asks
// by them, as the map does, so the server learns no more than map browsing tells it.
//
//   nearTile(x, y)        the works with a pin or a road line in one z12 tile, cancelled ones left
//                         out as in the camera (19 Dec 2026), with their sites' shapes and keys: the
//                         capture flow (and the camera view) measure distances on the phone;
//   findItWorks(ids)      per union or pourashava: the works the map's "Find it" chip counts (any
//                         stage but cancelled, FIND_IT_ORDER; no pin or line, not a purchase), the
//                         works now first;
//   roadTile(x, y)        every LGED road line in one z12 tile, and per road the works whose title names
//                         it (pub.work_road, docs/LOCATE.md method 9) while the gate road_named is on:
//                         the phone snaps its own position to a road (src/components/capture/road-snap.ts);
//                         and per road its approved open reports (src/lib/contrib/open-report.ts),
//                         whatever the gate: they are visitors' photos, not a match the gate guards.

import 'server-only';
import { sql, type Sql } from '../db';
import { placeKey } from '../contrib/confirm';
import { OPEN_REPORTS_PER_ROAD } from '../contrib/open-report';
import { openReportsOnRoads, type RoadReports } from '../contrib/store';
import { FIND_IT_ORDER, shortTitle } from '../map/camera-tile';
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
  /** The source's own title, cut as on the camera's cards: works by one office often share a headline. Only when asked for. */
  title?: string | null;
  stage: string | null;
  workType: string | null;
  sites: NearSite[];
}

const lineParts = (g: { type: string; coordinates: unknown }): [number, number][][] =>
  g.type === 'LineString' ? [g.coordinates as [number, number][]] : g.type === 'MultiLineString' ? (g.coordinates as [number, number][][]) : [];

/** Works with a pin or a line in tile 12/x/y, current or not (a finished road can be photographed too). */
export async function nearTile(x: number, y: number, { titles = false }: { titles?: boolean } = {}): Promise<NearWork[]> {
  const rows = await sql<
    {
      rid: string;
      headline_bn: string | null;
      headline_en: string | null;
      title: string | null;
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
      select w.work_id, w.anchor_record_id as rid, w.headline_bn, w.headline_en, coalesce(w.title_en, w.title_bn) as title, w.stage, w.work_type,
             wp.precision, wp.road_code, to_jsonb(wp) ->> 'feature_id' as feature_id, (to_jsonb(wp) ->> 'stretch_m') as stretch_m,
             null::text as citizen_id,
             -- pins exactly as the work page reads them (6 decimals: the key is made from them); lines thinned to about 5 m
             case when wp.precision = 1 then st_asgeojson(wp.geom, 6) else st_asgeojson(st_simplify(wp.geom, 0.00005), 5) end as geometry
        from pub.work_place wp join pub.work w on w.work_id = wp.work_id, env
       where wp.precision <= 2 and wp.geom && env.g and st_intersects(wp.geom, env.g) and w.stage is distinct from 'cancelled'
    ),
    citizen as (
      select w.work_id, w.anchor_record_id, w.headline_bn, w.headline_en, coalesce(w.title_en, w.title_bn), w.stage, w.work_type,
             1, null::text, null::text, null::text, c.contribution_id::text,
             json_build_object('type', 'Point', 'coordinates', json_build_array(c.lng, c.lat))::text
        from app.citizen_place c join pub.record r on r.record_id = c.record_id join pub.work w on w.work_id = r.work_id, env
       where c.lng between st_xmin(env.g) and st_xmax(env.g) and c.lat between st_ymin(env.g) and st_ymax(env.g)
         and w.stage is distinct from 'cancelled'
    )
    select rid, headline_bn, headline_en, title, stage, work_type, precision, road_code, feature_id, stretch_m, citizen_id, geometry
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
      work = { rid: r.rid, headlineBn: r.headline_bn, headlineEn: r.headline_en, ...(titles && { title: shortTitle(r.title) }), stage: r.stage, workType: r.work_type, sites: [] };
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

/** At most this many works per road in a road tile, with the total: the phone lists 5 of up to 3 roads. */
export const ROAD_LINKS_MAX = 8;
/** A dense tile in Dhaka has about 300 LGED roads; more than this is not a tile to send. */
const ROADS_MAX = 1500;

/** A work whose title names a road (method 9), as the capture flow lists it: never drawn, never pre-chosen. */
export interface RoadLink {
  rid: string;
  headlineBn: string | null;
  headlineEn: string | null;
  stage: string;
  workType: string | null;
  /** The feed's sort day (closing day of an open tender, else the stage's day), for "newest first". */
  date: string | null;
}

export interface TileRoad {
  /** LGED's road code. */
  code: string;
  /** LGED's name, in English as LGED writes it (null: no name in the map). */
  name: string | null;
  type: string | null;
  /** The road's line inside this tile only, thinned to about 5 m: the phone joins a road's tiles. */
  line: [number, number][][];
  /** The first ROAD_LINKS_MAX works that name this road, FIND_IT_ORDER then newest first; none while the gate is off. */
  links: RoadLink[];
  total: number;
  /** The newest OPEN_REPORTS_PER_ROAD approved open reports on this road, and how many in all. */
  reports: RoadReports['reports'];
  reportsTotal: number;
}

/** Is the gate of method 9 open (app.loc_gate road_named)? Closed when the row is missing. */
export async function roadNamedOpen(db: Sql = sql): Promise<boolean> {
  const [row] = await db<{ enabled: boolean }[]>`select enabled from app.loc_gate where method = 'road_named'`;
  return row?.enabled === true;
}

/**
 * The works whose title names each of these roads (pub.work_road, basis 'named'), any stage but
 * cancelled, not drawn (no pin or line: those are in the near tile), not purchases. A work whose
 * title names several roads is listed only under the one whose name it matches by the most ends,
 * when that one is unique (docs/handoff/46-road-named.md: the others are mostly sibling roads sharing
 * two ends). Empty while pub.work_road does not exist (it comes with the nightly build).
 */
export async function roadLinks(codes: readonly string[], options: { db?: Sql; now?: Date } = {}): Promise<Map<string, { links: RoadLink[]; total: number }>> {
  const db = options.db ?? sql;
  const out = new Map<string, { links: RoadLink[]; total: number }>();
  if (!codes.length) return out;
  const [have] = await db<{ ok: boolean }[]>`select to_regclass('pub.work_road') is not null as ok`;
  if (!have?.ok) return out;
  const today = feedClock(options.now).today;
  const order = [...FIND_IT_ORDER];
  const rows = await db<{ road_code: string; rid: string; headline_bn: string | null; headline_en: string | null; stage: string; work_type: string | null; date: string | null; total: number }[]>`
    with named as (
      select wr.work_id, wr.road_code,
             wr.ends = max(wr.ends) over (partition by wr.work_id)
               and count(*) over (partition by wr.work_id, wr.ends) = 1 as best
        from pub.work_road wr
       where wr.basis = 'named'
         and wr.work_id in (select work_id from pub.work_road where basis = 'named' and road_code = any(${codes as string[]}))
    ),
    listed as (
      select n.road_code, w.anchor_record_id as rid, w.headline_bn, w.headline_en, p.stage, w.work_type, p.sort_date::text as date,
             row_number() over (partition by n.road_code order by array_position(${order}::text[], p.stage), p.sort_date desc nulls last, w.work_id) as i,
             count(*) over (partition by n.road_code)::int as total
        from named n
        join pub.work w on w.work_id = n.work_id
        cross join lateral (select wp.stage, wp.sort_date from pub.work_place wp where wp.work_id = w.work_id order by wp.seq limit 1) p
       where n.best and n.road_code = any(${codes as string[]})
         and coalesce(w.best_precision, 6) > 2 and w.site_kind is distinct from 'purchase'
         and p.stage = any(${order}) and (p.stage <> 'tender_open' or p.sort_date >= ${today}::date)
    )
    select road_code, rid, headline_bn, headline_en, stage, work_type, date, total from listed where i <= ${ROAD_LINKS_MAX} order by road_code, i`;
  for (const r of rows) {
    let road = out.get(r.road_code);
    if (!road) out.set(r.road_code, (road = { links: [], total: r.total }));
    road.links.push({ rid: r.rid, headlineBn: r.headline_bn, headlineEn: r.headline_en, stage: r.stage, workType: r.work_type, date: r.date });
  }
  return out;
}

/**
 * How long /api/roads may be kept. Its links come and go with the gate road_named: while it is open a
 * browser keeps a tile five minutes, so closing the gate in a hurry (wrong links) takes effect soon;
 * the same when the tile carries open reports, so one a moderator takes down soon goes from it too;
 * otherwise only the roads are sent, which change at the nightly build: an hour. Always private: a
 * shared cache would hand the tile to anyone, past the own-pages check (card ND1).
 */
export function roadsCacheControl(changing: boolean): string {
  return `private, max-age=${changing ? 300 : 3600}`;
}

/**
 * Every LGED road with a line in tile 12/x/y, clipped to the tile, its approved open reports, and the
 * works that name it while the gate road_named is on (`links` overrides the gate, for tests). The
 * phone decides which road it is on: the tile is the same for everyone in it. Only roads with the
 * 2014 file's own nine-digit code: an uncoded unit's road (key `lged2014:…`, card RD1) has no LGED
 * ID to show or to attach a report to, and stays out until its gates and a way to name it without a
 * code exist (by the key's shape, so a pub from before that card reads the same).
 */
export async function roadTile(x: number, y: number, options: { links?: boolean; now?: Date } = {}): Promise<TileRoad[]> {
  const rows = await sql<{ code: string; name: string | null; type: string | null; geometry: string }[]>`
    with env as (select st_transform(st_tileenvelope(${NEAR_ZOOM}, ${x}, ${y}), 4326) as g)
    select road_code as code, name, road_type as type, geometry
      from (select r.road_code, r.name, r.road_type,
                   st_asgeojson(st_simplify(st_collectionextract(st_clipbybox2d(r.geom, env.g::box2d), 2), 0.00005), 5) as geometry
              from pub.road r, env
             where r.geom && env.g and st_intersects(r.geom, env.g) and r.road_code ~ '^[0-9]{9}$') a
     where geometry is not null
     order by road_code
     limit ${ROADS_MAX}`;
  const roads: TileRoad[] = [];
  for (const r of rows) {
    const line = lineParts(JSON.parse(r.geometry) as { type: string; coordinates: unknown }).filter((part) => part.length >= 2);
    if (line.length) roads.push({ code: r.code, name: r.name?.trim() || null, type: r.type, line, links: [], total: 0, reports: [], reportsTotal: 0 });
  }
  if (roads.length) {
    const reports = await openReportsOnRoads(
      roads.map((r) => r.code),
      OPEN_REPORTS_PER_ROAD,
    );
    for (const road of roads) {
      const o = reports.get(road.code);
      if (o) Object.assign(road, o);
    }
  }
  if (!roads.length || !(options.links ?? (await roadNamedOpen()))) return roads;
  const links = await roadLinks(
    roads.map((r) => r.code),
    { now: options.now },
  );
  for (const road of roads) {
    const l = links.get(road.code);
    if (l) Object.assign(road, l);
  }
  return roads;
}
