// Search over places, works, firms and offices (docs/SPEC.md §6; docs/ARCHITECTURE.md "Search").
// Server only. One call answers the overlay while typing (`partial`) and the /search page.
//
// Two rounds of queries, each run in parallel:
//   1. places whose any spelling starts with the query (place_alias, public.dm_norm); the query's
//      words and word pairs that are a place's exact spelling (so "comilla road" also finds titles
//      that say "Cumilla" or "কুমিল্লা"); the record id or tender number; the words' statistics.
//   2. works (planned with tsquery.ts), firms, offices, and the count behind a "Road works in
//      Kapasia" shortcut.
// Then the work cards (one primary-key query) and, only when nothing matched, places spelled
// like the query ("gazipor" → Gazipur).

import 'server-only';
import { loadCards } from '../data/card';
import { feedFiltersToParams } from '../data/filters';
import { feedClock } from '../data/sections';
import type { WorkCardData } from '../data/types';
import { isPlaceTier, type AnyPlaceTier, type PlaceTier, type StageKey, type WorkType } from '../i18n/glossary';
import { placePath } from '../ids';
import { searchSql as sql } from './db';
import { wordMeaning } from './intent';
import { fold } from './normalize';
import { parseQuery, type ParsedQuery, type QueryWord } from './query';
import { searchStats } from './stats';
import { displaySpelling, firmNameKey, resolveSpans, wordAlts, workTerms, type PlaceSpan } from './terms';
import { NO_STATS, planWorks, type LexemeStats, type Term, type WorkPlan } from './tsquery';
import type { ExactResult, IntentResult, NamedResult, PlaceResult, SearchResponse, WorksTotal } from './types';

export interface SearchLimits {
  places: number;
  works: number;
  firms: number;
  offices: number;
  /** Works read before sorting, at most (index mode). */
  candidates: number;
}

/** The overlay: a screenful per group. */
export const INSTANT_LIMITS: SearchLimits = { places: 5, works: 5, firms: 3, offices: 3, candidates: 300 };
/** The /search page. */
export const PAGE_LIMITS: SearchLimits = { places: 12, works: 20, firms: 10, offices: 10, candidates: 1000 };

export interface SearchOptions {
  /** The last word is still being typed (the overlay). */
  partial?: boolean;
  limits?: SearchLimits;
  /** Works page, from 1 (the /search page's "more works"). */
  page?: number;
  now?: Date;
}

/** Queries shorter than this (in characters) search nothing but an exact id. */
export const MIN_QUERY = 2;
/**
 * Pages of works the /search page offers. Five (card ND1; it was 25): a search is for finding a
 * work, and a list longer than that wants a narrower search, not a way to page out the database.
 */
export const MAX_WORK_PAGES = 5;

const EMPTY = (q: string): SearchResponse => ({ q, words: [], exact: null, intent: null, places: [], works: [], worksTotal: null, firms: [], offices: [], suggestions: [] });

/* ───────────── round 1: places, spellings, exact ids ───────────── */

/** Spellings made by joining or cutting words ("comillaadarsha"), council web hosts, compass forms: matched, not shown. */
const UNSHOWN_SOURCES = new Set(['joined', 'website', 'direction']);

const TIER_RANK_SQL = `case p.tier when 'district' then 1 when 'city_corporation' then 2 when 'division' then 2 when 'upazila' then 3 when 'pourashava' then 4 when 'union' then 5 else 6 end`;

interface PlaceRow {
  place_id: string;
  tier: string;
  name_bn: string;
  name_en: string;
  slug: string;
  alias: string | null;
  /** Where the spelling came from (place_alias.source): machine-joined forms are matched, never shown. */
  alias_source: string | null;
  parent_tier: string | null;
  parent_bn: string | null;
  parent_en: string | null;
  district_bn: string | null;
  district_en: string | null;
  n_works: number | null;
  n_tender_open: number | null;
}

function toPlace(r: PlaceRow): PlaceResult {
  // "Also written Comilla" says something; "also written সাভার" under "সাভার পৌরসভা" does not.
  const shown = r.alias && !UNSHOWN_SOURCES.has(r.alias_source ?? '') && ![r.name_bn, r.name_en].some((n) => fold(n).includes(fold(r.alias!)));
  const matched = shown ? displaySpelling(r.alias!) : null;
  return {
    placeId: r.place_id,
    tier: (isPlaceTier(r.tier) ? r.tier : 'union') as AnyPlaceTier,
    nameBn: r.name_bn,
    nameEn: r.name_en,
    slug: r.slug,
    matched,
    parent: r.parent_tier && r.parent_bn && r.parent_en && isPlaceTier(r.parent_tier) && r.parent_tier !== 'national' ? { tier: r.parent_tier, nameBn: r.parent_bn, nameEn: r.parent_en } : null,
    district: r.district_bn && r.district_en ? { nameBn: r.district_bn, nameEn: r.district_en } : null,
    nWorks: r.n_works,
    nTenderOpen: r.n_tender_open,
  };
}

/** Places with a spelling that starts with the whole query; exact spellings first, then larger places, then busier ones. */
async function placesByPrefix(text: string, limit: number, preferTier: PlaceTier | null): Promise<PlaceRow[]> {
  return sql<PlaceRow[]>`
    with n as (select public.dm_norm(${text}) as v),
    hits as (
      select distinct on (a.place_id) a.place_id, a.alias, a.source as alias_source, a.alias_norm = n.v as exact
        from pub.place_alias a, n
       where n.v <> '' and a.alias_norm ~>=~ n.v and a.alias_norm ~<~ (n.v || chr(1114111))
       order by a.place_id, (a.alias_norm = n.v) desc, (a.source in ('joined', 'website', 'direction')), (a.lang = 'en') desc, length(a.alias_norm)
       limit 3000)
    select p.place_id, p.tier, p.name_bn, p.name_en, p.slug, h.alias, h.alias_source,
           pp.tier as parent_tier, pp.name_bn as parent_bn, pp.name_en as parent_en,
           d.name_bn as district_bn, d.name_en as district_en,
           s.n_works, s.n_tender_open
      from hits h
      join pub.place p on p.place_id = h.place_id and p.status = 'current' and p.tier <> 'national'
      left join pub.place pp on pp.place_id = p.parent_id
      left join pub.place d on d.place_id = p.district_id and p.tier in ('union', 'pourashava') and d.place_id <> p.parent_id
      left join pub.place_summary s on s.place_id = p.place_id
     order by h.exact desc, (p.tier = ${preferTier}) desc nulls last, ${sql.unsafe(TIER_RANK_SQL)}, coalesce(s.n_works, 0) desc, length(p.name_en), p.place_id
     limit ${limit}`;
}

interface SpanRow extends PlaceRow {
  start: number;
  len: number;
  spellings: string[];
}

/**
 * Runs of one to three words that are a place's exact spelling, with that place and all its
 * spellings. The longest run wins where runs overlap (resolveSpans).
 */
async function placesBySpan(words: QueryWord[]): Promise<SpanRow[]> {
  const spans: { text: string; start: number; len: number }[] = [];
  for (let i = 0; i < words.length; i++) {
    for (let len = 1; len <= 3 && i + len <= words.length; len++) {
      spans.push({ text: words.slice(i, i + len).map((w) => w.text).join(' '), start: i, len });
    }
  }
  if (spans.length === 0) return [];
  return sql<SpanRow[]>`
    with s as (select * from unnest(${spans.map((s) => s.text)}::text[], ${spans.map((s) => s.start)}::int[], ${spans.map((s) => s.len)}::int[]) as s(t, start, len)),
    m as (
      select distinct on (s.start, s.len, a.place_id) s.start, s.len, a.place_id, a.alias, a.source as alias_source
        from s join pub.place_alias a on a.alias_norm = public.dm_norm(s.t) and a.source <> 'acronym'
       order by s.start, s.len, a.place_id, (a.source in ('joined', 'website', 'direction')), (a.lang = 'en') desc)
    select m.start, m.len, p.place_id, p.tier, p.name_bn, p.name_en, p.slug, m.alias, m.alias_source,
           pp.tier as parent_tier, pp.name_bn as parent_bn, pp.name_en as parent_en,
           d.name_bn as district_bn, d.name_en as district_en,
           s.n_works, s.n_tender_open,
           (select array_agg(distinct x.alias) from pub.place_alias x where x.place_id = p.place_id and x.alias !~ '\\s') as spellings
      from m
      join pub.place p on p.place_id = m.place_id and p.status = 'current' and p.tier <> 'national'
      left join pub.place pp on pp.place_id = p.parent_id
      left join pub.place d on d.place_id = p.district_id and p.tier in ('union', 'pourashava') and d.place_id <> p.parent_id
      left join pub.place_summary s on s.place_id = p.place_id
     order by m.len desc, ${sql.unsafe(TIER_RANK_SQL)}, coalesce(s.n_works, 0) desc`;
}

/** Places spelled like the query (trigram similarity), for "did you mean". */
async function placesLike(text: string, limit: number): Promise<PlaceRow[]> {
  return sql<PlaceRow[]>`
    with n as (select public.dm_norm(${text}) as v),
    hits as (
      select distinct on (a.place_id) a.place_id, a.alias, a.source as alias_source, similarity(a.alias_norm, n.v) as sim
        from pub.place_alias a, n
       where length(n.v) >= 3 and a.alias_norm % n.v and a.source <> 'acronym'
       order by a.place_id, similarity(a.alias_norm, n.v) desc
       limit 200)
    select p.place_id, p.tier, p.name_bn, p.name_en, p.slug, h.alias, h.alias_source,
           pp.tier as parent_tier, pp.name_bn as parent_bn, pp.name_en as parent_en,
           d.name_bn as district_bn, d.name_en as district_en,
           s.n_works, s.n_tender_open
      from hits h
      join pub.place p on p.place_id = h.place_id and p.status = 'current' and p.tier <> 'national'
      left join pub.place pp on pp.place_id = p.parent_id
      left join pub.place d on d.place_id = p.district_id and p.tier in ('union', 'pourashava') and d.place_id <> p.parent_id
      left join pub.place_summary s on s.place_id = p.place_id
     order by h.sim desc, ${sql.unsafe(TIER_RANK_SQL)}, coalesce(s.n_works, 0) desc
     limit ${limit}`;
}

/** The work a record id or tender number names. */
async function exactWork(parsed: ParsedQuery): Promise<{ workId: string } | null> {
  const target = parsed.exact;
  if (!target) return null;
  if (target.kind === 'record') {
    const [row] = await sql<{ work_id: string }[]>`select work_id::text as work_id from pub.record where record_id = ${target.recordId}`;
    return row ? { workId: row.work_id } : null;
  }
  const [row] = await sql<{ work_id: string }[]>`select work_id::text as work_id from pub.record where tender_id = ${target.tenderId}::bigint limit 1`;
  return row ? { workId: row.work_id } : null;
}

/* ───────────── round 2: works, firms, offices, intent ───────────── */

const STAGE_ORDER_SQL = `case c.stage when 'tender_open' then 0 when 'under_way' then 1 when 'planned' then 2 when 'tender_closed' then 3 when 'completed' then 4 else 5 end`;

interface WorkRow {
  work_id: string | null;
  n: number;
}

/**
 * Works for a plan, sorted: works of the type the query names first ("কাপাসিয়া রাস্তা": road works before
 * a drain whose title mentions a road), then open tenders (closing soonest), under way, planned,
 * closed, completed, cancelled; newest first.
 */
async function findWorks(plan: WorkPlan, opts: { limit: number; offset: number; cap: number; boost: StageKey | null; type: WorkType | null }): Promise<{ ids: string[]; total: WorksTotal | null }> {
  if (plan.mode === 'none') return { ids: [], total: { n: 0, more: false } };
  const boost = opts.boost === 'tender_open' || opts.boost === 'under_way' || opts.boost === 'completed' ? opts.boost : null;
  if (plan.mode === 'index') {
    // More matches than the cap means the candidates are a sample and may miss open tenders,
    // which come first: those are looked up beside it (in parallel when the estimate says so).
    const firstPage = opts.offset === 0;
    const likelyCapped = plan.lead > opts.cap;
    // ts_match_vq is the function behind @@: written as a call, Postgres checks it on each row
    // instead of handing it (and its dear prefixes) to the index.
    // The rows GIN gives are read at most `scan` at a time: where the words GIN cannot use
    // ("rahman ente…") turn most of them down, the check stops there instead of reading them all.
    const scan = opts.cap * SCAN_PER_CANDIDATE;
    const [rows, early] = await Promise.all([
      sql<WorkRow[]>`
        with c as materialized (
          select s.work_id, s.stage, s.stage_at, s.closes_at, s.work_type
            from (select w.work_id, w.stage, w.stage_at, w.closes_at, w.work_type, w.search
                    from pub.work w
                   where w.search @@ to_tsquery('simple', ${plan.index})
                   limit ${scan}) s
           where ts_match_vq(s.search, to_tsquery('simple', ${plan.full}))
           limit ${opts.cap + 1})
        select t.n, p.work_id
          from (select count(*)::int as n from c) t
          left join lateral (
            select c.work_id::text as work_id,
                   row_number() over (order by (c.work_type = ${opts.type}) desc nulls last, (c.stage = ${boost}) desc nulls last, ${sql.unsafe(STAGE_ORDER_SQL)},
                                      case when c.stage = 'tender_open' then c.closes_at end asc nulls last,
                                      c.stage_at desc nulls last, c.work_id desc) as ord
              from c) p on p.ord > ${opts.offset} and p.ord <= ${opts.offset + opts.limit}
         order by p.ord`,
      firstPage && likelyCapped ? openTenders(plan.full, opts.limit, opts.type) : Promise.resolve(null),
    ]);
    const n = rows[0]?.n ?? 0;
    let ids = rows.map((r) => r.work_id).filter((id): id is string => id !== null);
    // More than the cap matched, or the scan may have stopped before the end.
    const more = n > opts.cap || plan.lead > scan;
    if (more && firstPage) {
      const open = early ?? (await openTenders(plan.full, opts.limit, opts.type));
      ids = [...new Set([...open, ...ids])].slice(0, opts.limit);
    }
    return { ids, total: { n: Math.min(n, opts.cap), more } };
  }
  // walk: every word is common. Read each stage newest first (the work_stage index) and check
  // each row; with common words a match comes every few rows. The branches run in order and the
  // outer LIMIT stops them as soon as enough rows came, so a later stage is often never read; each
  // reads at most WALK_BUDGET rows, so a rare combination of common words ("road medicine") costs
  // a bounded scan, not the table. Open tenders are all read (about 5,000) to sort by closing day.
  const want = opts.offset + opts.limit;
  const q = sql`to_tsquery('simple', ${plan.full})`;
  const stages = boost && boost !== 'tender_open' ? [boost, ...WALK_STAGES.filter((s) => s !== boost)] : WALK_STAGES;
  const branches = stages.map(
    (stage) => sql`(
      select x.work_id::text as work_id
        from (select w.work_id, w.search from pub.work w where w.stage = ${stage} order by w.stage_at desc nulls last limit ${WALK_BUDGET}) x
       where ts_match_vq(x.search, ${q})
       limit ${want})`,
  );
  const open = sql`(
      select x.work_id::text as work_id
        from (select w.work_id, w.search, w.closes_at from pub.work w where w.stage = 'tender_open') x
       where ts_match_vq(x.search, ${q})
       order by x.closes_at asc
       limit ${want})`;
  const union = [open, ...branches].reduce((all, branch) => sql`${all} union all ${branch}`);
  // No ORDER BY outside: it would make every branch run to the end. Append returns its branches in order.
  const rows = await sql<{ work_id: string }[]>`select r.work_id from (${union}) r limit ${want}`;
  return { ids: rows.slice(opts.offset).map((r) => r.work_id), total: null };
}

/** Index rows read per candidate wanted, at most (index mode). */
const SCAN_PER_CANDIDATE = 10;

/** The stages a walk reads after the open tenders, in the order results are shown. */
const WALK_STAGES = ['under_way', 'planned', 'tender_closed', 'completed', 'cancelled'] as const;
/** Rows read per stage when walking. */
const WALK_BUDGET = 2500;

/** Open tenders matching, closing soonest first; only of the named type, when the query names one. */
async function openTenders(full: string, limit: number, type: WorkType | null): Promise<string[]> {
  const rows = await sql<{ work_id: string }[]>`
    select x.work_id::text as work_id
      from (select w.work_id, w.search, w.closes_at, w.work_type from pub.work w where w.stage = 'tender_open') x
     where ts_match_vq(x.search, to_tsquery('simple', ${full})) and (${type}::text is null or x.work_type = ${type})
     order by x.closes_at asc limit ${limit}`;
  return rows.map((r) => r.work_id);
}

interface NamedRow {
  id: string;
  name: string;
  detail: string | null;
  n: number | null;
}

/**
 * Firms whose name starts with the query (the name index), then firms and offices with every word
 * of the query in their name (or, for offices, organisation); the busiest first.
 */
async function findNamed(table: 'firm' | 'office', words: QueryWord[], text: string, stats: LexemeStats, limit: number): Promise<NamedResult[]> {
  if (limit <= 0 || words.length === 0) return [];
  const last = words[words.length - 1];
  const terms: Term[] = words.map((w) => ({ alts: wordAlts(w).map((a) => ({ ...a, prefix: a.prefix || w === last })) }));
  const plan = planWorks(terms, stats);
  if (plan.mode === 'none') return [];
  // With an index plan GIN finds the rows. When every word is common ("office", "m/s ent") the
  // offices (16,000 rows) are checked one by one; for firms (81,000) the name index alone answers.
  const where =
    plan.mode === 'index'
      ? sql`x.search @@ to_tsquery('simple', ${plan.index}) and ts_match_vq(x.search, to_tsquery('simple', ${plan.full}))`
      : sql`ts_match_vq(x.search, to_tsquery('simple', ${plan.full}))`;
  if (table === 'firm') {
    const key = firmNameKey(text);
    const rows = await sql<(NamedRow & { starts: boolean })[]>`
      with starts as (
        select f.firm_id from pub.firm f
         where ${key.length >= 3} and f.name_norm ~>=~ ${key} and f.name_norm ~<~ (${key} || chr(1114111))
         order by f.n_contracts desc nulls last limit ${limit}),
      words as (select x.firm_id from pub.firm x where ${plan.mode === 'index'} and ${where} limit 2000)
      select f.firm_id::text as id, f.name, f.address as detail, f.n_contracts as n, (f.firm_id in (select firm_id from starts)) as starts
        from pub.firm f
       where f.firm_id in (select firm_id from starts union select firm_id from words)
       order by starts desc, f.n_contracts desc nulls last, f.name
       limit ${limit}`;
    return rows.map((r) => ({ id: r.id, name: r.name, detail: r.detail, n: r.n ?? 0 }));
  }
  const rows = await sql<NamedRow[]>`
    select x.office_id::text as id, x.name, x.organization as detail, x.n_works as n
      from pub.office x
     where ${where}
     order by x.n_works desc nulls last, x.name
     limit ${limit}`;
  return rows.map((r) => ({ id: r.id, name: r.name, detail: r.detail, n: r.n ?? 0 }));
}

/** How many works a place's feed with this type has (pub.place_stat, all years). */
async function intentCount(placeId: string, type: WorkType): Promise<number | null> {
  const [row] = await sql<{ n: number | null }[]>`select sum(n)::int as n from pub.place_stat where place_id = ${placeId} and work_type = ${type}`;
  return row?.n ?? null;
}

const NATIONAL = { placeId: 'BD', tier: 'national' as const, nameBn: 'বাংলাদেশ', nameEn: 'Bangladesh', slug: 'bangladesh' };

/* ───────────── the call ───────────── */

/** Searches everything. Never throws for a group that fails: that group comes back empty. */
export async function search(input: string, options: SearchOptions = {}): Promise<SearchResponse> {
  const parsed = parseQuery(input, { partial: options.partial ?? false });
  const limits = options.limits ?? (options.partial ? INSTANT_LIMITS : PAGE_LIMITS);
  const page = Math.min(MAX_WORK_PAGES, Math.max(1, Math.floor(options.page ?? 1)));
  const today = feedClock(options.now).today;
  if (parsed.text.length < MIN_QUERY && !parsed.exact) return EMPTY(parsed.text);

  const words = parsed.words;
  const tierWord = words.map(wordMeaning).find((m) => m.tier)?.tier ?? null;
  const soft = <T>(p: Promise<T>, fallback: T): Promise<T> => p.catch((error: unknown) => {
    console.error('search: a query failed', error instanceof Error ? error.message : error);
    return fallback;
  });

  // Round 1.
  const [prefixPlaces, spanRows, exact, workStats, firmStats, officeStats] = await Promise.all([
    page === 1 && limits.places > 0 ? soft(placesByPrefix(parsed.text, limits.places, tierWord), []) : Promise.resolve([]),
    soft(placesBySpan(words), []),
    soft(exactWork(parsed), null),
    soft(searchStats('work'), NO_STATS),
    soft(searchStats('firm'), NO_STATS),
    soft(searchStats('office'), NO_STATS),
  ]);

  const spans: (PlaceSpan & { places: SpanRow[] })[] = resolveSpans(spanRows).map((s) => ({ ...s, places: spanRows.filter((r) => r.start === s.start && r.len === s.len) }));
  const { terms, meanings, marks } = workTerms(words, spans);
  const plan = planWorks(terms, workStats);
  const stage = meanings.find((m) => m.stage)?.stage ?? null;
  const type = meanings.find((m) => m.type)?.type ?? null;

  // The intent: a type or stage word, with the place named (or the whole country).
  const spanPlace = spans.length
    ? [...spans[0].places].sort((a, b) => Number(b.tier === tierWord) - Number(a.tier === tierWord))[0]
    : null;
  const intentPlace = spanPlace
    ? { placeId: spanPlace.place_id, tier: spanPlace.tier as AnyPlaceTier, nameBn: spanPlace.name_bn, nameEn: spanPlace.name_en, slug: spanPlace.slug }
    : NATIONAL;
  const wantsIntent = (type !== null || stage !== null) && page === 1;

  // Round 2. Two letters typed are a place being looked for ("ka" → Kapasia, Kalia …): works,
  // firms and offices start at three.
  const placesOnly = words.length === 1 && words[0].prefix && words[0].script !== 'bn' && words[0].text.length < 3;
  const named = page === 1 && !placesOnly;
  const [found, firms, offices, intentN] = await Promise.all([
    placesOnly || limits.works <= 0 ? Promise.resolve({ ids: [], total: null }) : soft(findWorks(plan, { limit: limits.works, offset: (page - 1) * limits.works, cap: limits.candidates, boost: stage, type }), { ids: [], total: null }),
    named ? soft(findNamed('firm', words, parsed.text, firmStats, limits.firms), []) : Promise.resolve([]),
    named ? soft(findNamed('office', words, parsed.text, officeStats, limits.offices), []) : Promise.resolve([]),
    wantsIntent && type && !stage ? soft(intentCount(intentPlace.placeId, type), null) : Promise.resolve(null),
  ]);

  // Cards: the exact work first.
  const ids = exact && page === 1 ? [exact.workId, ...found.ids.filter((id) => id !== exact.workId)] : found.ids;
  const cards = await soft(loadCards(ids.map((workId) => ({ workId })), today), [] as WorkCardData[]);
  const exactCard = exact ? cards.find((c) => c.workId === exact.workId) ?? null : null;
  const works = cards.filter((c) => c.workId !== exact?.workId).slice(0, limits.works);

  let exactResult: ExactResult | null = null;
  if (exactCard && parsed.exact) {
    exactResult = parsed.exact.kind === 'record'
      ? { via: 'record', id: parsed.exact.recordId, go: true, work: exactCard }
      : { via: 'tender', id: parsed.exact.tenderId, go: parsed.exact.go, work: exactCard };
  }

  // Places: whole-query matches, then the places named inside a longer query.
  const placeRows: PlaceRow[] = [...prefixPlaces];
  if (page === 1) {
    for (const s of spans) for (const r of s.places) if (!placeRows.some((p) => p.place_id === r.place_id)) placeRows.push(r);
  }
  // "kapasia union": the tier word chooses among places of one name (a stable sort keeps the rest in order).
  if (tierWord) placeRows.sort((a, b) => Number(b.tier === tierWord) - Number(a.tier === tierWord));
  const places = limits.places > 0 ? placeRows.slice(0, limits.places).map(toPlace) : [];

  let intent: IntentResult | null = null;
  if (wantsIntent) {
    const filters = feedFiltersToParams({ workTypes: type ? [type] : undefined, stages: stage ? [stage] : undefined });
    intent = { place: intentPlace, type, stage, n: intentN, href: `${placePath(intentPlace)}?${filters.toString()}` };
  }

  const response: SearchResponse = {
    q: parsed.text,
    words: [...new Set([...marks, ...words.map((w) => w.text)])],
    exact: exactResult,
    intent,
    places,
    works,
    worksTotal: found.total,
    firms,
    offices,
    suggestions: [],
  };
  // Nothing at all: places spelled like the query.
  if (page === 1 && !response.exact && !places.length && !works.length && !firms.length && !offices.length) {
    response.suggestions = (await soft(placesLike(parsed.text, 3), [])).map(toPlace);
  }
  return response;
}
