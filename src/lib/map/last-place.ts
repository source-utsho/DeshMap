// The last place a visitor looked at, remembered on their device (docs/SPEC.md §1 "The last place is
// remembered on the device"). Only the place's id and name: never a position. Browser storage can be
// missing or refuse (private windows, blocked site data), so every access is guarded and the map
// works without it.

import type { AnyPlaceTier } from '../i18n/glossary';
import { isPlaceTier } from '../i18n/glossary';
import { isPlaceId } from '../ids';
import type { PhotoLimits, PostPage } from '../posts/types';
import type { BBox } from './config';

const KEY = 'deshmap.lastPlace';
/** Set for the rest of the visit once the remembered place has been opened, so closing it stays closed. */
const RESTORED_KEY = 'deshmap.lastPlaceOpened';

export interface LastPlace {
  placeId: string;
  tier: AnyPlaceTier;
  nameBn: string;
  nameEn: string;
  bbox: BBox | null;
}

type KeyValue = Pick<Storage, 'getItem' | 'setItem'>;

function local(): KeyValue | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function session(): KeyValue | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function readLastPlace(storage: KeyValue | null = local()): LastPlace | null {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<LastPlace>;
    if (typeof v.placeId !== 'string' || !isPlaceId(v.placeId) || !isPlaceTier(v.tier)) return null;
    const bbox = Array.isArray(v.bbox) && v.bbox.length === 4 && v.bbox.every((n) => typeof n === 'number') ? (v.bbox as BBox) : null;
    return { placeId: v.placeId, tier: v.tier, nameBn: String(v.nameBn ?? ''), nameEn: String(v.nameEn ?? ''), bbox };
  } catch {
    return null;
  }
}

export function saveLastPlace(place: LastPlace, storage: KeyValue | null = local()): void {
  try {
    storage?.setItem(KEY, JSON.stringify(place));
  } catch {
    // Storage full or refused: the map still works, it just will not remember.
  }
}

/**
 * Whether to open the remembered place: only on a bare map address (no place, no work in it — a
 * shared link is opened as shared) and only once per visit.
 */
export function shouldRestore(search: URLSearchParams, storage: KeyValue | null = session()): boolean {
  if (search.has('place') || search.has('work')) return false;
  try {
    return storage?.getItem(RESTORED_KEY) !== '1';
  } catch {
    return false;
  }
}

export function markRestored(storage: KeyValue | null = session()): void {
  try {
    storage?.setItem(RESTORED_KEY, '1');
  } catch {
    // Nothing to do: at worst the place is opened again on the next bare address.
  }
}

/**
 * On arrival at the map: whether to open the remembered place now, and this visit is marked as
 * restored either way. An address that names a place counts as this visit's place: closing it
 * later (offline a full page load of the bare map) must not bring it back (review round 3).
 */
export function takeRestore(search: URLSearchParams, storage: KeyValue | null = session()): boolean {
  const restore = shouldRestore(search, storage);
  markRestored(storage);
  return restore;
}

/**
 * The place a visit opens on, of a bare map address (network step 2, B16): the signed-in member's
 * place, which the server hands in (their "here now" place or their area), ahead of the place this
 * device looked at last.
 */
export function startPlace(given: LastPlace | null | undefined, last: LastPlace | null): LastPlace | null {
  return given ?? last;
}

/**
 * What the map route tells its client parts about sign-up (network step 2, PLAN §4), only while
 * DESHMAP_NET_SIGNUP is on: from src/app/page.tsx through HomeShell and Panes to FeedPane.
 */
export interface Signup {
  /** The Join button may be offered: signed out (C6 adds "and a way is set up", decision q). */
  join: boolean;
  /** Where a bare address opens for this member (startPlaceOf); null when signed out or none. */
  start: LastPlace | null;
  /** "Keep my area where I am" is on (C9): Panes loads here-now. */
  here?: true;
  /** People's posts are on (step 3, postsLive()). Not there while they are off. */
  posts?: {
    /** The member it is drawn for, by their tag (drawnFor of src/lib/posts/mark.ts); null for a visitor. */
    member: string | null;
    /** What "Post" in the feed offers before a search (C2): the work that is open on the map, then the place. None for the whole country. */
    near: PostPage[];
    /** The button's words, which are not in the browser: `compose.post.button`, and `compose.lead.post` for a visitor. */
    label: string;
    lead: string;
    /** photoLimits(): what the position of a photo must keep to. */
    limits: PhotoLimits;
  };
  /** The way to "My page" (step 3, C27), and whether something there is new. Not there for a visitor. */
  me?: { news: boolean };
}
