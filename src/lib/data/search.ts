// A basic search over places, works, firms and offices (docs/SPEC.md §6). The search session owns
// ranking and the instant overlay; this gives every other page something correct to call:
//   - a record id ("T-1048576") or a bare tender number goes straight to its work;
//   - places by prefix of any spelling (`place_alias`, normalised with public.dm_norm);
//   - works, firms and offices by words (`search` tsvectors, 'simple' configuration).
// Each kind reads a bounded number of candidates, so a very common word is never slow.

import 'server-only';
import { sql } from '../db';
import { toAsciiDigits } from '../format';
import type { AnyPlaceTier } from '../i18n/glossary';
import { parseRecordId } from '../ids/record';
import { loadCards } from './card';
import { feedClock } from './sections';
import type { PlaceRef, WorkCardData } from './types';

export interface PlaceHit extends PlaceRef {
  /** The spelling that matched ("Comilla" for Cumilla). */
  matched: string;
  parentNameBn: string | null;
  parentNameEn: string | null;
}

export interface NamedHit {
  id: string;
  name: string;
  /** A second line: the firm's address, the office's organisation. */
  detail: string | null;
  nWorks: number;
}

export interface SearchResults {
  q: string;
  /** A record id or tender number that names one work: go there. */
  exact: { recordId: string } | null;
  places: PlaceHit[];
  works: WorkCardData[];
  firms: NamedHit[];
  offices: NamedHit[];
}

const MAX_QUERY = 100;
const CANDIDATES = 200;

/**
 * The words of a query as a tsquery: "kapasia road" → "kapasia & road", or with `prefix` the last
 * word as a prefix ("kapasia & road:*"). Null when no word is left. Only letters, digits, marks
 * and the joiners of package numbers reach the query, so nothing typed is read as an operator.
 */
export function toTsQuery(q: string, prefix = false): string | null {
  // Package numbers ("pab/uzr-41") are single tokens in the index: '/', '-', '_' and '.' stay inside a
  // word. None of them is a tsquery operator.
  const words = q
    .toLowerCase()
    .split(/[^\p{L}\p{N}\p{M}/_.-]+/u)
    .map((w) => w.replace(/^[/_.-]+|[/_.-]+$/g, ''))
    .filter((w) => w.length >= 2)
    .slice(0, 6);
  if (words.length === 0) return null;
  return words.map((w, i) => (prefix && i === words.length - 1 && w.length >= 3 ? `${w}:*` : w)).join(' & ');
}

const TIER_RANK: Record<string, number> = { division: 1, district: 2, city_corporation: 3, upazila: 3, pourashava: 4, union: 5, national: 0 };

async function searchPlaces(q: string, limit: number): Promise<PlaceHit[]> {
  // Prefix range on the text_pattern_ops index (a LIKE with a parameter would not use it in a generic plan).
  const rows = await sql<
    { place_id: string; tier: string; name_bn: string; name_en: string; slug: string; alias: string; exact: boolean; parent_bn: string | null; parent_en: string | null }[]
  >`
    with n as (select public.dm_norm(${q}) as v),
    hits as (
      select distinct on (a.place_id) a.place_id, a.alias, a.alias_norm = n.v as exact
        from pub.place_alias a, n
       where n.v <> '' and a.alias_norm ~>=~ n.v and a.alias_norm ~<~ (n.v || chr(1114111))
       order by a.place_id, (a.alias_norm = n.v) desc, length(a.alias_norm)
       limit 400)
    select p.place_id, p.tier, p.name_bn, p.name_en, p.slug, h.alias, h.exact, pp.name_bn as parent_bn, pp.name_en as parent_en
      from hits h join pub.place p on p.place_id = h.place_id
      left join pub.place pp on pp.place_id = p.parent_id
     where p.status = 'current'`;
  return rows
    .sort((a, b) => Number(b.exact) - Number(a.exact) || (TIER_RANK[a.tier] ?? 9) - (TIER_RANK[b.tier] ?? 9) || a.name_en.length - b.name_en.length || a.name_en.localeCompare(b.name_en))
    .slice(0, limit)
    .map((r) => ({
      placeId: r.place_id,
      tier: r.tier as AnyPlaceTier,
      nameBn: r.name_bn,
      nameEn: r.name_en,
      slug: r.slug,
      matched: r.alias,
      parentNameBn: r.parent_bn,
      parentNameEn: r.parent_en,
    }));
}

async function searchWorks(tsq: string, limit: number, today: string): Promise<WorkCardData[]> {
  // Open tenders first, then the newest; among a bounded set of matches. Whole words only: a prefix
  // of a common word ("road:*") ANDed with another costs 60+ ms on 1.3 million works.
  const rows = await sql<{ work_id: string }[]>`
    select x.work_id::text as work_id from (
      select w.work_id, w.stage, w.stage_at from pub.work w
       where w.search @@ to_tsquery('simple', ${tsq}) limit ${CANDIDATES}) x
     order by (x.stage = 'tender_open') desc, x.stage_at desc nulls last, x.work_id desc
     limit ${limit}`;
  return loadCards(rows.map((r) => ({ workId: r.work_id })), today);
}

async function searchFirms(tsq: string, limit: number): Promise<NamedHit[]> {
  const rows = await sql<{ id: string; name: string; detail: string | null; n: number | null }[]>`
    select x.id, x.name, x.detail, x.n from (
      select f.firm_id::text as id, f.name, f.address as detail, f.n_contracts as n from pub.firm f
       where f.search @@ to_tsquery('simple', ${tsq}) limit ${CANDIDATES * 5}) x
     order by x.n desc nulls last, x.name limit ${limit}`;
  return rows.map((r) => ({ id: r.id, name: r.name, detail: r.detail, nWorks: r.n ?? 0 }));
}

async function searchOffices(tsq: string, limit: number): Promise<NamedHit[]> {
  const rows = await sql<{ id: string; name: string; detail: string | null; n: number | null }[]>`
    select x.id, x.name, x.detail, x.n from (
      select o.office_id::text as id, o.name, o.organization as detail, o.n_works as n from pub.office o
       where o.search @@ to_tsquery('simple', ${tsq}) limit ${CANDIDATES * 5}) x
     order by x.n desc nulls last, x.name limit ${limit}`;
  return rows.map((r) => ({ id: r.id, name: r.name, detail: r.detail, nWorks: r.n ?? 0 }));
}

/** The work a record id or a bare e-GP tender number names, if any. */
async function exactWork(q: string): Promise<string | null> {
  const record = parseRecordId(q);
  if (record) {
    const [row] = await sql<{ id: string }[]>`select w.anchor_record_id as id from pub.record r join pub.work w on w.work_id = r.work_id where r.record_id = ${record.id}`;
    return row?.id ?? null;
  }
  if (/^\d{4,9}$/.test(q)) {
    const [row] = await sql<{ id: string }[]>`
      select w.anchor_record_id as id from pub.record r join pub.work w on w.work_id = r.work_id where r.tender_id = ${q} limit 1`;
    return row?.id ?? null;
  }
  return null;
}

export async function search(query: string, options: { limit?: number; now?: Date } = {}): Promise<SearchResults> {
  const q = toAsciiDigits(query.normalize('NFC').trim()).slice(0, MAX_QUERY);
  const empty: SearchResults = { q, exact: null, places: [], works: [], firms: [], offices: [] };
  if (q.length < 2) return empty;
  const limit = options.limit ?? 8;
  const today = feedClock(options.now).today;
  const words = toTsQuery(q);
  const prefixed = toTsQuery(q, true);
  const [exact, places, works, firms, offices] = await Promise.all([
    exactWork(q),
    searchPlaces(q, limit),
    words ? searchWorks(words, limit, today) : Promise.resolve([]),
    prefixed ? searchFirms(prefixed, Math.min(limit, 5)) : Promise.resolve([]),
    prefixed ? searchOffices(prefixed, Math.min(limit, 5)) : Promise.resolve([]),
  ]);
  let exactWorks = works;
  if (exact && !works.some((w) => w.recordId === exact)) {
    const [row] = await sql<{ work_id: string }[]>`select work_id::text as work_id from pub.work where anchor_record_id = ${exact}`;
    if (row) exactWorks = [...(await loadCards([{ workId: row.work_id }], today)), ...works].slice(0, limit);
  }
  return { q, exact: exact ? { recordId: exact } : null, places, works: exactWorks, firms, offices };
}
