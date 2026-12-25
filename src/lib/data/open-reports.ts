// Open reports where pages show them (docs/SPEC.md §4 and §8): on the page of their union,
// pourashava or city corporation, on their own page, and per road in the road tiles of the capture
// flow (./capture.ts roadTile). The reports themselves are in `app` (src/lib/contrib/store.ts);
// what is read here is what `pub` says of their place and road. Server only.
//
// They are never a pin or a line on the map and never part of a work.
//
// Answers (src/lib/contrib/answer.ts): the works offered to choose from (on the report's road, in its
// area), the approved answers with the works they name, and per work the reports answered for it.

import 'server-only';
import { sql, type Sql } from '../db';
import { ANSWER_CHOICES_MAX, groupAnswers, mergeChoices, type AnswerGroup } from '../contrib/answer';
import { OPEN_REPORT_TIERS, OPEN_REPORTS_LISTED } from '../contrib/open-report';
import { workSummaries, type WorkSummary } from '../contrib/places';
import { answersOfReport, getOpenReport, listOpenReports, ownAnswer, type Author, type Contribution, type OpenReportItem } from '../contrib/store';
import { FIND_IT_ORDER } from '../map/camera-tile';
import { roadLinks, roadNamedOpen } from './capture';
import { loadCards } from './card';
import { getPlace } from './places';
import { feedClock } from './sections';
import type { PlaceRef, WorkCardData } from './types';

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
    // (the file's own codes only: an uncoded unit's road, card RD1, is no LGED road ID)
    const [road] = await db<{ n: number }[]>`select count(*)::int as n from pub.road where road_code = ${roadCode} and road_code ~ '^[0-9]{9}$'`;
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

/* ───────────── answers ───────────── */

export interface AnswerChoices {
  /** Works on the report's road: drawn on it (an LGED line), or, while the gate road_named is open, named in their title. */
  road: WorkCardData[];
  /** Works in the report's union, pourashava or city corporation. */
  area: WorkCardData[];
}

/**
 * What to choose from before searching: the works now first (FIND_IT_ORDER), cancelled ones and
 * purchases left out (nobody photographs a purchase), an open tender only until it closes. Any
 * precision: this is a list to choose from, not a map, and nothing is drawn from it.
 */
export async function answerChoices(where: { placeId: string; roadCode: string | null }, options: { now?: Date; db?: Sql } = {}): Promise<AnswerChoices> {
  const db = options.db ?? sql;
  const today = feedClock(options.now).today;
  const order = [...FIND_IT_ORDER];
  const pick = (filter: ReturnType<Sql>) => db<{ work_id: string; stage: string }[]>`
    select work_id, stage from (
      select distinct on (wp.work_id) wp.work_id::text as work_id, wp.stage, wp.sort_date, array_position(${order}::text[], wp.stage) as o
        from pub.work_place wp join pub.work w on w.work_id = wp.work_id
       where ${filter} and wp.stage = any(${order}) and (wp.stage <> 'tender_open' or wp.sort_date >= ${today}::date)
         and w.site_kind is distinct from 'purchase'
       order by wp.work_id, array_position(${order}::text[], wp.stage), wp.sort_date desc nulls last) a
     order by o, sort_date desc nulls last, work_id
     limit ${ANSWER_CHOICES_MAX}`;
  const roadCode = where.roadCode;
  const [onRoad, inArea, named] = await Promise.all([
    roadCode ? pick(db`wp.road_code = ${roadCode}`) : Promise.resolve([]),
    pick(db`(wp.union_id = ${where.placeId} or wp.place_id = ${where.placeId})`),
    roadCode ? roadNamedOpen(db).then((open) => (open ? roadLinks([roadCode], { db, now: options.now }) : null)) : Promise.resolve(null),
  ]);
  const namedRids = (roadCode && named?.get(roadCode)?.links.map((l) => l.rid)) || [];
  const namedRows = namedRids.length
    ? await db<{ work_id: string }[]>`
        select work_id::text as work_id from pub.work where anchor_record_id = any(${namedRids})
         order by array_position(${namedRids}::text[], anchor_record_id)`
    : [];
  const [roadCards, namedCards, areaCards] = await Promise.all([
    loadCards(onRoad.map((r) => ({ workId: r.work_id, stage: r.stage })), today),
    loadCards(namedRows.map((r) => ({ workId: r.work_id })), today),
    loadCards(inArea.map((r) => ({ workId: r.work_id, stage: r.stage })), today),
  ]);
  return { road: mergeChoices([roadCards, namedCards]), area: areaCards };
}

export interface ReportAnswers {
  /** The approved answers by the work they name, first answered first, each with that work (null: no longer in the data). */
  groups: (AnswerGroup & { work: WorkSummary | null })[];
  /** The viewer's own answer while it stands. */
  own: { status: 'pending' | 'approved'; work: WorkSummary | null } | null;
}

/** The report page's answers: everyone's approved ones, and the viewer's own (waiting or published). */
export async function reportAnswers(openReportId: string, viewer: Author): Promise<ReportAnswers> {
  const [approved, own] = await Promise.all([answersOfReport(openReportId), ownAnswer(openReportId, viewer)]);
  const works = await workSummaries([...approved.map((a) => a.recordId), ...(own ? [own.recordId] : [])]);
  // Two records of one work are one work: grouped by the work's address.
  const groups = groupAnswers(approved.map((a) => ({ workKey: works.get(a.recordId)?.anchorRecordId ?? a.recordId, recordId: a.recordId, approvedAt: a.approvedAt }))).map((g) => ({
    ...g,
    work: works.get(g.recordId) ?? null,
  }));
  return { groups, own: own ? { status: own.status, work: works.get(own.recordId) ?? null } : null };
}
