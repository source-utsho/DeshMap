// Works: a place's feed by section (docs/SPEC.md §2), one work with everything about it
// (docs/SPEC.md §3), and the works of a firm or an office.
//
// Every list pages by keyset (./cursor.ts) over an index the build makes for exactly that list
// (docs/DATA.md "Search and indexes"); the cards are then loaded by primary key (./card.ts).
// Measured with EXPLAIN ANALYZE on the busiest places: docs/ARCHITECTURE.md "Data layer".

import 'server-only';
import type { Fragment } from 'postgres';
import { placeKey } from '../contrib/confirm';
import { keyOfPlace, withSiteAnswers } from '../contrib/sites';
import { citizenPlacesForRecords } from '../contrib/store';
import { sql } from '../db';
import { isIndicatorCode, isPrecision, isRecordKind, isValueKind, type IndicatorCode, type Precision, type RecordKind, type StageKey, type ValueKind } from '../i18n/glossary';
import { parseNumericId } from '../ids';
import { parseRecordId } from '../ids/record';
import { basisOf, parseHow, parseStretch, type Basis, type LocHow } from '../loc/how';
import { loadCards, loadCardsAligned, type ScanRow } from './card';
import { decodeCursor, encodeCursor, type Cursor } from './cursor';
import { openCursor, sealCursor } from './cursor-seal';
import { feedFiltersToParams, hasWorkFilters, type FeedFilters } from './filters';
import { headlineHere } from './headline-here';
import { publishedDetail } from './record-detail';
import { getPlace, getPlaceAncestors } from './places';
import {
  combinedParts,
  feedClock,
  mainSections,
  sectionParts,
  type FeedClock,
  type FeedSectionKey,
  type MainSectionKey,
  type SectionPart,
} from './sections';
import type { FeedPlace, FeedSection, GeoJsonGeometry, Page, PlaceFeed, PlaceRef, PlanStale, WorkCardData } from './types';

export type { FeedPlace, FeedSection, PlaceFeed };

/* ───────────────────────── scopes: which rows of work_place a feed reads ───────────────────────── */

type ScopeColumn = 'district_id' | 'upazila_id' | 'union_id';

/** One index range: `work_place (<column>, stage, sort_date desc nulls last, work_id)`. */
interface ScopeOne {
  kind: 'one';
  column: ScopeColumn;
  id: string;
  /** Only rows at this precision: "also somewhere in …" (P4 for an upazila, P5 for a district). */
  precision?: number;
  /** Only rows not inside any union or pourashava (the upazila-level rows of an upazila). */
  unionIsNull?: boolean;
}

/** Several districts merged (a division, the country). `unplaced` adds the rows with no district (P6). */
interface ScopeMany {
  kind: 'many';
  districtIds: string[];
  unplaced: boolean;
}

type Scope = ScopeOne | ScopeMany;

/** Where a scan stopped, inside one part. */
interface Key {
  d: string | null;
  w: string;
}

/** How many rows a filtered scan reads before it hands back what it found (and where to go on). */
const FILTER_SCAN = 600;
const FILTER_SCAN_MANY = 300;

function scopeCondition(scope: ScopeOne): Fragment {
  const column =
    scope.column === 'district_id' ? sql`wp.district_id = ${scope.id}` : scope.column === 'upazila_id' ? sql`wp.upazila_id = ${scope.id}` : sql`wp.union_id = ${scope.id}`;
  return sql`${column}
    ${scope.precision !== undefined ? sql`and wp.precision = ${scope.precision}` : sql``}
    ${scope.unionIsNull ? sql`and wp.union_id is null` : sql``}`;
}

/**
 * The stage, the date window and where to continue. Descending parts read the dated rows first and
 * the undated ones (`sort_date is null`) last; `phase` says which of the two this query reads.
 */
function partCondition(part: SectionPart, after: Key | null, phase: 'dated' | 'undated' | 'all'): Fragment {
  const window = sql`${part.from ? sql`and wp.sort_date >= ${part.from}` : sql``} ${part.to ? sql`and wp.sort_date <= ${part.to}` : sql``}`;
  if (part.order === 'asc') {
    const cursor = after?.d ? sql`and wp.sort_date >= ${after.d} and (wp.sort_date > ${after.d} or wp.work_id < ${after.w})` : sql``;
    return sql`wp.stage = ${part.stage} ${window} ${cursor}`;
  }
  if (phase === 'undated') {
    return sql`wp.stage = ${part.stage} and wp.sort_date is null ${after && after.d === null ? sql`and wp.work_id > ${after.w}` : sql``}`;
  }
  const cursor = after?.d ? sql`and wp.sort_date <= ${after.d} and (wp.sort_date < ${after.d} or wp.work_id > ${after.w})` : sql``;
  return sql`wp.stage = ${part.stage} ${window} ${cursor} ${phase === 'dated' ? sql`and wp.sort_date is not null` : sql``}`;
}

/** The order of the feed index, read forwards (newest first) or backwards (soonest first). */
function orderBy(order: 'asc' | 'desc', alias: 'wp' | 'x' | 'z', withPrecision = false): Fragment {
  if (alias === 'wp') {
    return order === 'desc'
      ? sql`order by wp.sort_date desc nulls last, wp.work_id ${withPrecision ? sql`, wp.precision` : sql``}`
      : sql`order by wp.sort_date asc nulls first, wp.work_id desc ${withPrecision ? sql`, wp.precision` : sql``}`;
  }
  if (alias === 'x') return order === 'desc' ? sql`order by x.sort_date desc nulls last, x.work_id` : sql`order by x.sort_date asc nulls first, x.work_id desc`;
  return order === 'desc' ? sql`order by z.sort_date desc nulls last, z.work_id` : sql`order by z.sort_date asc nulls first, z.work_id desc`;
}

interface KeyRow {
  work_id: string;
  sort_date: string | null;
  place_id: string | null;
  precision: number | null;
  stage: string;
}

/** Up to `n` distinct works of one part after `after`, in feed order, reading one query. */
async function scanQuery(scope: Scope, part: SectionPart, after: Key | null, phase: 'dated' | 'undated' | 'all', n: number): Promise<KeyRow[]> {
  const cond = partCondition(part, after, phase);
  if (scope.kind === 'one') {
    // DISTINCT ON keeps one row per work: a work placed in two unions of an upazila has two rows
    // there, with the same sort key, side by side in the index.
    return sql<KeyRow[]>`
      select distinct on (wp.sort_date, wp.work_id)
             wp.work_id::text as work_id, wp.sort_date::text as sort_date, wp.place_id, wp.precision, wp.stage
        from pub.work_place wp
       where ${scopeCondition(scope)} and ${cond}
       ${orderBy(part.order, 'wp', true)}
       limit ${n}`;
  }
  // A division or the country: the first n of every district (index-only scans), merged.
  // A work placed in two districts comes from both; DISTINCT ON keeps it once.
  return sql<KeyRow[]>`
    select z.sort_date::text as sort_date, z.work_id::text as work_id, null::text as place_id, null::int as precision, z.stage
      from (
        select distinct on (x.sort_date, x.work_id) x.sort_date, x.work_id, x.stage
          from (
            select y.* from unnest(${scope.districtIds}::text[]) as s(id)
            cross join lateral (
              select wp.sort_date, wp.work_id, wp.stage from pub.work_place wp
               where wp.district_id = s.id and ${cond}
               ${orderBy(part.order, 'wp')} limit ${n}) y
            ${
              scope.unplaced
                ? sql`union all (select wp.sort_date, wp.work_id, wp.stage from pub.work_place wp
                         where wp.district_id is null and ${cond} ${orderBy(part.order, 'wp')} limit ${n})`
                : sql``
            }
          ) x
         ${orderBy(part.order, 'x')}
         limit ${n}) z
     ${orderBy(part.order, 'z')}`;
}

/** Up to `n` distinct works of one part after `after`, dated rows first, then the undated. */
async function scanKeys(scope: Scope, part: SectionPart, after: Key | null, n: number): Promise<KeyRow[]> {
  if (part.order === 'asc') return scanQuery(scope, part, after, 'all', n);
  if (!after) return scanQuery(scope, part, null, 'all', n);
  if (after.d === null) return scanQuery(scope, part, after, 'undated', n);
  const dated = await scanQuery(scope, part, after, 'dated', n);
  // A window (from/to) never holds undated rows.
  if (dated.length >= n || part.from || part.to) return dated;
  return [...dated, ...(await scanQuery(scope, part, null, 'undated', n - dated.length))];
}

function keyOf(row: KeyRow): Key {
  return { d: row.sort_date, w: row.work_id };
}

/** The ids among these that pass the work-level filters (type, fiscal year, value). */
async function passWorkFilters(ids: string[], filters: FeedFilters): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await sql<{ work_id: string }[]>`
    select w.work_id::text as work_id from pub.work w where w.work_id = any(${ids}::bigint[]) and ${workFilterCondition(filters)}`;
  return new Set(rows.map((r) => r.work_id));
}

/**
 * One part, one page: up to `limit` rows after `after`, and the key to continue from inside this
 * part (null when the part is done). With work-level filters the scan reads at most FILTER_SCAN
 * rows: a rare filter returns a short (even empty) page with a key to go on, never a slow one.
 */
async function scanPart(scope: Scope, part: SectionPart, filters: FeedFilters, after: Key | null, limit: number): Promise<{ rows: KeyRow[]; next: Key | null }> {
  if (!hasWorkFilters(filters)) {
    const rows = await scanKeys(scope, part, after, limit + 1);
    return rows.length > limit ? { rows: rows.slice(0, limit), next: keyOf(rows[limit - 1]) } : { rows, next: null };
  }
  const budget = scope.kind === 'one' ? FILTER_SCAN : FILTER_SCAN_MANY;
  const scanned = await scanKeys(scope, part, after, budget);
  const pass = await passWorkFilters(
    scanned.map((r) => r.work_id),
    filters,
  );
  const matched = scanned.filter((r) => pass.has(r.work_id));
  if (matched.length > limit) return { rows: matched.slice(0, limit), next: keyOf(matched[limit - 1]) };
  if (scanned.length >= budget) return { rows: matched, next: keyOf(scanned[scanned.length - 1]) };
  return { rows: matched, next: null };
}

/** Reads the parts of a section in turn from `cursor` until `limit` rows (or the end). */
async function pageParts(scope: Scope, parts: SectionPart[], filters: FeedFilters, cursor: Cursor | null, limit: number): Promise<{ rows: KeyRow[]; next: Cursor | null }> {
  let p = cursor?.p ?? 0;
  let after: Key | null = cursor && cursor.w !== '0' ? { d: cursor.d, w: cursor.w } : null;
  const rows: KeyRow[] = [];
  while (p < parts.length) {
    const result = await scanPart(scope, parts[p], filters, after, limit - rows.length);
    rows.push(...result.rows);
    if (result.next) return { rows, next: { p, ...result.next } };
    p += 1;
    after = null;
    // The part ended exactly at a full page: the next page starts at the next part.
    if (rows.length >= limit) return { rows, next: p < parts.length ? { p, d: null, w: '0' } : null };
  }
  return { rows, next: null };
}

/** At most 1,000 works of an unfiltered single-place section, counted from the index alone. */
const COUNT_CAP = 1000;

async function countPart(scope: ScopeOne, part: SectionPart): Promise<number> {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from (
      select distinct wp.sort_date, wp.work_id from pub.work_place wp
       where ${scopeCondition(scope)} and ${partCondition(part, null, 'all')}
       ${orderBy(part.order, 'wp')}
       limit ${COUNT_CAP + 1}) x`;
  return row.n;
}

/* ───────────────────────── a place's feed ───────────────────────── */

interface SectionPlan {
  key: FeedSectionKey;
  place: PlaceRef | null;
  scope: Scope;
  parts: SectionPart[];
  /** Read from pub.work by office district instead of work_place (the `unplaced` section). */
  unplacedDistrict?: string;
}

interface PlaceRow extends FeedPlace {
  status: string;
}

async function districtIdsOf(place: FeedPlace): Promise<string[]> {
  const rows =
    place.tier === 'national'
      ? await sql<{ place_id: string }[]>`select place_id from pub.place where tier = 'district' and status = 'current' order by place_id`
      : await sql<{ place_id: string }[]>`select place_id from pub.place where tier = 'district' and status = 'current' and parent_id = ${place.placeId} order by place_id`;
  return rows.map((r) => r.place_id);
}

async function placeRef(placeId: string | null): Promise<PlaceRef | null> {
  if (!placeId) return null;
  const p = await getPlace(placeId);
  return p ? { placeId: p.placeId, tier: p.tier, nameBn: p.nameBn, nameEn: p.nameEn, slug: p.slug } : null;
}

/** Which sections a place has and how each is read. */
async function planFeed(place: FeedPlace, filters: FeedFilters, clock: FeedClock): Promise<SectionPlan[]> {
  const main = mainSections(filters);
  const mainPlans = (scope: Scope): SectionPlan[] => main.map((key) => ({ key, place: null, scope, parts: sectionParts(key, clock) }));

  switch (place.tier) {
    case 'national':
      return mainPlans({ kind: 'many', districtIds: await districtIdsOf(place), unplaced: true });
    case 'division':
      return mainPlans({ kind: 'many', districtIds: await districtIdsOf(place), unplaced: false });
    case 'district':
      return [
        ...mainPlans({ kind: 'one', column: 'district_id', id: place.placeId }),
        { key: 'unplaced', place: null, scope: { kind: 'one', column: 'district_id', id: place.placeId }, parts: [], unplacedDistrict: place.placeId },
      ];
    case 'upazila':
    case 'city_corporation': {
      const district = await placeRef(place.districtId);
      return [
        ...mainPlans({ kind: 'one', column: 'upazila_id', id: place.placeId }),
        ...(district
          ? [{ key: 'also_district' as const, place: district, scope: { kind: 'one' as const, column: 'district_id' as const, id: district.placeId, precision: 5 }, parts: combinedParts(filters, clock) }]
          : []),
      ];
    }
    case 'union':
    case 'pourashava': {
      const [parent, district] = await Promise.all([placeRef(place.parentId), placeRef(place.districtId)]);
      const plans = mainPlans({ kind: 'one', column: 'union_id', id: place.placeId });
      if (parent && (parent.tier === 'upazila' || parent.tier === 'city_corporation')) {
        plans.push({
          key: 'also_parent',
          place: parent,
          scope: { kind: 'one', column: 'upazila_id', id: parent.placeId, precision: 4, unionIsNull: true },
          parts: combinedParts(filters, clock),
        });
      }
      if (district) {
        plans.push({ key: 'also_district', place: district, scope: { kind: 'one', column: 'district_id', id: district.placeId, precision: 5 }, parts: combinedParts(filters, clock) });
      }
      return plans;
    }
  }
}

/* The `unplaced` section: works an office in this district buys whose place was not stated (P6).
   Read from `work (office_district_id, stage_at desc nulls last) where best_precision = 6`; the
   stage is not in that index, so the scan reads a bounded number of works and filters them. */

const FEED_STAGE_SQL = (today: string) => sql`case when coalesce(w.overdue, false) then 'overdue'
  when w.stage = 'under_way' and not coalesce(w.status_published, false)
       and (w.planned_completion < ${today}::date or (w.planned_completion is null and w.anchor_record_id ~ '^(L|WN|WC|B|BN|MC|MN)-')) then 'completion_unpublished'
  else w.stage end`;

function workFilterCondition(filters: FeedFilters): Fragment {
  const conds = [
    filters.workTypes?.length ? sql`w.work_type = any(${filters.workTypes}::text[])` : null,
    filters.fyFrom ? sql`w.fiscal_year >= ${filters.fyFrom}` : null,
    filters.fyTo ? sql`w.fiscal_year <= ${filters.fyTo}` : null,
    filters.minTaka !== undefined ? sql`w.value_taka >= ${filters.minTaka}` : null,
    filters.maxTaka !== undefined ? sql`w.value_taka <= ${filters.maxTaka}` : null,
  ].filter((c): c is Fragment => c !== null);
  return conds.length ? sql`and`.join(conds) : sql`true`;
}

interface StageAtRow {
  work_id: string;
  d: string | null;
  stage: string;
  ok: boolean;
}

/**
 * Up to `n` works of `pub.work` matching `where`, newest `stage_at` first and undated last, after
 * `after` — the dated ones read by index range, then the undated. `ok` says whether each passes the
 * work-level filters.
 */
async function readByStageAt(where: Fragment, filters: FeedFilters, today: string, after: Key | null, n: number): Promise<StageAtRow[]> {
  const read = (cond: Fragment, m: number) => sql<StageAtRow[]>`
    select w.work_id::text as work_id, w.stage_at::text as d, ${FEED_STAGE_SQL(today)} as stage, (${workFilterCondition(filters)}) as ok
      from pub.work w
     where ${where} and ${cond}
     order by w.stage_at desc nulls last, w.work_id desc
     limit ${m}`;
  if (!after) return read(sql`true`, n);
  if (after.d === null) return read(sql`w.stage_at is null and w.work_id < ${after.w}`, n);
  const dated = await read(sql`w.stage_at <= ${after.d} and (w.stage_at < ${after.d} or w.work_id < ${after.w})`, n);
  if (dated.length >= n) return dated;
  return [...dated, ...(await read(sql`w.stage_at is null`, n - dated.length))];
}

async function pageUnplaced(districtId: string, filters: FeedFilters, clock: FeedClock, cursor: Cursor | null, limit: number): Promise<{ rows: KeyRow[]; next: Cursor | null }> {
  const stages = new Set<string>(mainSections(filters).flatMap((key) => sectionParts(key, clock).map((p) => p.stage)));
  const budget = hasWorkFilters(filters) ? FILTER_SCAN : Math.max(100, 4 * (limit + 1));
  const after = cursor && cursor.w !== '0' ? { d: cursor.d, w: cursor.w } : null;
  const scanned = await readByStageAt(sql`w.office_district_id = ${districtId} and w.best_precision = 6`, filters, clock.today, after, budget);
  const matched = scanned
    .filter((r) => r.ok && stages.has(r.stage))
    .map((r): KeyRow => ({ work_id: r.work_id, sort_date: r.d, place_id: null, precision: 6, stage: r.stage }));
  if (matched.length > limit) {
    const last = matched[limit - 1];
    return { rows: matched.slice(0, limit), next: { p: 0, d: last.sort_date, w: last.work_id } };
  }
  const lastScanned = scanned[scanned.length - 1];
  return { rows: matched, next: scanned.length >= budget && lastScanned ? { p: 0, d: lastScanned.d, w: lastScanned.work_id } : null };
}

async function readSection(plan: SectionPlan, filters: FeedFilters, clock: FeedClock, cursor: Cursor | null, limit: number) {
  return plan.unplacedDistrict ? pageUnplaced(plan.unplacedDistrict, filters, clock, cursor, limit) : pageParts(plan.scope, plan.parts, filters, cursor, limit);
}

async function totalOf(plan: SectionPlan, filters: FeedFilters, summary: Record<string, number | null> | null): Promise<{ total: number | null; capped: boolean }> {
  if (plan.unplacedDistrict || plan.key === 'also_parent' || plan.key === 'also_district') return { total: null, capped: false };
  if (plan.scope.kind === 'many') {
    if (filters.stages?.length || hasWorkFilters(filters) || !summary) return { total: null, capped: false };
    const fromSummary: Partial<Record<FeedSectionKey, string>> = { tender_open: 'n_tender_open', under_way: 'n_under_way', overdue: 'n_overdue', finished_recently: 'n_completed' };
    const column = fromSummary[plan.key];
    return column && summary[column] !== null && summary[column] !== undefined ? { total: Number(summary[column]), capped: false } : { total: null, capped: false };
  }
  if (hasWorkFilters(filters) || plan.parts.length !== 1) return { total: null, capped: false };
  const n = await countPart(plan.scope, plan.parts[0]);
  return n > COUNT_CAP ? { total: COUNT_CAP, capped: true } : { total: n, capped: false };
}

/** Which list a sealed cursor belongs to (./cursor-seal.ts): a cursor of one list opens no other. */
function sectionScope(placeId: string, section: FeedSectionKey, filters: FeedFilters): string {
  return `place:${placeId}:${section}:${feedFiltersToParams(filters).toString()}`;
}

/**
 * Where a list continues, and how many pages it has shown: none for the first page, null for a
 * cursor that is not a live one of this list (forged, edited, past its depth: the list has ended).
 */
function continueFrom(cursor: string | null | undefined, scope: string): { after: Cursor | null; depth: number } | null {
  if (!cursor) return { after: null, depth: 0 };
  const opened = openCursor(cursor, scope);
  const after = opened && decodeCursor(opened.raw);
  return opened && after ? { after, depth: opened.depth } : null;
}

const NO_PAGE: Page<WorkCardData> = { items: [], nextCursor: null };

/** A page after page `depth - 1`: its cursor sealed, or the list's end said when it is as deep as it goes. */
function sealedPage(items: WorkCardData[], raw: string | null, scope: string, depth: number): Page<WorkCardData> {
  const nextCursor = sealCursor(raw, scope, depth);
  return raw && !nextCursor ? { items, nextCursor, ended: true } : { items, nextCursor };
}

function toScanRows(rows: KeyRow[], keepPlace: boolean): ScanRow[] {
  return rows.map((r) => ({ workId: r.work_id, placeId: keepPlace ? r.place_id : null, precision: keepPlace ? r.precision : null, stage: r.stage }));
}

export interface FeedOptions {
  filters?: FeedFilters;
  /** Cards per section on the first load. Default 5. */
  limit?: number;
  now?: Date;
}

async function feedPlace(placeId: string): Promise<PlaceRow | null> {
  const p = await getPlace(placeId);
  if (!p) return null;
  return { placeId: p.placeId, tier: p.tier, nameBn: p.nameBn, nameEn: p.nameEn, slug: p.slug, parentId: p.parentId, districtId: p.districtId, status: p.status };
}

/**
 * A place's feed: its sections in the order of docs/SPEC.md §2, each with its first `limit` cards
 * and a cursor for the rest (getFeedPage / GET /api/feed). Sections with no works are left out,
 * except "tender open now", whose emptiness is itself worth saying. Null for an unknown place.
 */
export async function getPlaceFeed(placeId: string, options: FeedOptions = {}): Promise<PlaceFeed | null> {
  const filters = options.filters ?? {};
  const limit = options.limit ?? 5;
  const clock = feedClock(options.now);
  const place = await feedPlace(placeId);
  if (!place) return null;
  const plans = await planFeed(place, filters, clock);
  const summary =
    place.tier === 'national' || place.tier === 'division'
      ? ((await sql<Record<string, number | null>[]>`
          select n_tender_open, n_under_way - coalesce(n_overdue, 0) as n_under_way, n_overdue, n_completed from pub.place_summary where place_id = ${place.placeId}`)[0] ?? null)
      : null;

  const read = await Promise.all(
    plans.map(async (plan) => {
      const [page, total] = await Promise.all([readSection(plan, filters, clock, null, limit), totalOf(plan, filters, summary)]);
      return { plan, page, total };
    }),
  );
  const cards = await loadCardsAligned(
    read.flatMap(({ plan, page }) => toScanRows(page.rows, plan.scope.kind === 'one' && !plan.unplacedDistrict)),
    clock.today,
  );

  const sections: FeedSection[] = [];
  let i = 0;
  for (const { plan, page, total } of read) {
    const items = page.rows
      .map(() => cards[i++])
      .filter((c): c is WorkCardData => c !== null)
      .map((c) => inPlace(c, plan, place));
    if (items.length === 0 && plan.key !== 'tender_open') continue;
    sections.push({
      key: plan.key,
      place: plan.place,
      items,
      // The first view is page 1 of the section's list.
      nextCursor: page.next ? sealCursor(encodeCursor(page.next), sectionScope(place.placeId, plan.key, filters), 1) : null,
      total: total.total,
      totalCapped: total.capped,
    });
  }
  const { status: _status, ...feedPlaceOut } = place;
  void _status;
  return { place: feedPlaceOut, sections, filters, fiscalYear: clock.fiscalYear };
}

/** The next page of one section of a place's feed. Null for an unknown place or a section the place does not have. */
export async function getFeedPage(
  placeId: string,
  section: FeedSectionKey,
  options: { filters?: FeedFilters; cursor?: string | null; limit?: number; now?: Date } = {},
): Promise<Page<WorkCardData> | null> {
  const filters = options.filters ?? {};
  const clock = feedClock(options.now);
  const place = await feedPlace(placeId);
  if (!place) return null;
  const plan = (await planFeed(place, filters, clock)).find((p) => p.key === section);
  if (!plan) return null;
  const scope = sectionScope(place.placeId, section, filters);
  const from = continueFrom(options.cursor, scope);
  if (!from) return NO_PAGE;
  const page = await readSection(plan, filters, clock, from.after, options.limit ?? 20);
  const items = (await loadCards(toScanRows(page.rows, plan.scope.kind === 'one' && !plan.unplacedDistrict), clock.today)).map((c) => inPlace(c, plan, place));
  return sealedPage(items, page.next ? encodeCursor(page.next) : null, scope, from.depth + 1);
}

/**
 * A card in its place's own feed names that place in its headline (./headline-here.ts); in a
 * section of a larger place ("এ ছাড়া গাজীপুর জেলার কোথাও" in Kapasia's feed), that larger place
 * (review round 6: Kapasia's district works read "চট্টগ্রাম ও আরও ১১টি জেলায় …").
 */
function inPlace(card: WorkCardData, plan: SectionPlan, place: PlaceRow): WorkCardData {
  if (plan.unplacedDistrict) return card;
  const h = headlineHere(card, plan.place ?? place);
  return h.headlineBn === card.headlineBn && h.headlineEn === card.headlineEn ? card : { ...card, ...h };
}

/* ───────────────────────── works of a firm, of an office ───────────────────────── */

/** The works a firm holds the (largest) contract of, newest signing first. `work (firm_id, signed_at desc)`. */
export async function getWorksByFirm(firmId: string, options: { cursor?: string | null; limit?: number; now?: Date } = {}): Promise<Page<WorkCardData>> {
  const id = parseNumericId(firmId);
  if (!id) return { items: [], nextCursor: null };
  const limit = options.limit ?? 20;
  const scope = `firm:${id}`;
  const from = continueFrom(options.cursor, scope);
  if (!from) return NO_PAGE;
  const after = from.after;
  const rows = await sql<{ work_id: string; d: string | null }[]>`
    select w.work_id::text as work_id, w.signed_at::text as d from pub.work w
     where w.firm_id = ${id} ${after?.d ? sql`and w.signed_at <= ${after.d} and (w.signed_at, w.work_id) < (${after.d}::date, ${after.w}::bigint)` : sql``}
     order by w.signed_at desc, w.work_id desc
     limit ${limit + 1}`;
  const page = rows.slice(0, limit);
  const items = await loadCards(page.map((r) => ({ workId: r.work_id })), feedClock(options.now).today);
  const last = page[page.length - 1];
  return sealedPage(items, rows.length > limit && last ? encodeCursor({ p: 0, d: last.d, w: last.work_id }) : null, scope, from.depth + 1);
}

/** The works an office buys, newest stage first (undated last). `work (office_id, stage_at desc nulls last)`. */
export async function getWorksByOffice(officeId: string, options: { cursor?: string | null; limit?: number; now?: Date } = {}): Promise<Page<WorkCardData>> {
  const id = parseNumericId(officeId);
  if (!id) return { items: [], nextCursor: null };
  const limit = options.limit ?? 20;
  const today = feedClock(options.now).today;
  const scope = `office:${id}`;
  const from = continueFrom(options.cursor, scope);
  if (!from) return NO_PAGE;
  const after = from.after;
  const rows = await readByStageAt(sql`w.office_id = ${id}`, {}, today, after && after.w !== '0' ? { d: after.d, w: after.w } : null, limit + 1);
  const page = rows.slice(0, limit);
  const items = await loadCards(page.map((r) => ({ workId: r.work_id })), today);
  const last = page[page.length - 1];
  return sealedPage(items, rows.length > limit && last ? encodeCursor({ p: 0, d: last.d, w: last.work_id }) : null, scope, from.depth + 1);
}

/* ───────────────────────── one work, whole ───────────────────────── */

/** Every published field of one source record (docs/DATA.md §2: all of it may be shown). */
export interface WorkRecord {
  recordId: string;
  kind: RecordKind;
  sourceUrl: string | null;
  titleEn: string | null;
  titleBn: string | null;
  description: string | null;
  ministry: string | null;
  organization: string | null;
  officeName: string | null;
  officeId: string | null;
  procurementNature: string | null;
  procurementMethod: string | null;
  fundingSource: string | null;
  developmentPartner: string | null;
  projectCode: string | null;
  projectName: string | null;
  packageNo: string | null;
  tenderId: string | null;
  valueTaka: string | null;
  valueKind: ValueKind | null;
  fiscalYear: string | null;
  publishedAt: string | null;
  closesAt: string | null;
  opensAt: string | null;
  signedAt: string | null;
  plannedStart: string | null;
  plannedCompletion: string | null;
  actualEnd: string | null;
  status: string | null;
  firmId: string | null;
  nBids: number | null;
  officialName: string | null;
  officialDesignation: string | null;
  officialPhone: string | null;
  officialEmail: string | null;
  officeAddress: string | null;
  /** Every other published field, keys in English snake_case. */
  detail: Record<string, unknown>;
  syncedAt: string | null;
}

export interface WorkPlace {
  seq: number;
  precision: Precision;
  place: PlaceRef | null;
  /** GeoJSON geometry: a Point for P1, a (Multi)LineString for P2, null otherwise (never a centroid). */
  geometry: GeoJsonGeometry | null;
  roadCode: string | null;
  evidence: string | null;
  confidence: string | null;
  source: string | null;
  /** The record whose text or coordinates gave this place. */
  recordId: string | null;
  differsFromOffice: boolean | null;
  /**
   * For a pin: the union the record's title names when the coordinates fall in another union of
   * the same upazila (review round 5; work_place.named_place_id). The page says both.
   */
  namedPlace?: PlaceRef | null;
  /**
   * Round 2, the location engine (docs/LOCATE.md "What is stored and shown"): the method that gave
   * the row (null: the warehouse's own reading or sharpening), the gazetteer feature, the licence of
   * its geometry, its role (site | delivery | office), a road stretch's stated chainage in metres,
   * the facts behind "how we know where" (src/lib/loc/how.ts), the feature that agrees with a typed
   * pin, and the basis of a pin or line. Absent on a pub built before round 2.
   */
  method?: string | null;
  featureId?: string | null;
  licence?: string | null;
  role?: string | null;
  stretch?: [number, number] | null;
  how?: LocHow | null;
  corroboratedBy?: string | null;
  basis?: Basis | null;
  /**
   * Citizen confirmation (docs/LOCATE.md method 8, src/lib/contrib/sites.ts): the site's key for
   * "Is this the site?" (null: not a site), and the approved answers about it so far.
   */
  placeKey?: string | null;
  confirm?: { yes: number; no: number; notSure: number; outcome: 'open' | 'confirmed' | 'review' | 'disputed' } | null;
}

export interface WorkIndicator {
  code: IndicatorCode;
  /** The record the numbers come from (link it: indicators are never shown without their source). */
  recordId: string | null;
  detail: Record<string, unknown>;
}

export interface WorkFull {
  card: WorkCardData;
  workId: string;
  /** The id this page was asked for, and the work's own address (they differ for a member record). */
  requestedRecordId: string;
  recordId: string;
  titleEn: string | null;
  titleBn: string | null;
  nature: string | null;
  stage: StageKey;
  /** The stage as built, before overdue / completion-not-published are applied. */
  baseStage: string | null;
  stageAt: string | null;
  overdue: boolean;
  statusPublished: boolean;
  /** Planned more than two fiscal years ago, no tender seen (`work.plan_stale`). */
  planStale?: PlanStale | false;
  estimateTaka: string | null;
  contractTaka: string | null;
  ministry: string | null;
  fiscalYear: string | null;
  publishedAt: string | null;
  closesAt: string | null;
  signedAt: string | null;
  plannedCompletion: string | null;
  counts: { records: number; plans: number; tenders: number; contracts: number };
  bestPrecision: Precision;
  /** Division › district › upazila › union of the most precise place (empty when not placed). */
  trail: PlaceRef[];
  officeDistrict: PlaceRef | null;
  records: WorkRecord[];
  places: WorkPlace[];
  indicators: WorkIndicator[];
  firm: { firmId: string; name: string; address: string | null; nContracts: number | null; totalTaka: string | null; debarred: boolean } | null;
  office: {
    officeId: string;
    name: string;
    ministry: string | null;
    organization: string | null;
    districtId: string | null;
    address: string | null;
    nWorks: number | null;
    totalTaka: string | null;
    /** Where the office is, read from its address or name (docs/LOCATE.md method 2); never a site. */
    place?: PlaceRef | null;
    placeEvidence?: string | null;
  } | null;
  /**
   * 'purchase': goods or services with no building site of their own (docs/LOCATE.md method 2);
   * 'site'; null when not read (gate off, a tender newer than the nightly build, a pub before round 2).
   */
  siteKind?: 'site' | 'purchase' | null;
  /** Pins or lines two visitors said are wrong, left out of `places` (docs/LOCATE.md method 8; gate open only). */
  sitesHidden?: number;
  /** The gate of method 8 (app.loc_gate citizen_confirm) is open: answers confirm or hide sites. */
  sitesGateOpen?: boolean;
  /** When the warehouse last read the source pages (the latest of the members). */
  syncedAt: string | null;
  updatedAt: string | null;
}

const KIND_ORDER: Record<string, number> = {
  plan: 0,
  tender: 1,
  contract: 2,
  local_work: 3,
  project: 4,
  // round 2, R1: the approval and the ADP book beside a project; awards published elsewhere after
  // the e-GP contract they are about
  ecnec_approval: 5,
  adp_project: 6,
  aid_project: 7,
  agency_project: 8,
  wb_award: 9,
  wb_contract: 10,
  bppa_award: 11,
  bppa_noa: 12,
  aiib_contract: 13,
  mdb_award: 14,
  relief_order: 15,
  relief_local: 16,
};
const iso = (d: Date | null) => (d ? d.toISOString() : null);

/**
 * The work any member record id belongs to, with its members, places (P1/P2 geometry as GeoJSON),
 * indicators, firm and office. Null when the id is not a record id or not in `pub`.
 */
export async function getWork(recordId: string, options: { now?: Date } = {}): Promise<WorkFull | null> {
  const parsed = parseRecordId(recordId);
  if (!parsed) return null;
  const [ref] = await sql<{ work_id: string }[]>`select work_id::text as work_id from pub.record where record_id = ${parsed.id}`;
  if (!ref) return null;
  const workId = ref.work_id;
  const clock = feedClock(options.now);

  const [workRows, records, places, indicators, [card]] = await Promise.all([
    sql<
      {
        anchor_record_id: string;
        title_en: string | null;
        title_bn: string | null;
        nature: string | null;
        stage: string | null;
        stage_at: string | null;
        overdue: boolean | null;
        status_published: boolean | null;
        estimate_taka: string | null;
        contract_taka: string | null;
        ministry: string | null;
        fiscal_year: string | null;
        published_at: Date | null;
        closes_at: Date | null;
        signed_at: string | null;
        planned_completion: string | null;
        n_records: number | null;
        n_plans: number | null;
        n_tenders: number | null;
        n_contracts: number | null;
        best_precision: number | null;
        district_id: string | null;
        upazila_id: string | null;
        union_id: string | null;
        office_district_id: string | null;
        firm_id: string | null;
        office_id: string | null;
        updated_at: Date | null;
        site_kind: string | null;
      }[]
    >`
      select anchor_record_id, title_en, title_bn, nature, stage, stage_at::text as stage_at, overdue, status_published,
             estimate_taka::text as estimate_taka, contract_taka::text as contract_taka, ministry, fiscal_year,
             published_at, closes_at, signed_at::text as signed_at, planned_completion::text as planned_completion,
             n_records, n_plans, n_tenders, n_contracts, best_precision, district_id, upazila_id, union_id, office_district_id,
             firm_id::text as firm_id, office_id::text as office_id, updated_at,
             -- (read through jsonb: a pub built before round 2 has no such column)
             to_jsonb(w) ->> 'site_kind' as site_kind
        from pub.work w where work_id = ${workId}`,
    sql<
      {
        record_id: string;
        kind: string;
        source_url: string | null;
        title_en: string | null;
        title_bn: string | null;
        description: string | null;
        ministry: string | null;
        organization: string | null;
        office_name: string | null;
        office_id: string | null;
        procurement_nature: string | null;
        procurement_method: string | null;
        funding_source: string | null;
        development_partner: string | null;
        project_code: string | null;
        project_name: string | null;
        package_no: string | null;
        tender_id: string | null;
        value_taka: string | null;
        value_kind: string | null;
        fiscal_year: string | null;
        published_at: Date | null;
        closes_at: Date | null;
        opens_at: Date | null;
        signed_at: string | null;
        planned_start: string | null;
        planned_completion: string | null;
        actual_end: string | null;
        status: string | null;
        firm_id: string | null;
        n_bids: number | null;
        official_name: string | null;
        official_designation: string | null;
        official_phone: string | null;
        official_email: string | null;
        office_address: string | null;
        detail: Record<string, unknown> | null;
        synced_at: Date | null;
      }[]
    >`
      select record_id, kind, source_url, title_en, title_bn, description, ministry, organization, office_name,
             office_id::text as office_id, procurement_nature, procurement_method, funding_source, development_partner,
             project_code, project_name, package_no, tender_id::text as tender_id, value_taka::text as value_taka, value_kind,
             fiscal_year, published_at, closes_at, opens_at, signed_at::text as signed_at, planned_start::text as planned_start,
             planned_completion::text as planned_completion, actual_end::text as actual_end, status, firm_id::text as firm_id,
             n_bids, official_name, official_designation, official_phone, official_email, office_address, detail, synced_at
        from pub.record where work_id = ${workId}`,
    sql<
      {
        seq: number;
        precision: number;
        place_id: string | null;
        tier: string | null;
        name_bn: string | null;
        name_en: string | null;
        slug: string | null;
        geometry: string | null;
        road_code: string | null;
        evidence: string | null;
        confidence: string | null;
        source: string | null;
        record_id: string | null;
        differs_from_office: boolean | null;
        named_place_id: string | null;
        named_tier: string | null;
        named_bn: string | null;
        named_en: string | null;
        named_slug: string | null;
        extra: Record<string, unknown> | null;
      }[]
    >`
      select wp.seq, wp.precision, wp.place_id, p.tier, p.name_bn, p.name_en, p.slug,
             case when wp.precision <= 2 then st_asgeojson(wp.geom, 6) end as geometry,
             wp.road_code, wp.evidence, wp.confidence, wp.source, wp.record_id, wp.differs_from_office,
             n.place_id as named_place_id, n.tier as named_tier, n.name_bn as named_bn, n.name_en as named_en, n.slug as named_slug,
             -- round 2's columns, through jsonb so a pub built before them still reads (docs/LOCATE.md)
             jsonb_build_object('method', to_jsonb(wp) -> 'method', 'feature_id', to_jsonb(wp) -> 'feature_id',
                                'licence', to_jsonb(wp) -> 'licence', 'role', to_jsonb(wp) -> 'role',
                                'stretch_m', to_jsonb(wp) -> 'stretch_m', 'how', to_jsonb(wp) -> 'how',
                                'corroborated_by', to_jsonb(wp) -> 'corroborated_by') as extra
        from pub.work_place wp left join pub.place p on p.place_id = wp.place_id
        -- (read through jsonb: a pub built before review round 5 has no such column)
        left join pub.place n on n.place_id = to_jsonb(wp) ->> 'named_place_id'
       where wp.work_id = ${workId}
       order by wp.precision, wp.seq`,
    sql<{ code: string; record_id: string | null; detail: Record<string, unknown> }[]>`
      select code, record_id, detail from pub.indicator where work_id = ${workId} order by code`,
    loadCards([{ workId }], clock.today),
  ]);
  const w = workRows[0];
  if (!w || !card) return null;
  // Approved citizen pins are P1 places of the work too (docs/DATA.md §5), kept in `app` by record id.
  const citizen = await citizenPlacesForRecords(records.map((r) => r.record_id));
  const citizenPlaces: WorkPlace[] = await Promise.all(
    citizen.map(async (c, i) => ({
      seq: -1 - i,
      precision: 1 as Precision,
      place: await placeRef(c.unionId ?? c.upazilaId ?? c.districtId),
      geometry: { type: 'Point' as const, coordinates: [c.lng, c.lat] },
      roadCode: null,
      evidence: 'citizen_pin',
      confidence: 'high',
      source: 'citizen',
      recordId: c.recordId,
      differsFromOffice: null,
      basis: 'citizen' as const,
      placeKey: placeKey({ precision: 1, citizenId: c.contributionId }),
    })),
  );

  const bestPlaceId = w.union_id ?? w.upazila_id ?? w.district_id;
  const [trail, officeDistrict, firmRows, officeRows] = await Promise.all([
    bestPlaceId ? getPlaceAncestors(bestPlaceId, { includeSelf: true }) : Promise.resolve([]),
    placeRef(w.office_district_id),
    w.firm_id
      ? sql<{ firm_id: string; name: string; address: string | null; n_contracts: number | null; total_taka: string | null; debarred: boolean | null }[]>`
          select firm_id::text as firm_id, name, address, n_contracts, total_taka::text as total_taka, debarred from pub.firm where firm_id = ${w.firm_id}`
      : Promise.resolve([]),
    w.office_id
      ? sql<{
          office_id: string;
          name: string;
          ministry: string | null;
          organization: string | null;
          district_id: string | null;
          address: string | null;
          n_works: number | null;
          total_taka: string | null;
          place_id: string | null;
          place_evidence: string | null;
        }[]>`
          select office_id::text as office_id, name, ministry, organization, district_id, address, n_works, total_taka::text as total_taka,
                 to_jsonb(o) ->> 'place_id' as place_id, to_jsonb(o) ->> 'place_evidence' as place_evidence
            from pub.office o where office_id = ${w.office_id}`
      : Promise.resolve([]),
  ]);

  const recordsOut: WorkRecord[] = records
    .filter((r) => isRecordKind(r.kind))
    .sort((a, b) => (KIND_ORDER[a.kind] ?? 99) - (KIND_ORDER[b.kind] ?? 99) || (iso(a.published_at) ?? a.signed_at ?? '').localeCompare(iso(b.published_at) ?? b.signed_at ?? ''))
    .map((r) => ({
      recordId: r.record_id,
      kind: r.kind as RecordKind,
      sourceUrl: r.source_url,
      titleEn: r.title_en,
      titleBn: r.title_bn,
      description: r.description,
      ministry: r.ministry,
      organization: r.organization,
      officeName: r.office_name,
      officeId: r.office_id,
      procurementNature: r.procurement_nature,
      procurementMethod: r.procurement_method,
      fundingSource: r.funding_source,
      developmentPartner: r.development_partner,
      projectCode: r.project_code,
      projectName: r.project_name,
      packageNo: r.package_no,
      tenderId: r.tender_id,
      valueTaka: r.value_taka,
      valueKind: isValueKind(r.value_kind) ? r.value_kind : null,
      fiscalYear: r.fiscal_year,
      publishedAt: iso(r.published_at),
      closesAt: iso(r.closes_at),
      opensAt: iso(r.opens_at),
      signedAt: r.signed_at,
      plannedStart: r.planned_start,
      plannedCompletion: r.planned_completion,
      actualEnd: r.actual_end,
      status: r.status,
      firmId: r.firm_id,
      nBids: r.n_bids,
      officialName: r.official_name,
      officialDesignation: r.official_designation,
      officialPhone: r.official_phone,
      officialEmail: r.official_email,
      officeAddress: r.office_address,
      detail: publishedDetail(r.detail),
      syncedAt: iso(r.synced_at),
    }));

  const synced = records.map((r) => r.synced_at).filter((d): d is Date => d !== null);
  const f = firmRows[0];
  const o = officeRows[0];
  const officePlace = o?.place_id ? await placeRef(o.place_id) : null;
  const pubPlaces: WorkPlace[] = places.map((p) => {
    const place: WorkPlace = {
      seq: p.seq,
      precision: isPrecision(p.precision) ? p.precision : 6,
      place: p.place_id && p.tier ? { placeId: p.place_id, tier: p.tier as PlaceRef['tier'], nameBn: p.name_bn ?? '', nameEn: p.name_en ?? '', slug: p.slug ?? '' } : null,
      geometry: p.geometry ? (JSON.parse(p.geometry) as GeoJsonGeometry) : null,
      roadCode: p.road_code,
      evidence: p.evidence,
      confidence: p.confidence,
      source: p.source,
      recordId: p.record_id,
      differsFromOffice: p.differs_from_office,
      namedPlace:
        p.named_place_id && p.named_tier
          ? { placeId: p.named_place_id, tier: p.named_tier as PlaceRef['tier'], nameBn: p.named_bn ?? '', nameEn: p.named_en ?? '', slug: p.named_slug ?? '' }
          : null,
      ...locColumns(p.extra, p.precision, p.evidence),
    };
    return { ...place, placeKey: keyOfPlace(place) };
  });
  // Citizens' answers about the sites (docs/LOCATE.md method 8): keys, tallies, and while the gate
  // is open the confirmed basis and disputed pins hidden.
  const answered = await withSiteAnswers([...citizenPlaces, ...pubPlaces], records.map((r) => r.record_id));
  return {
    card,
    workId,
    requestedRecordId: parsed.id,
    recordId: w.anchor_record_id,
    titleEn: w.title_en,
    titleBn: w.title_bn,
    nature: w.nature,
    stage: card.stage,
    baseStage: w.stage,
    stageAt: w.stage_at,
    overdue: Boolean(w.overdue),
    statusPublished: Boolean(w.status_published),
    planStale: card.planStale ?? false,
    estimateTaka: w.estimate_taka,
    contractTaka: w.contract_taka,
    ministry: w.ministry,
    fiscalYear: w.fiscal_year,
    publishedAt: iso(w.published_at),
    closesAt: iso(w.closes_at),
    signedAt: w.signed_at,
    plannedCompletion: w.planned_completion,
    counts: { records: w.n_records ?? records.length, plans: w.n_plans ?? 0, tenders: w.n_tenders ?? 0, contracts: w.n_contracts ?? 0 },
    bestPrecision: answered.hidden
      ? (Math.min(6, ...answered.places.map((p) => p.precision)) as Precision)
      : citizenPlaces.length
        ? 1
        : isPrecision(w.best_precision)
          ? w.best_precision
          : 6,
    trail,
    officeDistrict,
    records: recordsOut,
    places: answered.places,
    sitesHidden: answered.hidden,
    sitesGateOpen: answered.gateOpen,
    indicators: indicators.filter((i) => isIndicatorCode(i.code)).map((i) => ({ code: i.code as IndicatorCode, recordId: i.record_id, detail: i.detail })),
    firm: f ? { firmId: f.firm_id, name: f.name, address: f.address, nContracts: f.n_contracts, totalTaka: f.total_taka, debarred: Boolean(f.debarred) } : null,
    office: o
      ? {
          officeId: o.office_id,
          name: o.name,
          ministry: o.ministry,
          organization: o.organization,
          districtId: o.district_id,
          address: o.address,
          nWorks: o.n_works,
          totalTaka: o.total_taka,
          place: officePlace,
          placeEvidence: o.place_evidence,
        }
      : null,
    siteKind: w.site_kind === 'purchase' || w.site_kind === 'site' ? w.site_kind : null,
    syncedAt: synced.length ? new Date(Math.max(...synced.map((d) => d.getTime()))).toISOString() : null,
    updatedAt: iso(w.updated_at),
  };
}

const textOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** The location engine's columns of a work_place row (round 2), read from the jsonb the query built. */
function locColumns(extra: Record<string, unknown> | null, precision: number, evidence: string | null): Pick<
  WorkPlace,
  'method' | 'featureId' | 'licence' | 'role' | 'stretch' | 'how' | 'corroboratedBy' | 'basis'
> {
  const e = extra ?? {};
  return {
    method: textOrNull(e.method),
    featureId: textOrNull(e.feature_id),
    licence: textOrNull(e.licence),
    role: textOrNull(e.role),
    stretch: parseStretch(e.stretch_m),
    how: parseHow(e.how),
    corroboratedBy: textOrNull(e.corroborated_by),
    basis: basisOf(precision, evidence, e.how),
  };
}

/** Just the work id a record id belongs to (for `app` tables, which store record ids). */
export async function workIdOfRecord(recordId: string): Promise<string | null> {
  const parsed = parseRecordId(recordId);
  if (!parsed) return null;
  const [row] = await sql<{ work_id: string }[]>`select work_id::text as work_id from pub.record where record_id = ${parsed.id}`;
  return row?.work_id ?? null;
}

export type { MainSectionKey };
