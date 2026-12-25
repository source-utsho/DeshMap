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
//
// Network step 3 (its PLAN §2 d): with the option `posts`, people's posts (./now-posts.ts) stand among
// the events, day by day (mergeDays). Without it nothing here knows of them.

import 'server-only';
import type { Fragment } from 'postgres';
import { sql } from '../db';
import { isPlaceId } from '../ids';
import { addDays, eventCount, foldGroups, isThin, mergeDays, NOW_EVENTS, NOW_PAGE, nowWindow, widerReach, type EventGroup, type Folded, type NowEvent, type Reach } from '../now/rules';
import { postKeyOf, type PostKey } from '../posts/read';
import type { PostItem } from '../posts/types';
import { loadCardsAligned } from './card';
import { MAX_FEED_PAGES, MAX_FEED_PAGES_COUNTRY, openCursor, sealCursor } from './cursor-seal';
import { memoLive } from './memo';
import { nowPostItems, postsOfFollows, postsOfReach, type FoundPost, type NowPosts, type PostsPart } from './now-posts';
import { followingWhere, placeWhere, type FollowTarget } from './now-scope';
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

/** A person's post (step 3, C24). Never folded. */
export interface NowPostItem {
  type: 'post';
  key: string;
  /** The day it was posted, "YYYY-MM-DD" (Dhaka). */
  date: string;
  post: PostItem;
  /** For the "You follow" mark, as an event's: the work's, or the page itself. */
  officeId: string | null;
  firmId: string | null;
  /** The work's union, upazila and district; for a place's page the place, its own old id, and those above it. */
  placeIds: string[];
}

/** What the record gives. */
export type NowRecordItem = NowEventItem | NowFoldItem;
export type NowItem = NowRecordItem | NowPostItem;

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
  /** With `thin` and no item at all: the first wider reach that has any (never an empty screen). */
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
  /** People's posts among the events. Left out while posts are off (./now-posts.ts nowPosts). */
  posts?: NowPosts;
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

/** An event group with its key's last part. */
type KeyedGroup = EventGroup & { o: string };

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

function toGroup(row: GroupRow): KeyedGroup {
  return { date: row.d, event: NOW_EVENTS[row.k]!, officeId: row.o.startsWith('-') ? null : row.o, n: row.n, workIds: row.ids, o: row.o };
}

/** The key of an event's or a fold's item. */
function itemKey(f: Folded): string {
  const { event, date, officeId } = f.group;
  return f.kind === 'fold' ? `fold:${event}:${date}:${officeId}` : `${event}:${date}:${f.workId}`;
}

/** Event items and fold items, with their cards, office names and place ids. */
async function toItems(folded: Folded[], today: string, openOf: (g: KeyedGroup) => string): Promise<NowRecordItem[]> {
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
  const out: NowRecordItem[] = [];
  let i = 0;
  for (const f of folded) {
    const g = f.group;
    if (f.kind === 'fold') {
      out.push({ type: 'fold', key: itemKey(f), event: g.event, date: g.date, officeId: g.officeId!, officeName: officeName.get(g.officeId!) ?? '', n: g.n, open: openOf(g as KeyedGroup) });
      continue;
    }
    const card = cards[i++];
    // A work gone in a rebuild between the two queries is skipped.
    if (!card) continue;
    out.push({
      type: 'event',
      key: itemKey(f),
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

interface Days {
  from: string;
  to: string;
}

/** One look at the record: up to 51 groups after a key, how many of them fit a page, the items of those, and how many events. */
interface EventPart {
  groups: KeyedGroup[];
  used: number;
  items: NowRecordItem[];
  events: number;
}

const NO_EVENTS: EventPart = { groups: [], used: 0, items: [], events: 0 };

async function readEvents(where: Fragment, days: Days, today: string, after: GroupKey | null, openOf: (g: KeyedGroup) => string): Promise<EventPart> {
  return partOf((await readGroups(where, days, today, after, NOW_PAGE + 1)).map(toGroup), today, openOf);
}

async function partOf(groups: KeyedGroup[], today: string, openOf: (g: KeyedGroup) => string): Promise<EventPart> {
  const { items: folded, used } = foldGroups(groups);
  const items = await toItems(folded, today, openOf);
  // More groups than one page holds: certainly not thin.
  return { groups, used, items, events: used < groups.length ? Number.POSITIVE_INFINITY : eventCount(folded) };
}

const packKey = (g: KeyedGroup): [string, number, string] => [g.date, NOW_EVENTS.indexOf(g.event), g.o];

/** One page of a list: up to 51 groups, folded into at most 50 items, the cursor after the last group shown. */
async function readList(
  where: Fragment,
  scope: string,
  options: { older: boolean; cursor?: string | null; today: string },
  openOf: (g: KeyedGroup) => string,
): Promise<NowList & { events: number }> {
  const from = continueFrom(options.cursor, scope);
  if (!from) return { ...EMPTY, events: 0 };
  const { groups, used, items, events } = await readEvents(where, nowWindow(options.today, options.older), options.today, from.after, openOf);
  const last = groups[used - 1];
  const raw = used < groups.length && last ? pack(packKey(last)) : null;
  const nextCursor = sealCursor(raw, scope, from.depth + 1);
  return raw && !nextCursor ? { items, nextCursor, ended: true, events } : { items, nextCursor, events };
}

/* ───────────────────────── events and people's posts (step 3) ───────────────────────── */

/** All the groups a list can come to, and one more: ten pages of fifty. */
const LIST_GROUPS = MAX_FEED_PAGES * NOW_PAGE + 1;

/** Does `g` stand below `key`, in the order of readGroups? */
function isBelow(g: KeyedGroup, key: GroupKey): boolean {
  const kind = NOW_EVENTS.indexOf(g.event);
  return g.date < key.d || (g.date === key.d && (kind > key.k || (kind === key.k && BigInt(g.o) > BigInt(key.o))));
}

/** What readGroups gives for a page, cut from the first LIST_GROUPS of its list; null when those end before the page does. */
function cutGroups(first: readonly KeyedGroup[], days: Days, after: GroupKey | null): KeyedGroup[] | null {
  const at = first.findIndex((g) => g.date <= days.to && (!after || isBelow(g, after)));
  const page = at < 0 ? [] : first.slice(at, at + NOW_PAGE + 1);
  return page.length > NOW_PAGE || first.length < LIST_GROUPS ? page : null;
}

/** Where both stand after the pages before: the last group and the last post shown, null for one that has shown none. */
interface MergedFrom {
  group: GroupKey | null;
  post: PostKey | null;
  depth: number;
}

function continueMerged(cursor: string | null | undefined, scope: string): MergedFrom | null {
  if (!cursor) return { group: null, post: null, depth: 0 };
  const opened = openCursor(cursor, scope);
  const v = opened && unpack(opened.raw);
  if (!opened || !v || v[0] !== 'N') return null;
  const group = Array.isArray(v[1]) ? groupKeyOf(v[1]) : null;
  const post = postKeyOf(v[2]);
  return group || post ? { group, post, depth: opened.depth } : null;
}

/** The two streams of a list with posts, each from after its own last one. */
interface Streams {
  events(after: GroupKey | null, days: Days): Promise<EventPart>;
  posts(part: PostsPart): Promise<FoundPost[]>;
}

/** One page of events and posts in one order: at most 50 items, the cursor after the last group and the last post shown. */
async function readMerged(
  { events, posts }: Streams,
  place: string,
  { older, cursor, today, now, reader, country }: { older: boolean; cursor?: string | null; today: string; now: Date; reader: NowPosts; country: boolean },
): Promise<NowList & { events: number }> {
  // The chip's list is a list of its own: its cursors hold any day, and would open the events from there.
  const scope = reader.only ? `${place}:posts` : place;
  // As every list with posts, the whole country's ends after five requests (C73). A cursor can be deeper than
  // that: the lists of all followed pages have one scope.
  const pages = country ? MAX_FEED_PAGES_COUNTRY : MAX_FEED_PAGES;
  const from = continueMerged(cursor, scope);
  if (!from || from.depth >= pages) return { ...EMPTY, events: 0 };
  // One list: whatever would stand above the last item shown has come since, and waits for a new look. The
  // posts of a day stand above its events, so after an event only the days before it have posts to show.
  const days = nowWindow(today, older);
  const postDay = from.post && feedClock(new Date(from.post.at)).today;
  const eventDays = postDay && (!from.group || postDay < from.group.d) ? { ...days, to: postDay } : days;
  const postDays = from.group ? { ...days, to: addDays(from.group.d, -1) } : days;
  const [record, found] = await Promise.all([
    reader.only ? NO_EVENTS : events(from.group, eventDays),
    posts({ ...postDays, after: from.post, take: NOW_PAGE + 1 }),
  ]);

  const { items: merged, used } = mergeDays(record.groups, found);
  const posted = await nowPostItems(found.slice(0, used.posts), reader, now);
  // `record` may be everybody's (memoLive): read, never written into. A work gone in a rebuild or a post
  // hidden between two queries has no item, and the page goes on without it.
  const eventItems = new Map(record.items.map((item) => [item.key, item]));
  const postItems = new Map(posted.map((item) => [item.post.id, item]));
  const items: NowItem[] = merged.flatMap((m) => (m.kind === 'post' ? postItems.get(m.post.id) : eventItems.get(itemKey(m))) ?? []);

  const lastGroup = record.groups[used.groups - 1];
  const lastPost = found[used.posts - 1] ?? from.post;
  const group = lastGroup ? packKey(lastGroup) : from.group && [from.group.d, from.group.k, from.group.o];
  const more = used.groups < record.groups.length || used.posts < found.length;
  const raw = more ? pack(['N', group, lastPost && [lastPost.at, lastPost.id]]) : null;
  const nextCursor = from.depth + 1 < pages ? sealCursor(raw, scope, from.depth + 1) : null;
  return raw && !nextCursor ? { items, nextCursor, ended: true, events: record.events } : { items, nextCursor, events: record.events };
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
  const page = await readTarget(target, older, options.cursor ?? null, now, options.posts);
  // Events alone make a reach thin. Of posts alone nothing is counted, so nothing is said.
  if (options.cursor || older || options.posts?.only || !isThin(page.events)) return withoutCount(page);

  const wider = widerReach(page.reach);
  const thin: NowPage = { ...withoutCount(page), thin: true, wider };
  if (page.items.length > 0 || !wider) return thin;
  const next = await getNowPage(placeId, { reach: wider, now, posts: options.posts });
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

async function readTarget(target: Target, older: boolean, cursor: string | null, now: Date, posts?: NowPosts): Promise<NowPage & { events: number }> {
  const today = feedClock(now).today;
  const { placeId, tier } = target.place;
  const scope = `now:${placeId}:${older ? 'older' : 'new'}`;
  const openOf = (g: KeyedGroup) => sealCursor(pack(['F', ...packKey(g), placeId]), FOLD_SCOPE, 1)!;
  // A district takes half a second and the country nearly one: the first visitor after a load pays it.
  const remember = <T>(key: string, compute: () => Promise<T>) => (target.rank >= 2 ? memoLive(`now|${placeId}|${older}|${key}`, compute, now) : compute());
  const page = (list: NowList & { events: number }) => ({ place: target.place, reach: REACH_OF_RANK[target.rank]!, older, ...list });
  const where = placeWhere(placeId, tier);
  if (!posts) return remember(cursor ?? '', async () => page(await readList(where, scope, { older, cursor, today }, openOf)));

  // Of a list with posts only the events are remembered: a post is read each time, or a hidden one would stay.
  // Each new post moves the edges of the pages below it. So a wide area's works are gone through once for the
  // whole list, each page is cut from that, and only the first, which everybody opens, is kept with its cards.
  const window = nowWindow(today, older);
  const firstGroups = () => remember('posts|groups', async () => (await readGroups(where, window, today, null, LIST_GROUPS)).map(toGroup));
  const events = async (after: GroupKey | null, days: Days): Promise<EventPart> => {
    const cut = target.rank >= 2 && cutGroups(await firstGroups(), days, after);
    return cut ? partOf(cut, today, openOf) : readEvents(where, days, today, after, openOf);
  };
  const streams: Streams = {
    events: (after, days) => (after || days.to < window.to ? events(after, days) : remember('posts|events', () => events(after, days))),
    posts: (part) => postsOfReach(target.place, part),
  };
  return page(await readMerged(streams, scope, { older, cursor, today, now, reader: posts, country: placeId === 'BD' }));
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
  const group: KeyedGroup = { date: key.d, event: NOW_EVENTS[key.k]!, officeId: key.o, n: rows.length, workIds: rows.map((r) => r.work_id), o: key.o };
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

/**
 * The feed of what a person follows, from anywhere in the country: the "Following" chip. Read and
 * not stored. The device marks "You follow" itself (PLAN §2c); this only narrows the list.
 */
export async function getNowFollowing(follows: FollowTarget[], options: Omit<NowOptions, 'reach'> = {}): Promise<NowList & { older: boolean }> {
  const older = options.older ?? false;
  const scope = await followingWhere(follows);
  if (!scope) return { ...EMPTY, older };
  const now = options.now ?? new Date();
  const today = feedClock(now).today;
  const name = `now:following:${older ? 'older' : 'new'}`;
  const { cursor, posts } = options;
  const openOf = (g: KeyedGroup) => sealCursor(pack(['G', ...packKey(g)]), FOLLOWING_FOLD_SCOPE, 1)!;
  const streams: Streams = {
    events: (after, days) => readEvents(scope.where, days, today, after, openOf),
    posts: (part) => postsOfFollows(scope, part),
  };
  const list = posts
    ? await readMerged(streams, name, { older, cursor, today, now, reader: posts, country: scope.country })
    : await readList(scope.where, name, { older, cursor, today }, openOf);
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
