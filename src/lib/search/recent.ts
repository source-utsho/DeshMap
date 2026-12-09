// Recent searches, kept on the device only (localStorage) — never sent to the server. Two kinds:
// a query typed and searched, and a result chosen (a place, a work, a firm, an office), which opens
// again in one tap. Isomorphic and pure over a Storage-like object, so it is unit-tested; every
// read and write survives a browser that refuses storage (private windows, full quota).

import { queryKey } from './query';

export const RECENT_KEY = 'deshmap.search.recent.v1';
export const RECENT_MAX = 8;

export type RecentKind = 'place' | 'work' | 'firm' | 'office';

export type RecentEntry =
  | { type: 'query'; q: string; at: number }
  | { type: 'pick'; kind: RecentKind; href: string; label: string; detail?: string; at: number };

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function entryKey(e: RecentEntry): string {
  return e.type === 'query' ? `q:${queryKey(e.q)}` : `p:${e.href}`;
}

const SAFE_HREF = /^\/(?:place|w|firm|office|search)\/?[^\s]*$/;

function valid(e: unknown): e is RecentEntry {
  if (!e || typeof e !== 'object') return false;
  const r = e as Record<string, unknown>;
  if (typeof r.at !== 'number') return false;
  if (r.type === 'query') return typeof r.q === 'string' && r.q.trim().length > 0 && r.q.length <= 200;
  if (r.type === 'pick') {
    // Only links into the site itself: the list is read back into hrefs.
    return (
      typeof r.href === 'string' &&
      SAFE_HREF.test(r.href) &&
      typeof r.label === 'string' &&
      r.label.length > 0 &&
      r.label.length <= 300 &&
      (r.detail === undefined || typeof r.detail === 'string') &&
      ['place', 'work', 'firm', 'office'].includes(r.kind as string)
    );
  }
  return false;
}

/** The list, newest first. Empty when storage is missing, refused or holds something unreadable. */
export function readRecent(storage: StorageLike | null | undefined): RecentEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(valid).slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

function write(storage: StorageLike | null | undefined, entries: RecentEntry[]): RecentEntry[] {
  try {
    if (entries.length) storage?.setItem(RECENT_KEY, JSON.stringify(entries));
    else storage?.removeItem(RECENT_KEY);
  } catch {
    // Storage refused (private window, quota): the list lives only as long as the page.
  }
  return entries;
}

/** Puts an entry first (a repeat moves up instead of appearing twice) and keeps RECENT_MAX. */
export function addRecent(storage: StorageLike | null | undefined, entry: RecentEntry): RecentEntry[] {
  if (!valid(entry)) return readRecent(storage);
  const key = entryKey(entry);
  const rest = readRecent(storage).filter((e) => entryKey(e) !== key);
  return write(storage, [entry, ...rest].slice(0, RECENT_MAX));
}

export function removeRecent(storage: StorageLike | null | undefined, entry: RecentEntry): RecentEntry[] {
  const key = entryKey(entry);
  return write(
    storage,
    readRecent(storage).filter((e) => entryKey(e) !== key),
  );
}

export function clearRecent(storage: StorageLike | null | undefined): RecentEntry[] {
  return write(storage, []);
}

/** The browser's localStorage, or null where reading it throws (blocked site data, some private modes). */
export function deviceStorage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}
