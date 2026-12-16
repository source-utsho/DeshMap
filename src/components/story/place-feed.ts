// The place's feed as the stories pane shows it (docs/DESIGN.md "Stories"), and what the pane had
// when it went away. Kept in module state for this page's life (never stored, never sent): Back from
// a work's full page re-creates the map route, and the list then comes back with its cards, its
// "more" pages and its scroll instead of starting at the top again (X3 check). A pin's story takes
// its "next work" list from the same feed (Panes.tsx). Pure parts unit-tested (place-feed.test.ts).

import type { PlaceFeed } from '@/lib/data/types';
import { filterQuery } from '@/lib/map/home-link';
import type { HomeView } from '@/lib/map/home-view';

/** The first view of the stories pane for the map's place and filters: GET /api/stories. */
export function storiesUrl(view: Pick<HomeView, 'place' | 'filters'>): string {
  const params = new URLSearchParams(filterQuery(view.filters));
  if (view.place) params.set('place', view.place.placeId);
  const q = params.toString();
  return q ? `/api/stories?${q}` : '/api/stories';
}

export async function fetchStories(url: string, signal?: AbortSignal): Promise<PlaceFeed> {
  const res = await fetch(url, { signal, headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as PlaceFeed;
}

/** A list older than this is fetched again (the hourly tender job adds works). */
export const KEEP_MS = 30 * 60_000;

export interface KeptList<Extra = unknown> {
  url: string;
  feed: PlaceFeed;
  /** The "more" pages of each section (StoriesPane's own shape). */
  extra: Extra;
  scrollTop: number;
  /** When the feed was fetched (ms). */
  at: number;
}

let kept: KeptList | null = null;

/** What the pane had for `url`, while fresh; null otherwise. */
export function keptList<Extra>(url: string, now: number = Date.now()): KeptList<Extra> | null {
  return kept && kept.url === url && now - kept.at < KEEP_MS ? (kept as KeptList<Extra>) : null;
}

export function keepList(list: KeptList | null): void {
  kept = list;
}

/** The pane's scroll, as it moves (cheap: one number). */
export function keepScroll(url: string, scrollTop: number): void {
  if (kept && kept.url === url) kept.scrollTop = scrollTop;
}

/** Every work of a feed in the order shown (the sections in order, their cards in order). */
export function feedOrder(feed: Pick<PlaceFeed, 'sections'>): string[] {
  return feed.sections.flatMap((s) => s.items.map((w) => w.recordId));
}

/**
 * The list a story opened from a pin walks through: the place's feed, where the work stands in it;
 * a work not among the feed's first cards goes first, followed by the feed. Each work once.
 */
export function queueAround(order: readonly string[], recordId: string): string[] {
  const unique = [...new Set(order)];
  return unique.includes(recordId) ? unique : [recordId, ...unique];
}
