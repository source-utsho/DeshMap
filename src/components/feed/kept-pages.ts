// A list's loaded pages, kept for this visit (sessionStorage) so that Back to it finds the card it
// left from. Only public works already shown; at most a few lists.
import type { WorkCardData } from '@/lib/data/types';

export interface KeptPages {
  items: WorkCardData[];
  cursor: string | null;
}

type KeyValue = Pick<Storage, 'getItem' | 'setItem'>;

const KEY = 'deshmap.feedPages';
const MAX_LISTS = 4;
const MAX_ITEMS = 200;

function session(): KeyValue | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function readAll(storage: KeyValue | null): [string, KeptPages][] {
  try {
    const list = JSON.parse(storage?.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? (list as [string, KeptPages][]).filter((e) => Array.isArray(e) && typeof e[0] === 'string' && Array.isArray(e[1]?.items)) : [];
  } catch {
    return [];
  }
}

export function keepPages(sourceKey: string, pages: KeptPages, storage: KeyValue | null = session()): void {
  const entry: [string, KeptPages] = [sourceKey, { items: pages.items.slice(0, MAX_ITEMS), cursor: pages.items.length > MAX_ITEMS ? null : pages.cursor }];
  try {
    storage?.setItem(KEY, JSON.stringify([entry, ...readAll(storage).filter(([k]) => k !== sourceKey)].slice(0, MAX_LISTS)));
  } catch {
    // Storage full or refused: Back shows the first page, as before.
  }
}

/** The kept pages of this list, when its first page is still the one the server sends now. */
export function readKeptPages(sourceKey: string, initial: WorkCardData[], storage: KeyValue | null = session()): KeptPages | null {
  const kept = readAll(storage).find(([k]) => k === sourceKey)?.[1];
  if (!kept || kept.items.length <= initial.length) return null;
  const same = initial.every((w, i) => kept.items[i]?.workId === w.workId);
  return same ? kept : null;
}

/**
 * Where the keyboard goes when "show more" is taken away (review round 5; WorkList): to "try
 * again" when the page failed, else to the first card the last page added (the same card when it
 * added none). `last` is the list's last card when the page was asked for.
 */
export function handFocus(last: Element): void {
  const target = last.parentElement?.parentElement?.querySelector<HTMLElement>('[role=alert] button') ?? (last.nextElementSibling ?? last).querySelector('a');
  target?.focus();
}
