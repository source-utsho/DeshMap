// What is new for each followed item (POST /api/follow/updates; docs/SPEC.md §9 "/following shows
// what is new"). The device says what it follows and what it saw last time; the answer is the
// item as it is now, which of its tenders or contracts are news, and their cards. Nothing is stored:
// for a visitor the server never learns the list beyond this request.

import 'server-only';
import { sql } from '../db';
import { loadCards } from '../data/card';
import type { WorkCardData } from '../data/types';
import { NEWS_CARDS, type FollowedNow, type NewsCard, type UpdatesRequestItem, type UpdatesResponse } from './api';
import { newIds, type Tracked } from './news';
import { dhakaToday, firmsNow, MAX_TRACKED, openTendersOf, placesNow, recentContractsOf, recentOfficeNewsOf, worksNow } from './watch';

/** Places, firms and offices are read one by one; a few at a time keeps the pool free for page requests. */
const PARALLEL = 4;

async function inBatches<T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += PARALLEL) out.push(...(await Promise.all(items.slice(i, i + PARALLEL).map(run))));
  return out;
}

export interface WatchedOffice {
  officeId: string;
  name: string;
  nWorks: number;
}

/** The followed offices that are in the record, by id (pub.office; the id is the office page's). */
export async function officesNow(ids: readonly string[]): Promise<Map<string, WatchedOffice>> {
  const out = new Map<string, WatchedOffice>();
  if (ids.length === 0) return out;
  const rows = await sql<{ office_id: string; name: string; n_works: number | null }[]>`
    select o.office_id::text as office_id, o.name, o.n_works from pub.office o where o.office_id = any(${ids as string[]}::bigint[])`;
  for (const r of rows) out.set(r.office_id, { officeId: r.office_id, name: r.name, nWorks: Number(r.n_works ?? 0) });
  return out;
}

export async function followUpdates(items: readonly UpdatesRequestItem[], now: Date = new Date()): Promise<UpdatesResponse> {
  const today = dhakaToday(now);
  const byKind = (kind: UpdatesRequestItem['kind']) => items.filter((i) => i.kind === kind);
  const [places, firms, works, offices] = await Promise.all([
    placesNow(sql, byKind('place').map((i) => i.id)),
    firmsNow(sql, byKind('firm').map((i) => i.id)),
    worksNow(sql, byKind('work').map((i) => i.id), today),
    officesNow(byKind('office').map((i) => i.id)),
  ]);

  // Per place, firm and office: what is there now, and what of it is news.
  interface Pending {
    item: UpdatesRequestItem;
    ids: string[];
    newIds: string[];
    /** The work of each news item, newest first. */
    newsWorks: { itemId: string; workId: string }[];
    count: number;
  }
  const placeResults = await inBatches(byKind('place'), async (item): Promise<Pending | null> => {
    const place = places.get(item.id);
    if (!place) return null;
    const open = await openTendersOf(sql, place, now);
    const tracked: Tracked[] = open.map((o) => ({ id: o.itemId, at: o.publishedAt }));
    const fresh = new Set(newIds(tracked, item.seen, item.since));
    return { item, ids: open.map((o) => o.itemId), newIds: [...fresh], newsWorks: open.filter((o) => fresh.has(o.itemId)).map((o) => ({ itemId: o.itemId, workId: o.workId })), count: open.length };
  });
  const firmResults = await inBatches(byKind('firm'), async (item): Promise<Pending | null> => {
    if (!firms.has(item.id)) return null;
    const contracts = await recentContractsOf(sql, item.id, now);
    const tracked: Tracked[] = contracts.map((c) => ({ id: c.itemId, at: c.signedAt }));
    const fresh = new Set(newIds(tracked, item.seen, item.since));
    return { item, ids: contracts.map((c) => c.itemId), newIds: [...fresh], newsWorks: contracts.filter((c) => fresh.has(c.itemId)).map((c) => ({ itemId: c.itemId, workId: c.workId })), count: contracts.length };
  });
  const officeResults = await inBatches(byKind('office'), async (item): Promise<Pending | null> => {
    if (!offices.has(item.id)) return null;
    const events = await recentOfficeNewsOf(sql, item.id, now);
    const tracked: Tracked[] = events.map((e) => ({ id: e.itemId, at: e.at }));
    const fresh = new Set(newIds(tracked, item.seen, item.since));
    return { item, ids: events.map((e) => e.itemId), newIds: events.filter((e) => fresh.has(e.itemId)).map((e) => e.itemId), newsWorks: events.filter((e) => fresh.has(e.itemId)).map((e) => ({ itemId: e.itemId, workId: e.workId })), count: events.length };
  });

  // Every card in one query: the followed works, and the news of places and firms (a work once).
  const wanted = new Set<string>();
  for (const w of works.values()) wanted.add(w.workId);
  for (const r of [...placeResults, ...firmResults, ...officeResults]) {
    if (!r) continue;
    const seenWorks = new Set<string>();
    for (const n of r.newsWorks) {
      if (seenWorks.size >= NEWS_CARDS) break;
      if (!seenWorks.has(n.workId)) seenWorks.add(n.workId);
    }
    for (const id of seenWorks) wanted.add(id);
  }
  const cards = new Map<string, WorkCardData>();
  for (const card of await loadCards([...wanted].map((workId) => ({ workId })), today)) cards.set(card.workId, card);

  const newsOf = (r: Pending): NewsCard[] => {
    const out: NewsCard[] = [];
    const used = new Set<string>();
    for (const n of r.newsWorks) {
      if (out.length >= NEWS_CARDS) break;
      const card = cards.get(n.workId);
      if (!card || used.has(n.workId)) continue;
      used.add(n.workId);
      out.push({ itemId: n.itemId, card });
    }
    return out;
  };

  const placeById = new Map(placeResults.filter((r): r is Pending => r !== null).map((r) => [r.item.id, r]));
  const firmById = new Map(firmResults.filter((r): r is Pending => r !== null).map((r) => [r.item.id, r]));
  const officeById = new Map(officeResults.filter((r): r is Pending => r !== null).map((r) => [r.item.id, r]));

  const answer: FollowedNow[] = items.map((item): FollowedNow => {
    if (item.kind === 'place') {
      const place = places.get(item.id);
      const r = placeById.get(item.id);
      if (!place || !r) return { kind: 'place', id: item.id, found: false };
      return {
        kind: 'place',
        id: item.id,
        found: true,
        place: { placeId: place.placeId, tier: place.tier, nameBn: place.nameBn, nameEn: place.nameEn, slug: place.slug },
        openTenders: r.count,
        openCapped: r.count >= MAX_TRACKED,
        ids: r.ids,
        newIds: r.newIds,
        news: newsOf(r),
      };
    }
    if (item.kind === 'firm') {
      const firm = firms.get(item.id);
      const r = firmById.get(item.id);
      if (!firm || !r) return { kind: 'firm', id: item.id, found: false };
      return { kind: 'firm', id: item.id, found: true, firm, ids: r.ids, newIds: r.newIds, news: newsOf(r) };
    }
    if (item.kind === 'office') {
      const office = offices.get(item.id);
      const r = officeById.get(item.id);
      if (!office || !r) return { kind: 'office', id: item.id, found: false };
      const newTenders = r.newIds.filter((id) => id.startsWith('tender:')).length;
      return { kind: 'office', id: item.id, found: true, office, ids: r.ids, newIds: r.newIds, newTenders, newContracts: r.newIds.length - newTenders, news: newsOf(r) };
    }
    const work = works.get(item.id);
    const card = work ? cards.get(work.workId) : undefined;
    if (!work || !card) return { kind: 'work', id: item.id, found: false };
    return { kind: 'work', id: item.id, found: true, card, stage: work.stage, stageAt: work.stageAt };
  });

  return { at: now.toISOString(), items: answer };
}
