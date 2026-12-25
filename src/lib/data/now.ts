// The "Now" feed (docs/specs/network-1-pages-feed): new tenders, contracts signed and end dates
// passed, written from the record, newest first, for a place on the map or for what a person
// follows. The rules are in src/lib/now/rules.ts; here they are carried out in SQL.
//
// One query per page (PLAN §2a): the scope's works (a work_place feed index, work_office,
// work_firm), joined to pub.work by key, a lateral VALUES of the three events, filtered to the
// window, grouped by (day, kind, office) for folding, in feed order, after the cursor, 51 groups.
// Measured warm on 24 Dec 2026: an upazila 18–21 ms, the busiest city corporation 156 ms, the
// busiest district 0.5–0.8 s, the country 0.86 s; so districts and up are memoised until the next
// hourly load (memoLive).
//
// An item shows only what the work's card shows (A5): no contact column is read.

import 'server-only';
import type { Fragment } from 'postgres';
import { sql } from '../db';
import { isPlaceId, parseNumericId } from '../ids';
import { parseRecordId } from '../ids/record';
import { foldGroups, eventCount, isThin, NOW_EVENTS, NOW_PAGE, nowWindow, widerReach, type EventGroup, type Folded, type NowEvent, type Reach } from '../now/rules';
import { loadCardsAligned } from './card';
import { openCursor, sealCursor } from './cursor-seal';
import { memoLive } from './memo';
import { getPlace } from './places';
import { feedClock } from './sections';
import type { PlaceRef, WorkCardData } from './types';

/** One event of one work. */
export interface NowEventItem {
  type: 'event';
  key: string;
  event: NowEvent;
  /** The day of the event, "YYYY-MM-DD" (Dhaka). */
  date: string;
  card: WorkCardData;
  /** The ids the card already shows, for the device's "You follow" mark (PLAN §2c). */
  officeId: string | null;
  firmId: string | null;
  /** The work's union, upazila and district, where it has them. */
  placeIds: string[];
}

/** More than 3 events of one kind from one office on one day (A10). `open` lists them. */
export interface NowFoldItem {
  type: 'fold';
  key: string;
  event: NowEvent;
  date: string;
  officeId: string;
  officeName: string;
  n: number;
  /** Sealed: GET /api/now?fold=… (a place's feed) or POST /api/now/following {fold} (the followed list). */
  open: string;
}

export type NowItem = NowEventItem | NowFoldItem;

export interface NowList {
  items: NowItem[];
  nextCursor: string | null;
  /** The list goes on but no deeper for anyone (cursor-seal.ts). */
  ended?: true;
}

export interface NowPage extends NowList {
  /** The place the feed covers: the map's place widened to the reach. */
  place: PlaceRef;
  /** The reach the answer covers (a division on the map reads as "district": nothing finer exists). */
  reach: Reach;
  older: boolean;
  /** First view only: fewer than 5 events in 30 days (A11). */
  thin?: true;
  /** With `thin`: the next wider reach to offer, null at the country. */
  wider?: Reach | null;
  /** With `thin` and no item at all: the first wider reach that has events (never an empty screen). */
  fallback?: NowPage;
}

export interface NowFold {
  event: NowEvent;
  date: string;
  officeId: string;
  officeName: string;
  n: number;
  /** The first 50, newest id first. */
  items: NowEventItem[];
}

export interface NowOptions {
  reach?: Reach;
  older?: boolean;
  cursor?: string | null;
  now?: Date;
}

/* ───────────────────────── scope ───────────────────────── */

/** Place tiers by how wide they are, and the reach each is read as. */
const TIER_RANK: Record<string, number> = { union: 0, pourashava: 0, upazila: 1, city_corporation: 1, district: 2, division: 3, national: 4 };
const REACH_RANK: Record<Reach, number> = { union: 0, upazila: 1, district: 2, country: 4 };
const REACH_OF_RANK: Reach[] = ['union', 'upazila', 'district', 'district', 'country'];

interface Target {
  place: PlaceRef;
  rank: number;
}

const toRef = (p: { placeId: string; tier: PlaceRef['tier']; nameBn: string; nameEn: string; slug: string }): PlaceRef => ({
  placeId: p.placeId,
  tier: p.tier,
  nameBn: p.nameBn,
  nameEn: p.nameEn,
  slug: p.slug,
});

/** The map's place widened to the reach. A reach narrower than the place is the place itself. */
async function resolveTarget(placeId: string, reach: Reach): Promise<Target | null> {
  if (!isPlaceId(placeId)) return null;
  const place = await getPlace(placeId);
  if (!place) return null;
  const rank = TIER_RANK[place.tier] ?? 4;
  const want = REACH_RANK[reach];
  if (rank >= want) return { place: toRef(place), rank };
  const upId = want === 4 ? 'BD' : want === 2 ? place.districtId : place.parentId;
  const up = upId ? await getPlace(upId) : null;
  return up ? { place: toRef(up), rank: TIER_RANK[up.tier] ?? 4 } : { place: toRef(place), rank };
}

/** Which works a place's feed reads: those with a place row in it (a work in two unions counts once). */
export function placeWhere(placeId: string, tier: string): Fragment {
  switch (tier) {
    case 'union':
    case 'pourashava':
      return sql`w.work_id in (select wp.work_id from pub.work_place wp where wp.union_id = ${placeId})`;
    case 'upazila':
    case 'city_corporation':
      return sql`w.work_id in (select wp.work_id from pub.work_place wp where wp.upazila_id = ${placeId})`;
    case 'district':
      return sql`w.work_id in (select wp.work_id from pub.work_place wp where wp.district_id = ${placeId})`;
    case 'division':
      return sql`w.work_id in (select wp.work_id from pub.work_place wp where wp.district_id in
        (select d.place_id from pub.place d where d.tier = 'district' and d.parent_id = ${placeId}))`;
    default:
      // The country: every work, placed or not.
      return sql`true`;
  }
}

/* ───────────────────────── events, grouped ───────────────────────── */

/** The three events of `w`, as rules.ts eventsOf: kind is the index in NOW_EVENTS. */
const EVENTS = sql`cross join lateral (values
    (0, case when w.stage <> 'cancelled' then (w.published_at at time zone 'Asia/Dhaka')::date end),
    (1, w.signed_at),
    (2, case when w.overdue then greatest(w.planned_completion, w.status_end) end)) e(kind, d)`;

/** The group an event folds into: its office, or (no office: never folded) the work itself, negated. */
const OKEY = sql`case when w.office_id is null then -w.work_id else w.office_id end`;

/** Where a list stopped: the last group of the page before. */
interface GroupKey {
  d: string;
  k: number;
  o: string;
}

interface GroupRow {
  d: string;
  k: number;
  o: string;
  n: number;
  ids: string[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const OKEY_TEXT = /^-?\d{1,19}$/;

function pack(value: unknown[]): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function unpack(raw: string): unknown[] | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    return Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function groupKeyOf(v: unknown[], from = 0): GroupKey | null {
  const [d, k, o] = v.slice(from);
  if (typeof d !== 'string' || !DATE.test(d) || !Number.isInteger(k) || (k as number) < 0 || (k as number) >= NOW_EVENTS.length) return null;
  if (typeof o !== 'string' || !OKEY_TEXT.test(o)) return null;
  return { d, k: k as number, o };
}

async function readGroups(where: Fragment, window: { from: string; to: string }, today: string, after: GroupKey | null, limit: number): Promise<GroupRow[]> {
  // One flat grouped query, the cursor in WHERE (it is on the group keys): wrapped in a subquery
  // the planner gave up its parallel scan and the country took 2.0 s instead of 0.87 s.
  return sql<GroupRow[]>`
    select e.d::text as d, e.kind as k, (${OKEY})::text as o, count(*)::int as n,
           (array_agg(w.work_id::text order by w.work_id desc))[1:3] as ids
      from pub.work w ${EVENTS}
     where ${where} and e.d between ${window.from}::date and ${window.to}::date and (e.kind <> 2 or e.d < ${today}::date)
       ${after ? sql`and (e.d < ${after.d}::date or (e.d = ${after.d}::date and (e.kind > ${after.k} or (e.kind = ${after.k} and ${OKEY} > ${after.o}::bigint))))` : sql``}
     group by e.d, e.kind, ${OKEY}
     order by e.d desc, e.kind, ${OKEY}
     limit ${limit}`;
}

function toGroup(row: GroupRow): EventGroup & { o: string } {
  return { date: row.d, event: NOW_EVENTS[row.k]!, officeId: row.o.startsWith('-') ? null : row.o, n: row.n, workIds: row.ids, o: row.o };
}

/** Event items and fold items, with their cards, office names and place ids. */
async function toItems(folded: Folded[], today: string, openOf: (g: EventGroup & { o: string }) => string): Promise<NowItem[]> {
  const workIds = folded.flatMap((f) => (f.kind === 'event' ? [f.workId] : []));
  const officeIds = [...new Set(folded.flatMap((f) => (f.kind === 'fold' && f.group.officeId ? [f.group.officeId] : [])))];
  const [cards, places, offices] = await Promise.all([
    loadCardsAligned(workIds.map((workId) => ({ workId })), today),
    workIds.length
      ? sql<{ work_id: string; union_id: string | null; upazila_id: string | null; district_id: string | null }[]>`
          select work_id::text, union_id, upazila_id, district_id from pub.work where work_id = any(${workIds}::bigint[])`
      : Promise.resolve([]),
    officeIds.length ? sql<{ office_id: string; name: string | null }[]>`select office_id::text, name from pub.office where office_id = any(${officeIds}::bigint[])` : Promise.resolve([]),
  ]);
  const placeOf = new Map(places.map((p) => [p.work_id, [p.union_id, p.upazila_id, p.district_id].filter((id): id is string => !!id)]));
  const officeName = new Map(offices.map((o) => [o.office_id, o.name ?? '']));
  const out: NowItem[] = [];
  let i = 0;
  for (const f of folded) {
    const g = f.group;
    if (f.kind === 'fold') {
      out.push({ type: 'fold', key: `fold:${g.event}:${g.date}:${g.officeId}`, event: g.event, date: g.date, officeId: g.officeId!, officeName: officeName.get(g.officeId!) ?? '', n: g.n, open: openOf(g as EventGroup & { o: string }) });
      continue;
    }
    const card = cards[i++];
    // A work gone in a rebuild between the two queries is skipped.
    if (!card) continue;
    out.push({
      type: 'event',
      key: `${g.event}:${g.date}:${card.workId}`,
      event: g.event,
      date: g.date,
      card,
      officeId: card.office?.officeId ?? null,
      firmId: card.firm?.firmId ?? null,
      placeIds: placeOf.get(card.workId) ?? [],
    });
  }
  return out;
}

/** Where a list continues, and how deep it is; null for a cursor that is not a live one of this list. */
function continueFrom(cursor: string | null | undefined, scope: string): { after: GroupKey | null; depth: number } | null {
  if (!cursor) return { after: null, depth: 0 };
  const opened = openCursor(cursor, scope);
  const v = opened && unpack(opened.raw);
  const after = v && groupKeyOf(v);
  return opened && after ? { after, depth: opened.depth } : null;
}

const EMPTY: NowList = { items: [], nextCursor: null };

/** One page of a list: up to 51 groups, folded into at most 50 items, the cursor after the last group shown. */
async function readList(
  where: Fragment,
  scope: string,
  options: { older: boolean; cursor?: string | null; today: string },
  openOf: (g: EventGroup & { o: string }) => string,
): Promise<NowList & { events: number }> {
  const from = continueFrom(options.cursor, scope);
  if (!from) return { ...EMPTY, events: 0 };
  const groups = (await readGroups(where, nowWindow(options.today, options.older), options.today, from.after, NOW_PAGE + 1)).map(toGroup);
  const { items: folded, used } = foldGroups(groups);
  const last = groups[used - 1];
  const raw = used < groups.length && last ? pack([last.date, NOW_EVENTS.indexOf(last.event), last.o]) : null;
  const nextCursor = sealCursor(raw, scope, from.depth + 1);
  const items = await toItems(folded, options.today, openOf);
  // More groups than one page holds: certainly not thin.
  const events = used < groups.length ? Number.POSITIVE_INFINITY : eventCount(folded);
  return raw && !nextCursor ? { items, nextCursor, ended: true, events } : { items, nextCursor, events };
}

/* ───────────────────────── a place's feed ───────────────────────── */

const FOLD_SCOPE = 'now:fold';
const FOLLOWING_FOLD_SCOPE = 'now:following-fold';

/**
 * A page of the feed of the place on the map, widened to `reach` (default the upazila). The first
 * view covers 30 days; `older` the 150 before them. Null for an unknown place.
 */
export async function getNowPage(placeId: string, options: NowOptions = {}): Promise<NowPage | null> {
  const target = await resolveTarget(placeId, options.reach ?? 'upazila');
  if (!target) return null;
  const now = options.now ?? new Date();
  const older = options.older ?? false;
  const page = await readTarget(target, older, options.cursor ?? null, now);
  if (options.cursor || older || !isThin(page.events)) return withoutCount(page);

  const wider = widerReach(page.reach);
  const thin: NowPage = { ...withoutCount(page), thin: true, wider };
  if (page.items.length > 0 || !wider) return thin;
  const next = await getNowPage(placeId, { reach: wider, now });
  const fallback = next && (next.items.length > 0 ? stripFallback(next) : next.fallback);
  return fallback ? { ...thin, fallback } : thin;
}

function withoutCount(page: NowPage & { events: number }): NowPage {
  const { events: _events, ...rest } = page;
  void _events;
  return rest;
}

function stripFallback(page: NowPage): NowPage {
  const { fallback: _fallback, ...rest } = page;
  void _fallback;
  return rest;
}

function readTarget(target: Target, older: boolean, cursor: string | null, now: Date): Promise<NowPage & { events: number }> {
  const compute = async () => {
    const today = feedClock(now).today;
    const { placeId, tier } = target.place;
    const scope = `now:${placeId}:${older ? 'older' : 'new'}`;
    const list = await readList(placeWhere(placeId, tier), scope, { older, cursor, today }, (g) => sealCursor(pack(['F', g.date, NOW_EVENTS.indexOf(g.event), g.o, placeId]), FOLD_SCOPE, 1)!);
    return { place: target.place, reach: REACH_OF_RANK[target.rank]!, older, ...list };
  };
  // A district takes half a second and the country nearly one: the first visitor after a load pays it.
  return target.rank >= 2 ? memoLive(`now|${target.place.placeId}|${older}|${cursor ?? ''}`, compute, now) : compute();
}

/** The works of one fold, at most 50, newest id first. */
async function readFold(where: Fragment, key: GroupKey, today: string): Promise<NowFold | null> {
  if (key.o.startsWith('-')) return null;
  const rows = await sql<{ work_id: string; n: number }[]>`
    select w.work_id::text as work_id, count(*) over ()::int as n
      from pub.work w ${EVENTS}
     where ${where} and w.office_id = ${key.o}::bigint and e.kind = ${key.k} and e.d = ${key.d}::date
       and e.d <= ${today}::date and (e.kind <> 2 or e.d < ${today}::date)
     order by w.work_id desc
     limit ${NOW_PAGE}`;
  if (rows.length === 0) return null;
  const group: EventGroup & { o: string } = { date: key.d, event: NOW_EVENTS[key.k]!, officeId: key.o, n: rows.length, workIds: rows.map((r) => r.work_id), o: key.o };
  const folded: Folded[] = group.workIds.map((workId) => ({ kind: 'event', group, workId }));
  const [items, [office]] = await Promise.all([
    toItems(folded, today, () => ''),
    sql<{ name: string | null }[]>`select name from pub.office where office_id = ${key.o}::bigint`,
  ]);
  return { event: group.event, date: key.d, officeId: key.o, officeName: office?.name ?? '', n: rows[0]!.n, items: items as NowEventItem[] };
}

/** What a fold item of a place's feed opens. Null for a forged or foreign token. */
export async function getNowFold(sealed: string, options: { now?: Date } = {}): Promise<NowFold | null> {
  const opened = openCursor(sealed, FOLD_SCOPE);
  const v = opened && unpack(opened.raw);
  if (!v || v[0] !== 'F') return null;
  const key = groupKeyOf(v, 1);
  const placeId = v[4];
  if (!key || typeof placeId !== 'string' || !isPlaceId(placeId)) return null;
  const place = await getPlace(placeId);
  if (!place) return null;
  return readFold(placeWhere(place.placeId, place.tier), key, feedClock(options.now).today);
}

/* ───────────────────────── what a person follows ───────────────────────── */

/** One entry of the device's follow list. `office` is read once that kind exists (card C2). */
export interface FollowTarget {
  kind: string;
  id: string;
}

/**
 * The works the follow list covers, as one condition, or null when it covers nothing. The list is
 * only read here: it is never written anywhere (A13, docs/SPEC.md §9). The condition comes back
 * boxed: a query fragment is a thenable, so returning it bare from an async function would run it.
 */
async function followingWhere(follows: FollowTarget[]): Promise<{ where: Fragment } | null> {
  const records: string[] = [];
  const offices: string[] = [];
  const firms: string[] = [];
  const placeIds: string[] = [];
  for (const f of follows) {
    if (f.kind === 'work') {
      const id = parseRecordId(f.id)?.id;
      if (id) records.push(id);
    } else if (f.kind === 'office' || f.kind === 'firm') {
      const id = parseNumericId(f.id);
      if (id) (f.kind === 'office' ? offices : firms).push(id);
    } else if (f.kind === 'place' && isPlaceId(f.id)) {
      placeIds.push(f.id);
    }
  }
  const tiers = placeIds.length ? await sql<{ place_id: string; tier: string }[]>`select place_id, tier from pub.place where place_id = any(${placeIds})` : [];
  if (tiers.some((t) => t.tier === 'national')) return { where: sql`true` };
  const ofTier = (...names: string[]) => tiers.filter((t) => names.includes(t.tier)).map((t) => t.place_id);
  const unions = ofTier('union', 'pourashava');
  const upazilas = ofTier('upazila', 'city_corporation');
  const districts = ofTier('district');
  const divisions = ofTier('division');

  const parts: Fragment[] = [];
  if (records.length) parts.push(sql`select r.work_id from pub.record r where r.record_id = any(${records})`);
  if (offices.length) parts.push(sql`select x.work_id from pub.work x where x.office_id = any(${offices}::bigint[])`);
  if (firms.length) parts.push(sql`select x.work_id from pub.work x where x.firm_id = any(${firms}::bigint[])`);
  if (unions.length) parts.push(sql`select wp.work_id from pub.work_place wp where wp.union_id = any(${unions})`);
  if (upazilas.length) parts.push(sql`select wp.work_id from pub.work_place wp where wp.upazila_id = any(${upazilas})`);
  if (districts.length) parts.push(sql`select wp.work_id from pub.work_place wp where wp.district_id = any(${districts})`);
  if (divisions.length)
    parts.push(sql`select wp.work_id from pub.work_place wp where wp.district_id in (select d.place_id from pub.place d where d.tier = 'district' and d.parent_id = any(${divisions}))`);
  if (parts.length === 0) return null;
  const union = parts.reduce((all, part) => sql`${all} union all ${part}`);
  return { where: sql`w.work_id in (${union})` };
}

/**
 * The feed of what a person follows, from anywhere in the country: the "Following" chip. Read and
 * not stored. The device marks "You follow" itself (PLAN §2c); this only narrows the list.
 */
export async function getNowFollowing(follows: FollowTarget[], options: Omit<NowOptions, 'reach'> = {}): Promise<NowList & { older: boolean }> {
  const older = options.older ?? false;
  const scope = await followingWhere(follows);
  if (!scope) return { ...EMPTY, older };
  const today = feedClock(options.now).today;
  const list = await readList(scope.where, `now:following:${older ? 'older' : 'new'}`, { older, cursor: options.cursor, today }, (g) =>
    sealCursor(pack(['G', g.date, NOW_EVENTS.indexOf(g.event), g.o]), FOLLOWING_FOLD_SCOPE, 1)!,
  );
  const { events: _events, ...rest } = list;
  void _events;
  return { ...rest, older };
}

/** What a fold item of the followed list opens: the same list is sent again with it. */
export async function getNowFollowingFold(follows: FollowTarget[], sealed: string, options: { now?: Date } = {}): Promise<NowFold | null> {
  const opened = openCursor(sealed, FOLLOWING_FOLD_SCOPE);
  const v = opened && unpack(opened.raw);
  if (!v || v[0] !== 'G') return null;
  const key = groupKeyOf(v, 1);
  if (!key) return null;
  const scope = await followingWhere(follows);
  return scope ? readFold(scope.where, key, feedClock(options.now).today) : null;
}
