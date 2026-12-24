// What /following shows for each followed item, from the server's answer and what the device
// remembers (docs/SPEC.md §9 "what is new since the last visit"). Pure: tested in view.test.ts.

import type { PlaceRef, WorkCardData } from '../data/types';
import type { NewsCard, UpdatesRequestItem, UpdatesResponse } from './api';
import { afterVisit, seenForRequest, shownStageNews, stageNews, type StageNews } from './news';
import type { DeviceState, Seen } from './state';
import { followKey, type FollowKind } from './types';

export type DisplayItem =
  | { kind: 'place'; id: string; since: string; found: true; place: PlaceRef; openTenders: number; openCapped: boolean; newCount: number; news: NewsCard[] }
  | { kind: 'firm'; id: string; since: string; found: true; firm: { firmId: string; name: string; nContracts: number }; newCount: number; news: NewsCard[] }
  | { kind: 'work'; id: string; since: string; found: true; card: WorkCardData; stageNews: StageNews | null }
  | {
      kind: 'office';
      id: string;
      since: string;
      found: true;
      office: { officeId: string; name: string; nWorks: number };
      newCount: number;
      newTenders: number;
      newContracts: number;
      news: NewsCard[];
    }
  | { kind: FollowKind; id: string; since: string; found: false };

/** The request for /api/follow/updates: every item, with what was seen of it last time. */
export function updatesRequest(state: DeviceState, now: Date): UpdatesRequestItem[] {
  return state.items.map((item) => ({
    kind: item.kind,
    id: item.id,
    since: item.since,
    ...(item.kind === 'work' ? {} : { seen: seenForRequest(state.seen[followKey(item.kind, item.id)], now) }),
  }));
}

/**
 * The items to show, and what the device should remember from this visit. Items followed after the
 * request left (not in the answer) are left for the next one.
 */
export function visit(state: DeviceState, answer: UpdatesResponse, now: Date): { items: DisplayItem[]; seen: Record<string, Seen> } {
  const byKey = new Map(answer.items.map((i) => [followKey(i.kind, i.id), i]));
  const items: DisplayItem[] = [];
  const seen: Record<string, Seen> = { ...state.seen };
  for (const followed of state.items) {
    const key = followKey(followed.kind, followed.id);
    const now_ = byKey.get(key);
    if (!now_) continue;
    const previous = state.seen[key];
    if (!now_.found) {
      items.push({ kind: followed.kind, id: followed.id, since: followed.since, found: false });
      continue;
    }
    if (now_.kind === 'work') {
      const found = stageNews(previous?.stage, now_.stage, now_.stageAt, followed.since);
      items.push({ kind: 'work', id: followed.id, since: followed.since, found: true, card: now_.card, stageNews: shownStageNews(previous, found, now) });
      seen[key] = afterVisit(previous, now, { stage: now_.stage, stageNews: found });
      continue;
    }
    if (now_.kind === 'place') {
      items.push({ kind: 'place', id: followed.id, since: followed.since, found: true, place: now_.place, openTenders: now_.openTenders, openCapped: now_.openCapped, newCount: now_.newIds.length, news: now_.news });
    } else if (now_.kind === 'firm') {
      items.push({ kind: 'firm', id: followed.id, since: followed.since, found: true, firm: now_.firm, newCount: now_.newIds.length, news: now_.news });
    } else {
      items.push({
        kind: 'office',
        id: followed.id,
        since: followed.since,
        found: true,
        office: now_.office,
        newCount: now_.newIds.length,
        newTenders: now_.newTenders,
        newContracts: now_.newContracts,
        news: now_.news,
      });
    }
    seen[key] = afterVisit(previous, now, { ids: now_.ids, newIds: now_.newIds });
  }
  return { items, seen };
}

/** How much is new in an item: tenders or contracts, or 1 for a change of stage. */
export function newsCount(item: DisplayItem): number {
  if (!item.found) return 0;
  if (item.kind === 'work') return item.stageNews ? 1 : 0;
  return item.newCount;
}

/** Items of one kind, those with news first, then the most recently followed. */
export function ordered(items: readonly DisplayItem[], kind: FollowKind): DisplayItem[] {
  return items
    .filter((i) => i.kind === kind)
    .map((item, index) => ({ item, index }))
    .sort((a, b) => Number(newsCount(b.item) > 0) - Number(newsCount(a.item) > 0) || a.index - b.index)
    .map((x) => x.item);
}
