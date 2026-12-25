// The feed pane's requests (network step 1): a place's Now feed, a fold opened, and the followed
// list. Browser only; the types come from the server module without its code.

import type { NowFold, NowList, NowPage } from '@/lib/data/now';
import type { AnyPlaceTier } from '@/lib/i18n/glossary';
import type { FollowTarget } from './follow-mark';
import type { Reach } from './rules';

/** The first Now page as the server already has it (C5 hands it to FeedPane, so the pane does not ask again). */
export interface NowFirstData {
  url: string;
  page: NowPage;
}

export interface NowQuery {
  place: string;
  reach: Reach;
  older?: boolean;
  cursor?: string | null;
  /** The chip "People's posts": posts alone (step 3, C25). */
  posts?: boolean;
}

/** The address of one page of a place's feed; the same query gives the same address (the browser caches it a minute). */
export function nowUrl({ place, reach, older, cursor, posts }: NowQuery): string {
  const q = new URLSearchParams({ place, reach });
  if (older) q.set('older', '1');
  if (cursor) q.set('cursor', cursor);
  if (posts) q.set('posts', '1');
  return `/api/now?${q.toString()}`;
}

async function answer<T>(res: Response): Promise<T> {
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
}

export async function fetchNowPage(url: string, signal?: AbortSignal): Promise<NowPage> {
  return answer<NowPage>(await fetch(url, { signal, headers: { accept: 'application/json' } }));
}

export async function fetchNowFold(open: string, signal?: AbortSignal): Promise<NowFold> {
  return answer<NowFold>(await fetch(`/api/now?${new URLSearchParams({ fold: open }).toString()}`, { signal, headers: { accept: 'application/json' } }));
}

// The followed list goes in the body: it does not fit in an address, and an address is logged.
async function postFollowing<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const res = await fetch('/api/now/following', {
    method: 'POST',
    signal,
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  return answer<T>(res);
}

export function fetchFollowing(items: FollowTarget[], options: Pick<NowQuery, 'older' | 'cursor' | 'posts'> = {}, signal?: AbortSignal): Promise<NowList & { older: boolean }> {
  return postFollowing({ items, ...(options.older ? { older: true } : {}), ...(options.cursor ? { cursor: options.cursor } : {}), ...(options.posts ? { posts: true } : {}) }, signal);
}

export function fetchFollowingFold(items: FollowTarget[], fold: string, signal?: AbortSignal): Promise<NowFold> {
  return postFollowing({ items, fold }, signal);
}

/**
 * The reaches the row offers for the map's place (A8): never narrower than the place itself; the
 * union only when the map is on a union (or a pourashava, its town equal); a division, which has
 * nothing between it and the country, reads as the district reach (the server's resolveTarget).
 */
export function reachOptions(tier: AnyPlaceTier | null): Reach[] {
  switch (tier) {
    case 'union':
    case 'pourashava':
      return ['union', 'upazila', 'district', 'country'];
    case 'upazila':
    case 'city_corporation':
      return ['upazila', 'district', 'country'];
    case 'district':
    case 'division':
      return ['district', 'country'];
    default:
      return ['country'];
  }
}

/** The upazila when the row has it (A8's default), else the narrowest the place allows. */
export function defaultReach(options: readonly Reach[]): Reach {
  return options.includes('upazila') ? 'upazila' : options[0];
}
