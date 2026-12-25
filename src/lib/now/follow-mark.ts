// The "You follow" mark on a feed item (network step 1, A12). Decided on the device from the
// device's own list: the server never learns which item a person is following (PLAN §2c).
// Pure; safe in the browser.

import type { NowItem } from '@/lib/data/now';
import { followKey, normaliseFollowId, type FollowItem, type FollowKind } from '@/lib/follow/types';

export interface FollowTarget {
  kind: FollowKind;
  id: string;
}

/** What is sent to `/api/now/following`: the kind and the id, never when each was followed. */
export function followTargets(items: readonly FollowItem[]): FollowTarget[] {
  return items.map(({ kind, id }) => ({ kind, id }));
}

/**
 * True when the work, its buying office, its firm or one of its places (union, upazila, district)
 * is followed, or the whole country is. A post on a work is marked as the work's events are; one on
 * another page when that page is followed, or a place above it. A fold has only an office: no place
 * can mark it, but the country still does, since everything is in it.
 */
export function followMark(item: NowItem, follows: readonly FollowTarget[]): boolean {
  if (follows.length === 0) return false;
  const keys = new Set<string>();
  for (const f of follows) {
    const id = normaliseFollowId(f.kind, f.id);
    if (id) keys.add(followKey(f.kind, id));
  }
  if (keys.has(followKey('place', 'BD'))) return true;
  if (item.officeId && keys.has(followKey('office', item.officeId))) return true;
  if (item.type === 'fold') return false;
  const recordId = item.type === 'event' ? item.card.recordId : item.post.page.kind === 'work' ? item.post.page.id : null;
  const work = recordId && normaliseFollowId('work', recordId);
  if (work && keys.has(followKey('work', work))) return true;
  if (item.firmId && keys.has(followKey('firm', item.firmId))) return true;
  return item.placeIds.some((p) => keys.has(followKey('place', p)));
}
