// The lists of /api/v1, read through the data layer (src/lib/data):
//   - a place's works: every stage section of the place's feed (docs/ARCHITECTURE.md "Feed
//     sections": one section per stage when filtered by stage), read in turn as one list;
//   - a firm's works, an office's works;
//   - the places themselves (the one list the data layer has no reader for: a few thousand rows of
//     `pub.place`, paged by id).

import 'server-only';
import { createHash } from 'node:crypto';
import { getFeedPage, getWorksByFirm, getWorksByOffice, mainSections, type FeedFilters, type WorkCardData } from '@/lib/data';
import { sql } from '@/lib/db';
import { STAGE_KEYS, type AnyPlaceTier } from '@/lib/i18n/glossary';
import { filtersToParams, type ApiCursor } from './query';

export interface ListPage<T> {
  items: T[];
  next: ApiCursor | null;
}

/** How many reads one request may make while filters leave pages short. */
const MAX_READS = 12;
/** A page that has found nothing yet keeps reading this long (a rare filter on the whole country), at most READS_CAP reads. */
const EMPTY_PAGE_MS = 1000;
const READS_CAP = 60;

/** Ties a cursor to the list it came from: the place and the filters. */
export function placeListKind(placeId: string, filters: FeedFilters): string {
  const key = `${placeId}?${filtersToParams(filters).toString()}`;
  return `p:${createHash('sha1').update(key).digest('base64url').slice(0, 10)}`;
}

/**
 * The works placed in a place (the place itself and the places inside it — never the coarser "also
 * somewhere in this district" ones), stage by stage: open tenders closing soonest, then under way,
 * overdue, planned, tender closed, completion not published, completed, cancelled; newest first
 * within each. Without a stage filter, every stage.
 */
export async function placeWorks(placeId: string, filters: FeedFilters, cursor: ApiCursor | null, limit: number): Promise<ListPage<WorkCardData> | null> {
  const withStages: FeedFilters = { ...filters, stages: filters.stages?.length ? filters.stages : [...STAGE_KEYS] };
  const sections = mainSections(withStages);
  const kind = placeListKind(placeId, filters);
  let s = cursor?.s ?? 0;
  let c = cursor?.c ?? null;
  const items: WorkCardData[] = [];
  const started = Date.now();
  const more = (reads: number) => reads < MAX_READS || (items.length === 0 && reads < READS_CAP && Date.now() - started < EMPTY_PAGE_MS);
  for (let reads = 0; s < sections.length && items.length < limit && more(reads); reads++) {
    const page = await getFeedPage(placeId, sections[s], { filters: withStages, cursor: c, limit: limit - items.length });
    if (!page) return null;
    items.push(...page.items);
    if (page.nextCursor) c = page.nextCursor;
    else {
      s += 1;
      c = null;
    }
  }
  return { items, next: s < sections.length ? { k: kind, s, c } : null };
}

export async function firmWorks(firmId: string, cursor: ApiCursor | null, limit: number): Promise<ListPage<WorkCardData>> {
  const page = await getWorksByFirm(firmId, { cursor: cursor?.c ?? null, limit });
  return { items: page.items, next: page.nextCursor ? { k: `f:${firmId}`, s: 0, c: page.nextCursor } : null };
}

export async function officeWorks(officeId: string, cursor: ApiCursor | null, limit: number): Promise<ListPage<WorkCardData>> {
  const page = await getWorksByOffice(officeId, { cursor: cursor?.c ?? null, limit });
  return { items: page.items, next: page.nextCursor ? { k: `o:${officeId}`, s: 0, c: page.nextCursor } : null };
}

export interface PlaceListRow {
  placeId: string;
  tier: AnyPlaceTier;
  nameBn: string;
  nameEn: string;
  slug: string;
  parentId: string | null;
  districtId: string | null;
  divisionId: string | null;
  pcode: string | null;
  population: number | null;
  hasOutline: boolean;
  works: number;
  taka: string | null;
  worksThisYear: number;
  takaThisYear: string | null;
  tenderOpen: number;
}

/** Current places, by tier and/or parent, in id order after `after`. */
export async function listPlaces(options: { tier?: AnyPlaceTier; parentId?: string; after?: string | null; limit: number }): Promise<{ rows: PlaceListRow[]; last: string | null }> {
  const rows = await sql<
    {
      place_id: string;
      tier: AnyPlaceTier;
      name_bn: string;
      name_en: string;
      slug: string;
      parent_id: string | null;
      district_id: string | null;
      division_id: string | null;
      pcode: string | null;
      population: number | null;
      has_outline: boolean;
      n_works: number | null;
      taka: string | null;
      n_works_fy: number | null;
      taka_fy: string | null;
      n_tender_open: number | null;
    }[]
  >`
    select p.place_id, p.tier, p.name_bn, p.name_en, p.slug, p.parent_id, p.district_id, p.division_id, p.pcode, p.population,
           p.has_outline, s.n_works, s.taka::text as taka, s.n_works_fy, s.taka_fy::text as taka_fy, s.n_tender_open
      from pub.place p left join pub.place_summary s on s.place_id = p.place_id
     where p.status = 'current'
       ${options.tier ? sql`and p.tier = ${options.tier}` : sql``}
       ${options.parentId ? sql`and p.parent_id = ${options.parentId}` : sql``}
       ${options.after ? sql`and p.place_id > ${options.after}` : sql``}
     order by p.place_id
     limit ${options.limit + 1}`;
  const page = rows.slice(0, options.limit);
  return {
    rows: page.map((r) => ({
      placeId: r.place_id,
      tier: r.tier,
      nameBn: r.name_bn,
      nameEn: r.name_en,
      slug: r.slug,
      parentId: r.parent_id,
      districtId: r.district_id,
      divisionId: r.division_id,
      pcode: r.pcode,
      population: r.population,
      hasOutline: r.has_outline,
      works: r.n_works ?? 0,
      taka: r.taka,
      worksThisYear: r.n_works_fy ?? 0,
      takaThisYear: r.taka_fy,
      tenderOpen: r.n_tender_open ?? 0,
    })),
    last: rows.length > options.limit ? page[page.length - 1].place_id : null,
  };
}
