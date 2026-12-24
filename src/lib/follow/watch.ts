// What a followed place, work, firm or office looks like now, read from `pub` (docs/DATA.md §3): the
// open tenders of a place, the stage of a work, the recent contracts of a firm, the new tenders and
// contracts of an office. Used by /following
// (src/lib/follow/updates.ts) and by the alerts worker (worker/jobs/alerts.ts), so it takes the
// database as an argument and is not tied to Next.js ('server-only' is not imported: the worker
// runs under plain Node). Every query is parameterised and reads by an index the build makes:
// work_place (<tier column>, stage, …), work (stage, …), record (firm_id, signed_at) where contract.

import type { ISql } from 'postgres';
import { feedStage, undatedIsUnpublished, isStage, isPlaceTier, type AnyPlaceTier, type StageKey } from '../i18n/glossary';
import type { PlaceRef } from '../data/types';
import { dhakaParts } from '../format';

/** The open tenders of a national or division follow are many: only the newest are tracked. */
export const MAX_TRACKED = 300;
/** A firm's "new contracts": signed in this many days. Older ones arriving late are not news. */
export const CONTRACT_WINDOW_DAYS = 180;

export interface WatchedPlace extends PlaceRef {
  /** The id that was followed, when the place has since been merged into another (`placeId`). */
  followedId: string;
  districtId: string | null;
}

interface PlaceRow {
  place_id: string;
  tier: string;
  name_bn: string;
  name_en: string;
  slug: string;
  district_id: string | null;
  status: string;
  successor_id: string | null;
}

/** The followed places, by the id followed. A place no longer current stands for its successor. */
export async function placesNow(db: ISql, ids: readonly string[]): Promise<Map<string, WatchedPlace>> {
  const out = new Map<string, WatchedPlace>();
  if (ids.length === 0) return out;
  const rows = await db<(PlaceRow & { followed: string })[]>`
    select f.id as followed, p.place_id, p.tier, p.name_bn, p.name_en, p.slug, p.district_id, p.status, p.successor_id
      from unnest(${ids as string[]}::text[]) as f(id)
      join pub.place o on o.place_id = f.id
      join pub.place p on p.place_id = case when o.status <> 'current' and o.successor_id is not null then o.successor_id else o.place_id end`;
  for (const r of rows) {
    out.set(r.followed, {
      followedId: r.followed,
      placeId: r.place_id,
      tier: (isPlaceTier(r.tier) ? r.tier : 'union') as AnyPlaceTier,
      nameBn: r.name_bn,
      nameEn: r.name_en,
      slug: r.slug,
      districtId: r.district_id,
    });
  }
  return out;
}

/** An open tender of a place: the work, and the tender's record id (the work's anchor while it is open). */
export interface OpenTender {
  itemId: string;
  workId: string;
  publishedAt: string | null;
  closesAt: string | null;
  headlineBn: string | null;
  headlineEn: string | null;
}

interface TenderRow {
  item_id: string;
  work_id: string;
  published_at: Date | null;
  closes_at: Date | null;
  headline_bn: string | null;
  headline_en: string | null;
}

/**
 * The tenders open now in a place, newest published first (at most MAX_TRACKED): the works of
 * docs/SPEC.md §2 "Tender open now", placed in the place itself (never "also somewhere in…").
 * The whole set rather than "published since": a tender the source published days ago but DeshMap
 * learnt of only now is news too, and the caller tells new from seen by id.
 */
export async function openTendersOf(db: ISql, place: Pick<WatchedPlace, 'placeId' | 'tier'>, now: Date = new Date()): Promise<OpenTender[]> {
  const open = db`w.stage = 'tender_open' and (w.closes_at is null or w.closes_at > ${now})`;
  let rows: TenderRow[];
  switch (place.tier) {
    case 'national':
      rows = await db<TenderRow[]>`
        select w.anchor_record_id as item_id, w.work_id::text as work_id, w.published_at, w.closes_at, w.headline_bn, w.headline_en
          from pub.work w where ${open}
         order by w.published_at desc nulls last, w.work_id desc limit ${MAX_TRACKED}`;
      break;
    case 'division':
      rows = await db<TenderRow[]>`
        select x.* from (
          select distinct on (w.work_id) w.anchor_record_id as item_id, w.work_id::text as work_id, w.published_at, w.closes_at, w.headline_bn, w.headline_en
            from pub.place d
            join pub.work_place wp on wp.district_id = d.place_id and wp.stage = 'tender_open'
            join pub.work w on w.work_id = wp.work_id
           where d.parent_id = ${place.placeId} and d.tier = 'district' and ${open}
           order by w.work_id) x
         order by x.published_at desc nulls last, x.work_id desc limit ${MAX_TRACKED}`;
      break;
    default: {
      const column =
        place.tier === 'district'
          ? db`wp.district_id = ${place.placeId}`
          : place.tier === 'upazila' || place.tier === 'city_corporation'
            ? db`wp.upazila_id = ${place.placeId}`
            : db`wp.union_id = ${place.placeId}`;
      rows = await db<TenderRow[]>`
        select x.* from (
          select distinct on (w.work_id) w.anchor_record_id as item_id, w.work_id::text as work_id, w.published_at, w.closes_at, w.headline_bn, w.headline_en
            from pub.work_place wp
            join pub.work w on w.work_id = wp.work_id
           where ${column} and wp.stage = 'tender_open' and ${open}
           order by w.work_id) x
         order by x.published_at desc nulls last, x.work_id desc limit ${MAX_TRACKED}`;
    }
  }
  return rows
    .filter((r) => r.item_id)
    .map((r) => ({
      itemId: r.item_id,
      workId: r.work_id,
      publishedAt: r.published_at ? r.published_at.toISOString() : null,
      closesAt: r.closes_at ? r.closes_at.toISOString() : null,
      headlineBn: r.headline_bn,
      headlineEn: r.headline_en,
    }));
}

export interface WatchedFirm {
  firmId: string;
  name: string;
  nContracts: number;
}

export async function firmsNow(db: ISql, ids: readonly string[]): Promise<Map<string, WatchedFirm>> {
  const out = new Map<string, WatchedFirm>();
  if (ids.length === 0) return out;
  const rows = await db<{ firm_id: string; name: string; n_contracts: number | null }[]>`
    select f.firm_id::text as firm_id, f.name, f.n_contracts from pub.firm f where f.firm_id = any(${ids as string[]}::bigint[])`;
  for (const r of rows) out.set(r.firm_id, { firmId: r.firm_id, name: r.name, nContracts: Number(r.n_contracts ?? 0) });
  return out;
}

/** A contract a firm signed: the contract's record id, and its work. */
export interface FirmContract {
  itemId: string;
  workId: string;
  signedAt: string | null;
  valueTaka: string | null;
  headlineBn: string | null;
  headlineEn: string | null;
}

/** The firm's contracts signed in the last CONTRACT_WINDOW_DAYS, newest first (at most MAX_TRACKED). */
export async function recentContractsOf(db: ISql, firmId: string, now: Date = new Date()): Promise<FirmContract[]> {
  const from = new Date(now.getTime() - CONTRACT_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  const rows = await db<{ item_id: string; work_id: string | null; signed_at: string | null; value_taka: string | null; headline_bn: string | null; headline_en: string | null }[]>`
    select r.record_id as item_id, r.work_id::text as work_id, r.signed_at::text as signed_at, r.value_taka::text as value_taka,
           w.headline_bn, w.headline_en
      from pub.record r
      left join pub.work w on w.work_id = r.work_id
     where r.kind = 'contract' and r.firm_id = ${firmId}::bigint and r.signed_at >= ${from}::date
     order by r.signed_at desc, r.record_id desc
     limit ${MAX_TRACKED}`;
  return rows
    .filter((r) => r.work_id)
    .map((r) => ({ itemId: r.item_id, workId: r.work_id!, signedAt: r.signed_at, valueTaka: r.value_taka, headlineBn: r.headline_bn, headlineEn: r.headline_en }));
}

/** A tender an office published or a contract it signed: one event of one of its works. */
export interface OfficeNews {
  /** "tender:<work id>" or "signed:<work id>": a work has at most one of each, so the ids are unique. */
  itemId: string;
  event: 'tender' | 'signed';
  workId: string;
  /** Publication (ISO timestamp) or signing ("YYYY-MM-DD"). */
  at: string;
}

/**
 * An office's new tenders (published in the last CONTRACT_WINDOW_DAYS, not cancelled) and newly
 * signed contracts (signed in the same window), newest first, at most MAX_TRACKED. Read from the
 * works by `work_office`, the events the feed uses (network step 1 PLAN §2 b): never a date after
 * today.
 */
export async function recentOfficeNewsOf(db: ISql, officeId: string, now: Date = new Date()): Promise<OfficeNews[]> {
  const today = dhakaToday(now);
  const from = dhakaToday(new Date(now.getTime() - CONTRACT_WINDOW_DAYS * 86_400_000));
  // A signing date is a Dhaka day: as an instant it is that day's midnight in Dhaka, so it sorts
  // against publication times the way a reader would.
  const rows = await db<{ work_id: string; event: 'tender' | 'signed'; at: Date; signed_day: string | null }[]>`
    select w.work_id::text as work_id, e.event, e.at, w.signed_at::text as signed_day
      from pub.work w
     cross join lateral (values ('tender', case when w.stage <> 'cancelled' then w.published_at end),
                               ('signed', w.signed_at::timestamp at time zone 'Asia/Dhaka')) e(event, at)
     where w.office_id = ${officeId}::bigint and e.at is not null
       and (e.at at time zone 'Asia/Dhaka')::date between ${from}::date and ${today}::date
       and e.at <= ${now}
     order by e.at desc, w.work_id desc, e.event desc
     limit ${MAX_TRACKED}`;
  return rows.map((r) => ({
    itemId: `${r.event}:${r.work_id}`,
    event: r.event,
    workId: r.work_id,
    at: r.event === 'signed' ? r.signed_day! : r.at.toISOString(),
  }));
}

/** A followed work as it is now. */
export interface WatchedWork {
  followedId: string;
  workId: string;
  /** Its public address now (the anchor moves on as the work advances: plan → tender → contract). */
  recordId: string;
  stage: StageKey;
  stageAt: string | null;
  headlineBn: string | null;
  headlineEn: string | null;
}

/** The followed works by the record id followed (any member record of the work). */
export async function worksNow(db: ISql, recordIds: readonly string[], today: string): Promise<Map<string, WatchedWork>> {
  const out = new Map<string, WatchedWork>();
  if (recordIds.length === 0) return out;
  const rows = await db<
    {
      followed: string;
      work_id: string;
      anchor_record_id: string | null;
      stage: string | null;
      overdue: boolean | null;
      status_published: boolean | null;
      planned_completion: string | null;
      stage_at: string | null;
      headline_bn: string | null;
      headline_en: string | null;
    }[]
  >`
    select f.id as followed, w.work_id::text as work_id, w.anchor_record_id, w.stage, w.overdue, w.status_published,
           w.planned_completion::text as planned_completion, w.stage_at::text as stage_at, w.headline_bn, w.headline_en
      from unnest(${recordIds as string[]}::text[]) as f(id)
      join pub.record r on r.record_id = f.id
      join pub.work w on w.work_id = r.work_id`;
  for (const r of rows) {
    const stage = feedStage(
      {
        stage: isStage(r.stage) ? r.stage : 'planned',
        overdue: r.overdue,
        statusPublished: r.status_published,
        plannedCompletion: r.planned_completion,
        council: undatedIsUnpublished(r.anchor_record_id),
      },
      today,
    );
    out.set(r.followed, {
      followedId: r.followed,
      workId: r.work_id,
      recordId: r.anchor_record_id ?? r.followed,
      stage,
      stageAt: r.stage_at,
      headlineBn: r.headline_bn,
      headlineEn: r.headline_en,
    });
  }
  return out;
}

/** Today in Dhaka, "YYYY-MM-DD": the day the feed's stage rules are read against. */
export function dhakaToday(now: Date = new Date()): string {
  const p = dhakaParts(now)!;
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}
