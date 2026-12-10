// Places: one place by id or slug, its ancestors and children, its summary and statistics, the
// firms and offices most active in it (docs/SPEC.md §4). Reads `pub.place`, `pub.place_summary`,
// `pub.place_stat`; the place tree is division → district → upazila / city corporation → union /
// pourashava (docs/DATA.md "Places as built").

import 'server-only';
import { cache } from 'react';
import { sql } from '../db';
import { isPlaceTier, type AnyPlaceTier } from '../i18n/glossary';
import { parsePlaceRef } from '../ids';
import { memo } from './memo';
import type { PlaceRef } from './types';

export interface PlaceDetail extends PlaceRef {
  parentId: string | null;
  districtId: string | null;
  divisionId: string | null;
  pcode: string | null;
  /** 2022 census; national, divisions, districts and most upazilas only. */
  population: number | null;
  areaSqkm: string | null;
  hasOutline: boolean;
  /** 'current', or why not (a place that is not current stands for `successorId`). */
  status: string;
  successorId: string | null;
  /** [west, south, east, north], for moving the map. */
  bbox: [number, number, number, number] | null;
  /** A point inside the outline: for the camera and labels, never a pin. */
  centre: [number, number] | null;
}

interface PlaceRow {
  place_id: string;
  tier: string;
  parent_id: string | null;
  district_id: string | null;
  division_id: string | null;
  name_bn: string;
  name_en: string;
  slug: string;
  pcode: string | null;
  population: number | null;
  area_sqkm: string | null;
  has_outline: boolean;
  status: string;
  successor_id: string | null;
  xmin: number | null;
  ymin: number | null;
  xmax: number | null;
  ymax: number | null;
  cx: number | null;
  cy: number | null;
}

function toPlace(r: PlaceRow): PlaceDetail {
  return {
    placeId: r.place_id,
    tier: (isPlaceTier(r.tier) ? r.tier : 'union') as AnyPlaceTier,
    parentId: r.parent_id,
    districtId: r.district_id,
    divisionId: r.division_id,
    nameBn: r.name_bn,
    nameEn: r.name_en,
    slug: r.slug,
    pcode: r.pcode,
    population: r.population,
    areaSqkm: r.area_sqkm,
    hasOutline: r.has_outline,
    status: r.status,
    successorId: r.successor_id,
    bbox: r.xmin === null ? null : [r.xmin, r.ymin!, r.xmax!, r.ymax!],
    centre: r.cx === null ? null : [r.cx, r.cy!],
  };
}

const PLACE_COLUMNS = sql`p.place_id, p.tier, p.parent_id, p.district_id, p.division_id, p.name_bn, p.name_en, p.slug, p.pcode,
  p.population, p.area_sqkm::text as area_sqkm, p.has_outline, p.status, p.successor_id,
  st_xmin(p.bbox) as xmin, st_ymin(p.bbox) as ymin, st_xmax(p.bbox) as xmax, st_ymax(p.bbox) as ymax,
  st_x(p.centre) as cx, st_y(p.centre) as cy`;

/** A place by its id ("U-166"). Cached for the request: pages ask for the same place several times. */
export const getPlace = cache(async (placeId: string): Promise<PlaceDetail | null> => {
  const [row] = await sql<PlaceRow[]>`select ${PLACE_COLUMNS} from pub.place p where p.place_id = ${placeId}`;
  return row ? toPlace(row) : null;
});

export const getPlaceBySlug = cache(async (slug: string): Promise<PlaceDetail | null> => {
  const [row] = await sql<PlaceRow[]>`select ${PLACE_COLUMNS} from pub.place p where p.slug = ${slug}`;
  return row ? toPlace(row) : null;
});

/** What `/place/<x>` names: an id ("U-166") or a slug ("gazipur-kapasia"). Null for neither or unknown. */
export async function resolvePlace(idOrSlug: string): Promise<PlaceDetail | null> {
  const ref = parsePlaceRef(idOrSlug);
  if (!ref) return null;
  return 'placeId' in ref ? getPlace(ref.placeId) : getPlaceBySlug(ref.slug);
}

/**
 * The places above this one, from the top down: Bangladesh › division › district › upazila.
 * `includeSelf` adds the place itself at the end; `includeNational` keeps Bangladesh at the start.
 */
export async function getPlaceAncestors(placeId: string, options: { includeSelf?: boolean; includeNational?: boolean } = {}): Promise<PlaceRef[]> {
  const rows = await sql<{ place_id: string; tier: string; name_bn: string; name_en: string; slug: string; depth: number }[]>`
    with recursive up as (
      select place_id, parent_id, tier, name_bn, name_en, slug, 0 as depth from pub.place where place_id = ${placeId}
      union all
      select p.place_id, p.parent_id, p.tier, p.name_bn, p.name_en, p.slug, up.depth + 1
        from pub.place p join up on p.place_id = up.parent_id
       where up.depth < 8
    )
    select place_id, tier, name_bn, name_en, slug, depth from up order by depth desc`;
  return rows
    .filter((r) => (options.includeSelf || r.depth > 0) && (options.includeNational || r.tier !== 'national'))
    .map((r) => ({ placeId: r.place_id, tier: r.tier as AnyPlaceTier, nameBn: r.name_bn, nameEn: r.name_en, slug: r.slug }));
}

export interface PlaceSummary {
  placeId: string;
  population: number | null;
  /** "2026-27" and the year before. */
  fiscalYear: string | null;
  prevFiscalYear: string | null;
  nWorks: number;
  taka: string | null;
  nWorksFy: number;
  takaFy: string | null;
  nWorksPrevFy: number;
  takaPrevFy: string | null;
  nTenderOpen: number;
  /** Under way, neither overdue nor with completion not published (both are apart). */
  nUnderWay: number;
  nCompletionUnpublished: number;
  nOverdue: number;
  nCompleted: number;
  /** Works known only at this level ("somewhere in this …"). */
  nPlacedHereOnly: number;
  /** For a district: works its offices buy whose place was not stated. */
  nUnplacedOffice: number;
  takaPerPersonFy: string | null;
  takaPerPersonPrevFy: string | null;
  rankInParent: number | null;
  /** The places of the same ranking: with a per-person figure when this place has one, else all. */
  nSiblings: number | null;
  /** Siblings left out of a ranking by value per person: they have no 2022 population. */
  nSiblingsLeftOut: number;
  /** The other places ranked the same (same value). */
  nTiedInParent: number;
  parentMedianPerPersonPrevFy: string | null;
  nationalMedianPerPersonPrevFy: string | null;
}

/** One row of `pub.place_summary` (current places only). Values are not split between places: see docs/DATA.md. */
export async function getPlaceSummary(placeId: string): Promise<PlaceSummary | null> {
  const [r] = await sql<Record<string, string | number | null>[]>`
    select place_id, population, fiscal_year, prev_fiscal_year, n_works, taka::text as taka, n_works_fy, taka_fy::text as taka_fy,
           n_works_prev_fy, taka_prev_fy::text as taka_prev_fy, n_tender_open, n_under_way, n_completion_unpublished, n_overdue,
           n_completed, n_placed_here_only, n_unplaced_office, taka_per_person_fy::text as taka_per_person_fy,
           taka_per_person_prev_fy::text as taka_per_person_prev_fy, rank_in_parent, n_siblings,
           -- (through jsonb: a pub built before review round 5 has no such column)
           (to_jsonb(s) ->> 'n_siblings_left_out')::int as n_siblings_left_out,
           (to_jsonb(s) ->> 'n_tied_in_parent')::int as n_tied_in_parent,
           parent_median_per_person_prev_fy::text as parent_median_per_person_prev_fy,
           national_median_per_person_prev_fy::text as national_median_per_person_prev_fy
      from pub.place_summary s where place_id = ${placeId}`;
  if (!r) return null;
  const n = (v: string | number | null) => (v === null ? 0 : Number(v));
  const s = (v: string | number | null) => (v === null ? null : String(v));
  return {
    placeId: String(r.place_id),
    population: r.population === null ? null : Number(r.population),
    fiscalYear: s(r.fiscal_year),
    prevFiscalYear: s(r.prev_fiscal_year),
    nWorks: n(r.n_works),
    taka: s(r.taka),
    nWorksFy: n(r.n_works_fy),
    takaFy: s(r.taka_fy),
    nWorksPrevFy: n(r.n_works_prev_fy),
    takaPrevFy: s(r.taka_prev_fy),
    nTenderOpen: n(r.n_tender_open),
    // place_summary.n_under_way includes the overdue works (docs/DATA.md); here, as in the feed's
    // "under way" section and the stage block, it is the works under way that are not overdue
    // (review round 1, 9 Dec 2026: BD said 47,930 over the feed and 42,326 beside it).
    nUnderWay: Math.max(0, n(r.n_under_way) - n(r.n_overdue)),
    nCompletionUnpublished: n(r.n_completion_unpublished),
    nOverdue: n(r.n_overdue),
    nCompleted: n(r.n_completed),
    nPlacedHereOnly: n(r.n_placed_here_only),
    nUnplacedOffice: n(r.n_unplaced_office),
    takaPerPersonFy: s(r.taka_per_person_fy),
    takaPerPersonPrevFy: s(r.taka_per_person_prev_fy),
    rankInParent: r.rank_in_parent === null ? null : Number(r.rank_in_parent),
    nSiblings: r.n_siblings === null ? null : Number(r.n_siblings),
    nSiblingsLeftOut: n(r.n_siblings_left_out),
    nTiedInParent: n(r.n_tied_in_parent),
    parentMedianPerPersonPrevFy: s(r.parent_median_per_person_prev_fy),
    nationalMedianPerPersonPrevFy: s(r.national_median_per_person_prev_fy),
  };
}

export interface ChildPlace extends PlaceRef {
  nWorks: number;
  taka: string | null;
  nWorksFy: number;
  takaFy: string | null;
  takaPerPersonPrevFy: string | null;
  rankInParent: number | null;
  nTenderOpen: number;
}

/** The current places directly inside this one, ranked as `place_summary.rank_in_parent` ranks them. */
export async function getPlaceChildren(placeId: string): Promise<ChildPlace[]> {
  const rows = await sql<
    {
      place_id: string;
      tier: string;
      name_bn: string;
      name_en: string;
      slug: string;
      n_works: number | null;
      taka: string | null;
      n_works_fy: number | null;
      taka_fy: string | null;
      taka_per_person_prev_fy: string | null;
      rank_in_parent: number | null;
      n_tender_open: number | null;
    }[]
  >`
    select p.place_id, p.tier, p.name_bn, p.name_en, p.slug, s.n_works, s.taka::text as taka, s.n_works_fy, s.taka_fy::text as taka_fy,
           s.taka_per_person_prev_fy::text as taka_per_person_prev_fy, s.rank_in_parent, s.n_tender_open
      from pub.place p left join pub.place_summary s on s.place_id = p.place_id
     where p.parent_id = ${placeId} and p.status = 'current'
     order by s.rank_in_parent nulls last, p.name_en`;
  return rows.map((r) => ({
    placeId: r.place_id,
    tier: r.tier as AnyPlaceTier,
    nameBn: r.name_bn,
    nameEn: r.name_en,
    slug: r.slug,
    nWorks: r.n_works ?? 0,
    taka: r.taka,
    nWorksFy: r.n_works_fy ?? 0,
    takaFy: r.taka_fy,
    takaPerPersonPrevFy: r.taka_per_person_prev_fy,
    rankInParent: r.rank_in_parent,
    nTenderOpen: r.n_tender_open ?? 0,
  }));
}

export interface StatRow {
  /** The fiscal year ("2026-27", or "unknown"), work type or feed stage, by what was asked. */
  key: string;
  n: number;
  /** Of `n`: overdue, and under way with completion not published. */
  nOverdue: number;
  nCompletionUnpublished: number;
  /** Planned, but stale: no tender, or no later news from the council (`work.plan_stale`). */
  nPlanStale: number;
  taka: string | null;
}

/**
 * `pub.place_stat` rolled up one way: by fiscal year (oldest first), by work type or by stage
 * (largest first). `fiscalYear` narrows to one year. A work counts in every place it has a row
 * for and in their ancestors, with its whole value (docs/DATA.md "place_stat / place_summary").
 */
export async function getPlaceStats(placeId: string, by: 'year' | 'type' | 'stage', options: { fiscalYear?: string } = {}): Promise<StatRow[]> {
  const key = by === 'year' ? sql`fiscal_year` : by === 'type' ? sql`work_type` : sql`stage`;
  const rows = await sql<{ key: string; n: number; n_overdue: number; n_completion_unpublished: number; n_plan_stale: number; taka: string | null }[]>`
    select ${key} as key, sum(n)::int as n, sum(n_overdue)::int as n_overdue,
           sum(n_completion_unpublished)::int as n_completion_unpublished, sum(n_plan_stale)::int as n_plan_stale, sum(taka)::text as taka
      from pub.place_stat
     where place_id = ${placeId} ${options.fiscalYear ? sql`and fiscal_year = ${options.fiscalYear}` : sql``}
     group by 1
     order by ${by === 'year' ? sql`1` : sql`2 desc, 1`}`;
  return rows.map((r) => ({ key: r.key, n: r.n, nOverdue: r.n_overdue, nCompletionUnpublished: r.n_completion_unpublished, nPlanStale: r.n_plan_stale ?? 0, taka: r.taka }));
}

export interface TopParty {
  id: string;
  name: string;
  /** Works of this place the firm holds the contract of / the office buys. */
  nWorks: number;
  /** Their contract value (firms) or value (offices), whole values. */
  taka: string | null;
}

function placeColumn(tier: AnyPlaceTier) {
  if (tier === 'district') return sql`wp.district_id`;
  if (tier === 'upazila' || tier === 'city_corporation') return sql`wp.upazila_id`;
  if (tier === 'union' || tier === 'pourashava') return sql`wp.union_id`;
  return null;
}

/**
 * The firms holding the most contract value among the works placed in this place (district and
 * below). A big district means tens of thousands of works to add up (about 0.1-0.4 s), so the
 * answer is kept in memory until the next rebuild of `pub`. Empty for a division or the country.
 */
export async function getTopFirms(placeId: string, limit = 10): Promise<TopParty[]> {
  const place = await getPlace(placeId);
  const column = place && placeColumn(place.tier);
  if (!column) return [];
  return memo(`top-firms:${placeId}:${limit}`, async () => {
    const rows = await sql<{ id: string; name: string; n: number; taka: string | null }[]>`
      select f.firm_id::text as id, f.name, t.n, t.taka::text as taka
        from (select w.firm_id, count(*)::int as n, sum(w.contract_taka) as taka
                from (select distinct wp.work_id from pub.work_place wp where ${column} = ${placeId}) x
                join pub.work w on w.work_id = x.work_id
               where w.firm_id is not null
               group by w.firm_id
               order by taka desc nulls last
               limit ${limit}) t
        join pub.firm f on f.firm_id = t.firm_id
       order by t.taka desc nulls last`;
    return rows.map((r) => ({ id: r.id, name: r.name, nWorks: r.n, taka: r.taka }));
  });
}

/** The offices buying the most (by value) among the works placed in this place. Same caching as getTopFirms. */
export async function getTopOffices(placeId: string, limit = 10): Promise<TopParty[]> {
  const place = await getPlace(placeId);
  const column = place && placeColumn(place.tier);
  if (!column) return [];
  return memo(`top-offices:${placeId}:${limit}`, async () => {
    const rows = await sql<{ id: string; name: string; n: number; taka: string | null }[]>`
      select o.office_id::text as id, o.name, t.n, t.taka::text as taka
        from (select w.office_id, count(*)::int as n, sum(w.value_taka) as taka
                from (select distinct wp.work_id from pub.work_place wp where ${column} = ${placeId}) x
                join pub.work w on w.work_id = x.work_id
               where w.office_id is not null
               group by w.office_id
               order by taka desc nulls last
               limit ${limit}) t
        join pub.office o on o.office_id = t.office_id
       order by t.taka desc nulls last`;
    return rows.map((r) => ({ id: r.id, name: r.name, nWorks: r.n, taka: r.taka }));
  });
}

/**
 * The outline of a place as GeoJSON, simplified for the zoom it is drawn at (`geom_z6` about 440 m,
 * `geom_z9` about 55 m, `geom` full). Null when the place has no outline.
 */
export async function getPlaceOutline(placeId: string, detail: 'z6' | 'z9' | 'full' = 'z9'): Promise<string | null> {
  const column = detail === 'z6' ? sql`geom_z6` : detail === 'z9' ? sql`geom_z9` : sql`geom`;
  const [row] = await sql<{ g: string | null }[]>`select st_asgeojson(${column}, 5) as g from pub.place where place_id = ${placeId}`;
  return row?.g ?? null;
}
