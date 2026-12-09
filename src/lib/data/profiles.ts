// The figures behind the place, firm and office pages (docs/SPEC.md §4, §5) that the rest of the
// data layer does not give: how precisely a place's works are placed, its children with last
// year's numbers, the firms and offices of a division or the country, a firm's or an office's
// contracts by year, stage and district, the dominant-firm notes that concern them, and outlines
// drawn small for the page maps. Owner: the place/firm/office session.
//
// Everything here changes only when `pub` is rebuilt, so the slow parts are kept in memory until
// then (memo.ts). Counts follow docs/DATA.md "place_stat / place_summary": a work counts once in
// every place it has a row for, with its whole value.

import 'server-only';
import { sql } from '../db';
import { feedStage, isPrecision, isStage, type AnyPlaceTier, type Precision, type StageKey } from '../i18n/glossary';
import { parseNumericId } from '../ids';
import type { FirmYear } from './firms';
import { memo } from './memo';
import { getPlace, getTopFirms, getTopOffices, type TopParty } from './places';
import { feedClock } from './sections';
import type { PlaceRef } from './types';

/* ───────────── how precisely the works of a place are placed ───────────── */

export interface PrecisionCount {
  precision: Precision;
  /** Works whose most precise place inside this place is at this precision. */
  n: number;
}

/**
 * The works of a place by the most precise place each has inside it: P1 a point … P5 only the
 * district; for the country also P6, not placed. A district's busiest case reads about 60,000
 * rows (0.1 s warm, up to 3 s cold), so the answer is kept until the next rebuild.
 */
export async function getPlacePrecision(placeId: string): Promise<PrecisionCount[]> {
  const place = await getPlace(placeId);
  if (!place) return [];
  return memo(`precision:${placeId}`, async () => {
    let rows: { p: number; n: number }[];
    if (place.tier === 'national') {
      rows = await sql`select best_precision as p, count(*)::int as n from pub.work group by 1 order by 1`;
    } else {
      const where =
        place.tier === 'division'
          ? sql`wp.district_id in (select place_id from pub.place where division_id = ${placeId} and tier = 'district')`
          : place.tier === 'district'
            ? sql`wp.district_id = ${placeId}`
            : place.tier === 'upazila' || place.tier === 'city_corporation'
              ? sql`wp.upazila_id = ${placeId}`
              : sql`wp.union_id = ${placeId}`;
      rows = await sql`
        select p, count(*)::int as n
          from (select wp.work_id, min(wp.precision) as p from pub.work_place wp where ${where} group by wp.work_id) x
         group by 1 order by 1`;
    }
    return rows.flatMap((r) => (isPrecision(Number(r.p)) ? [{ precision: Number(r.p) as Precision, n: r.n }] : []));
  });
}

/* ───────────── the places inside a place, with last year's numbers ───────────── */

export interface RankedChild extends PlaceRef {
  population: number | null;
  hasOutline: boolean;
  nWorks: number;
  taka: string | null;
  nWorksFy: number;
  takaFy: string | null;
  nWorksPrevFy: number;
  takaPrevFy: string | null;
  /** Null where the population is not known (city corporations, pourashavas, unions). */
  takaPerPersonPrevFy: string | null;
  /** Among the children of the same tier: by taka per person last year, else by last year's taka. */
  rankInParent: number | null;
  nSiblings: number | null;
  nTenderOpen: number;
  /** Works known only as "somewhere in" this child. */
  nPlacedHereOnly: number;
  /** For a district: works its offices buy whose place was not stated. */
  nUnplacedOffice: number;
}

/** The current places directly inside this one, each tier ranked as `place_summary` ranks it. */
export async function getRankedChildren(placeId: string): Promise<RankedChild[]> {
  const rows = await sql<
    {
      place_id: string;
      tier: string;
      name_bn: string;
      name_en: string;
      slug: string;
      population: number | null;
      has_outline: boolean;
      n_works: number | null;
      taka: string | null;
      n_works_fy: number | null;
      taka_fy: string | null;
      n_works_prev_fy: number | null;
      taka_prev_fy: string | null;
      taka_per_person_prev_fy: string | null;
      rank_in_parent: number | null;
      n_siblings: number | null;
      n_tender_open: number | null;
      n_placed_here_only: number | null;
      n_unplaced_office: number | null;
    }[]
  >`
    select p.place_id, p.tier, p.name_bn, p.name_en, p.slug, p.population, p.has_outline,
           s.n_works, s.taka::text as taka, s.n_works_fy, s.taka_fy::text as taka_fy, s.n_works_prev_fy,
           s.taka_prev_fy::text as taka_prev_fy, s.taka_per_person_prev_fy::text as taka_per_person_prev_fy,
           s.rank_in_parent, s.n_siblings, s.n_tender_open, s.n_placed_here_only, s.n_unplaced_office
      from pub.place p left join pub.place_summary s on s.place_id = p.place_id
     where p.parent_id = ${placeId} and p.status = 'current'
     order by p.tier, s.rank_in_parent nulls last, p.name_en`;
  return rows.map((r) => ({
    placeId: r.place_id,
    tier: r.tier as AnyPlaceTier,
    nameBn: r.name_bn,
    nameEn: r.name_en,
    slug: r.slug,
    population: r.population,
    hasOutline: r.has_outline,
    nWorks: r.n_works ?? 0,
    taka: r.taka,
    nWorksFy: r.n_works_fy ?? 0,
    takaFy: r.taka_fy,
    nWorksPrevFy: r.n_works_prev_fy ?? 0,
    takaPrevFy: r.taka_prev_fy,
    takaPerPersonPrevFy: r.taka_per_person_prev_fy,
    rankInParent: r.rank_in_parent,
    nSiblings: r.n_siblings,
    nTenderOpen: r.n_tender_open ?? 0,
    nPlacedHereOnly: r.n_placed_here_only ?? 0,
    nUnplacedOffice: r.n_unplaced_office ?? 0,
  }));
}

/* ───────────── firms and offices of a place, the country and divisions included ───────────── */

export interface PlaceParties {
  firms: TopParty[];
  offices: TopParty[];
}

/**
 * The firms holding the most contract value and the offices buying the most among a place's
 * works. District and below: getTopFirms / getTopOffices. A division adds up its districts' works
 * (about 1 s on a cold cache, then kept until the next rebuild). The country: every firm and
 * office, from their own totals.
 */
export async function getPlaceParties(placeId: string, limit = 8): Promise<PlaceParties> {
  const place = await getPlace(placeId);
  if (!place) return { firms: [], offices: [] };
  if (place.tier === 'national') {
    return memo(`parties:BD:${limit}`, async () => {
      const [firms, offices] = await Promise.all([
        sql<{ id: string; name: string; n: number; taka: string | null }[]>`
          select firm_id::text as id, name, n_contracts as n, total_taka::text as taka
            from pub.firm order by total_taka desc nulls last limit ${limit}`,
        sql<{ id: string; name: string; n: number; taka: string | null }[]>`
          select office_id::text as id, name, n_works as n, total_taka::text as taka
            from pub.office order by total_taka desc nulls last limit ${limit}`,
      ]);
      return { firms: firms.map(party), offices: offices.map(party) };
    });
  }
  if (place.tier === 'division') {
    return memo(`parties:${placeId}:${limit}`, async () => {
      const works = sql`select distinct wp.work_id from pub.work_place wp
        where wp.district_id in (select place_id from pub.place where division_id = ${placeId} and tier = 'district')`;
      const [firms, offices] = await Promise.all([
        sql<{ id: string; name: string; n: number; taka: string | null }[]>`
          select f.firm_id::text as id, f.name, t.n, t.taka::text as taka
            from (select w.firm_id, count(*)::int as n, sum(w.contract_taka) as taka
                    from (${works}) x join pub.work w on w.work_id = x.work_id
                   where w.firm_id is not null group by w.firm_id order by taka desc nulls last limit ${limit}) t
            join pub.firm f on f.firm_id = t.firm_id order by t.taka desc nulls last`,
        sql<{ id: string; name: string; n: number; taka: string | null }[]>`
          select o.office_id::text as id, o.name, t.n, t.taka::text as taka
            from (select w.office_id, count(*)::int as n, sum(w.value_taka) as taka
                    from (${works}) x join pub.work w on w.work_id = x.work_id
                   where w.office_id is not null group by w.office_id order by taka desc nulls last limit ${limit}) t
            join pub.office o on o.office_id = t.office_id order by t.taka desc nulls last`,
      ]);
      return { firms: firms.map(party), offices: offices.map(party) };
    });
  }
  const [firms, offices] = await Promise.all([getTopFirms(placeId, limit), getTopOffices(placeId, limit)]);
  return { firms, offices };
}

function party(r: { id: string; name: string; n: number | null; taka: string | null }): TopParty {
  return { id: r.id, name: r.name, nWorks: r.n ?? 0, taka: r.taka };
}

/* ───────────── firms and offices: their works by stage, year and district ───────────── */

export interface StageCount {
  stage: StageKey;
  n: number;
}

export interface AreaCount {
  place: PlaceRef;
  n: number;
  taka: string | null;
}

/** A dominant-firm indicator (docs/SPEC.md §7) as it concerns one firm or one office. */
export interface DominantNote {
  fiscalYear: string;
  firm: { id: string; name: string };
  office: { id: string; name: string };
  /** 0–1 */
  share: number;
  firmTaka: string | null;
  officeTaka: string | null;
  firmContracts: number | null;
  officeContracts: number | null;
  /** The record the numbers come from (a contract of that firm for that office). */
  recordId: string;
}

interface Profile {
  byYear: FirmYear[];
  stages: StageCount[];
  /** Districts holding the works, most works first (the most precise place's district). */
  districts: AreaCount[];
  /** Works (or contracts) whose place was not stated. */
  unplaced: { n: number; taka: string | null };
  dominant: DominantNote[];
}

export interface FirmProfile extends Profile {
  /** The offices it holds the most contract value with. */
  offices: TopParty[];
  nOffices: number;
}

export interface OfficeProfile extends Profile {
  /** The firms holding the most of its contract value. */
  firms: TopParty[];
  nFirms: number;
}

type StageRow = { stage: string; overdue: boolean; status_published: boolean; past: boolean; n: number };

/** Feed stages (glossary feedStage: overdue, completion not published) added up from grouped rows. */
function toStageCounts(rows: StageRow[], today: string): StageCount[] {
  const counts = new Map<StageKey, number>();
  for (const r of rows) {
    if (!isStage(r.stage)) continue;
    // `past` stands in for the planned completion: before today or not.
    const key = feedStage({ stage: r.stage, overdue: r.overdue, statusPublished: r.status_published, plannedCompletion: r.past ? '0000-01-01' : null }, today);
    counts.set(key, (counts.get(key) ?? 0) + r.n);
  }
  return [...counts].map(([stage, n]) => ({ stage, n }));
}

type AreaRow = { district_id: string | null; tier: string | null; name_bn: string | null; name_en: string | null; slug: string | null; n: number; taka: string | null };

function toAreas(rows: AreaRow[]): Pick<Profile, 'districts' | 'unplaced'> {
  const unplaced = rows.find((r) => r.district_id === null);
  return {
    districts: rows
      .filter((r) => r.district_id !== null && r.name_bn !== null)
      .map((r) => ({
        place: { placeId: r.district_id!, tier: (r.tier ?? 'district') as AnyPlaceTier, nameBn: r.name_bn!, nameEn: r.name_en ?? '', slug: r.slug ?? '' },
        n: r.n,
        taka: r.taka,
      }))
      .sort((a, b) => b.n - a.n || a.place.nameEn.localeCompare(b.place.nameEn)),
    unplaced: { n: unplaced?.n ?? 0, taka: unplaced?.taka ?? null },
  };
}

type DominantRow = { detail: Record<string, unknown>; record_id: string; firm_name: string | null; office_name: string | null };

function toDominant(rows: DominantRow[]): DominantNote[] {
  const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : null);
  const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
  return rows
    .map((r) => ({
      fiscalYear: str(r.detail.fiscal_year) ?? 'unknown',
      firm: { id: str(r.detail.firm_id) ?? '', name: r.firm_name ?? '' },
      office: { id: str(r.detail.office_id) ?? '', name: r.office_name ?? '' },
      share: num(r.detail.firm_share) ?? 0,
      firmTaka: str(r.detail.firm_taka),
      officeTaka: str(r.detail.office_taka),
      firmContracts: num(r.detail.firm_contracts),
      officeContracts: num(r.detail.office_contracts),
      recordId: r.record_id,
    }))
    .sort((a, b) => b.fiscalYear.localeCompare(a.fiscalYear) || b.share - a.share);
}

/**
 * A firm's contracts (`record.firm_id`, kind contract) by fiscal year, by the stage of their work,
 * by district, the offices it works for, and the dominant-firm notes on its works. Counted by
 * contract, so the years add up to `firm.n_contracts` and `firm.total_taka`. Kept until the next
 * rebuild (the busiest firm takes about 0.1 s).
 */
export async function getFirmProfile(firmId: string, options: { offices?: number } = {}): Promise<FirmProfile | null> {
  const id = parseNumericId(firmId);
  if (!id) return null;
  const limit = options.offices ?? 8;
  const today = feedClock().today;
  return memo(`firm-profile:${id}:${limit}:${today}`, async () => {
    const contracts = sql`select r.work_id, r.value_taka, r.fiscal_year, r.office_id from pub.record r where r.firm_id = ${id} and r.kind = 'contract'`;
    const [byYear, stages, areas, offices, nOffices, dominant] = await Promise.all([
      sql<{ fy: string; n: number; taka: string | null }[]>`
        select coalesce(c.fiscal_year, 'unknown') as fy, count(*)::int as n, sum(c.value_taka)::text as taka
          from (${contracts}) c group by 1 order by 1`,
      sql<StageRow[]>`
        select w.stage, coalesce(w.overdue, false) as overdue, coalesce(w.status_published, false) as status_published,
               coalesce(w.planned_completion < ${today}::date, w.anchor_record_id like 'L-%') as past, count(*)::int as n
          from (${contracts}) c join pub.work w on w.work_id = c.work_id group by 1, 2, 3, 4`,
      sql<AreaRow[]>`
        select w.district_id, p.tier, p.name_bn, p.name_en, p.slug, count(*)::int as n, sum(c.value_taka)::text as taka
          from (${contracts}) c join pub.work w on w.work_id = c.work_id left join pub.place p on p.place_id = w.district_id
         group by 1, 2, 3, 4, 5`,
      sql<{ id: string; name: string; n: number; taka: string | null }[]>`
        select o.office_id::text as id, o.name, t.n, t.taka::text as taka
          from (select c.office_id, count(*)::int as n, sum(c.value_taka) as taka from (${contracts}) c
                 where c.office_id is not null group by 1 order by 3 desc nulls last limit ${limit}) t
          join pub.office o on o.office_id = t.office_id order by t.taka desc nulls last`,
      sql<{ n: number }[]>`select count(distinct c.office_id)::int as n from (${contracts}) c`,
      sql<DominantRow[]>`
        select distinct on (i.detail ->> 'office_id', i.detail ->> 'fiscal_year') i.detail, i.record_id, f.name as firm_name, o.name as office_name
          from pub.work w join pub.indicator i on i.work_id = w.work_id and i.code = 'dominant_firm'
          left join pub.firm f on f.firm_id = (i.detail ->> 'firm_id')::bigint
          left join pub.office o on o.office_id = (i.detail ->> 'office_id')::bigint
         where w.firm_id = ${id} and i.detail ->> 'firm_id' = ${id}
         order by i.detail ->> 'office_id', i.detail ->> 'fiscal_year', i.record_id`,
    ]);
    return {
      byYear: byYear.map((r) => ({ fiscalYear: r.fy, nWorks: r.n, taka: r.taka })),
      stages: toStageCounts(stages, today),
      ...toAreas(areas),
      offices: offices.map(party),
      nOffices: nOffices[0]?.n ?? 0,
      dominant: toDominant(dominant),
    };
  });
}

/**
 * An office's works (`work.office_id`) by fiscal year, stage and district, the firms holding most
 * of its contract value (by contract), and the dominant-firm notes for its years. Kept until the
 * next rebuild (the busiest office takes about 0.1 s).
 */
export async function getOfficeProfile(officeId: string, options: { firms?: number } = {}): Promise<OfficeProfile | null> {
  const id = parseNumericId(officeId);
  if (!id) return null;
  const limit = options.firms ?? 8;
  const today = feedClock().today;
  return memo(`office-profile:${id}:${limit}:${today}`, async () => {
    const [byYear, stages, areas, firms, nFirms, dominant] = await Promise.all([
      sql<{ fy: string; n: number; taka: string | null }[]>`
        select coalesce(fiscal_year, 'unknown') as fy, count(*)::int as n, sum(value_taka)::text as taka
          from pub.work where office_id = ${id} group by 1 order by 1`,
      sql<StageRow[]>`
        select stage, coalesce(overdue, false) as overdue, coalesce(status_published, false) as status_published,
               coalesce(planned_completion < ${today}::date, anchor_record_id like 'L-%') as past, count(*)::int as n
          from pub.work where office_id = ${id} group by 1, 2, 3, 4`,
      sql<AreaRow[]>`
        select w.district_id, p.tier, p.name_bn, p.name_en, p.slug, count(*)::int as n, sum(w.value_taka)::text as taka
          from pub.work w left join pub.place p on p.place_id = w.district_id
         where w.office_id = ${id} group by 1, 2, 3, 4, 5`,
      sql<{ id: string; name: string; n: number; taka: string | null }[]>`
        select f.firm_id::text as id, f.name, t.n, t.taka::text as taka
          from (select r.firm_id, count(*)::int as n, sum(r.value_taka) as taka from pub.record r
                 where r.office_id = ${id} and r.kind = 'contract' and r.firm_id is not null
                 group by 1 order by 3 desc nulls last limit ${limit}) t
          join pub.firm f on f.firm_id = t.firm_id order by t.taka desc nulls last`,
      sql<{ n: number }[]>`select count(distinct firm_id)::int as n from pub.record where office_id = ${id} and kind = 'contract'`,
      sql<DominantRow[]>`
        select distinct on (i.detail ->> 'fiscal_year', i.detail ->> 'firm_id') i.detail, i.record_id, f.name as firm_name, o.name as office_name
          from pub.work w join pub.indicator i on i.work_id = w.work_id and i.code = 'dominant_firm'
          left join pub.firm f on f.firm_id = (i.detail ->> 'firm_id')::bigint
          left join pub.office o on o.office_id = (i.detail ->> 'office_id')::bigint
         where w.office_id = ${id} and i.detail ->> 'office_id' = ${id}
         order by i.detail ->> 'fiscal_year', i.detail ->> 'firm_id', i.record_id`,
    ]);
    return {
      byYear: byYear.map((r) => ({ fiscalYear: r.fy, nWorks: r.n, taka: r.taka })),
      stages: toStageCounts(stages, today),
      ...toAreas(areas),
      firms: firms.map(party),
      nFirms: nFirms[0]?.n ?? 0,
      dominant: toDominant(dominant),
    };
  });
}

/* ───────────── outlines drawn small, for the page maps ───────────── */

export interface MapShape extends PlaceRef {
  /** SVG path data in the set's coordinates (relative moves, whole units). */
  d: string;
}

export interface ShapeSet {
  width: number;
  height: number;
  shapes: MapShape[];
  /** The outline of the frame place (the parent, or Bangladesh), drawn under the shapes. */
  frame: string | null;
}

/**
 * Outlines projected into a box `size` units across its longer side (equirectangular, x scaled by
 * the cosine of the middle latitude), simplified to about a unit and snapped to whole units, so a
 * map 240 px wide drawn from size 480 is exact to a quarter pixel and costs a few KB. Shapes are
 * the frame place's current children with an outline, or (`districts`) every district of the
 * country. Kept until the next rebuild.
 */
export async function getShapes(frameId: string, options: { size?: number; districts?: boolean } = {}): Promise<ShapeSet | null> {
  const size = options.size ?? 480;
  const districts = options.districts === true;
  return memo(`shapes:${frameId}:${size}:${districts}`, async () => {
    const frame = await getPlace(frameId);
    if (!frame?.bbox) return null;
    const [x0, y0, x1, y1] = frame.bbox;
    const c = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
    const k = size / Math.max((x1 - x0) * c, y1 - y0);
    // Coarse outlines for big frames, the 55 m ones below a district.
    const coarse = districts || frame.tier === 'national' || frame.tier === 'division';
    const geom = coarse ? sql`coalesce(p.geom_z6, p.geom_z9, p.geom)` : sql`coalesce(p.geom_z9, p.geom)`;
    const tolerance = Math.max(size / 320, 0.6);
    const path = sql`st_assvg(st_snaptogrid(st_simplifypreservetopology(
        st_affine(${geom}, ${k * c}::float8, 0, 0, ${k}::float8, ${-x0 * k * c}::float8, ${-y1 * k}::float8), ${tolerance}::float8), 1), 1, 0)`;
    const where = districts ? sql`p.tier = 'district'` : sql`p.parent_id = ${frameId}`;
    const [shapes, frameRows] = await Promise.all([
      sql<{ place_id: string; tier: string; name_bn: string; name_en: string; slug: string; d: string | null }[]>`
        select p.place_id, p.tier, p.name_bn, p.name_en, p.slug, ${path} as d
          from pub.place p where ${where} and p.status = 'current' and p.has_outline order by p.place_id`,
      sql<{ d: string | null }[]>`select ${path} as d from pub.place p where p.place_id = ${frameId} and p.has_outline`,
    ]);
    return {
      width: Math.round((x1 - x0) * c * k),
      height: Math.round((y1 - y0) * k),
      shapes: shapes
        .filter((s) => s.d && s.d.length > 0)
        .map((s) => ({ placeId: s.place_id, tier: s.tier as AnyPlaceTier, nameBn: s.name_bn, nameEn: s.name_en, slug: s.slug, d: s.d! })),
      frame: frameRows[0]?.d || null,
    };
  });
}
