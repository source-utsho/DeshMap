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
import { dhakaToday, firmsNow, MAX_TRACKED, openTendersOf, placesNow, recentContractsOf, worksNow } from './watch';

/** Places and firms are read one by one; a few at a time keeps the pool free for page requests. */
const PARALLEL = 4;

async function inBatches<T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += PARALLEL) out.push(...(await Promise.all(items.slice(i, i + PARALLEL).map(run))));
  return out;
}

export async function followUpdates(items: readonly UpdatesRequestItem[], now: Date = new Date()): Promise<UpdatesResponse> {
  const today = dhakaToday(now);
  const byKind = (kind: UpdatesRequestItem['kind']) => items.filter((i) => i.kind === kind);
  const [places, firms, works] = await Promise.all([
    placesNow(sql, byKind('place').map((i) => i.id)),
    firmsNow(sql, byKind('firm').map((i) => i.id)),
    worksNow(sql, byKind('work').map((i) => i.id), today),
  ]);

  // Per place and firm: what is there now, and what of it is news.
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

  // Every card in one query: the followed works, and the news of places and firms (a work once).
  const wanted = new Set<string>();
  for (const w of works.values()) wanted.add(w.workId);
  for (const r of [...placeResults, ...firmResults]) {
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
    const work = works.get(item.id);
    const card = work ? cards.get(work.workId) : undefined;
    if (!work || !card) return { kind: 'work', id: item.id, found: false };
    return { kind: 'work', id: item.id, found: true, card, stage: work.stage, stageAt: work.stageAt };
  });

  return { at: now.toISOString(), items: answer };
}
