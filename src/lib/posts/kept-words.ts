// The words of a post that is not known to be there, for when its page is left: loaded again in the
// middle of "Posting…", a link followed, a sign-in on Facebook (docs/specs/network-3-posts, C5, C6). They
// wait in this tab, with the page they are for, whose they are, and the key of their last try, or the
// same post could be made twice. Nothing else of a post is written down: no photo and no position, only
// that there were photos, so that the sheet can say that they are gone.

import { WORDS_KEY as KEY } from './forget-reader';
import { KEPT_MS, tab, type Store } from './intent';
import { PAGE_KINDS, type SheetPage } from './types';

/** Which page, without its name. */
type Which = Pick<SheetPage, 'kind' | 'id'>;

/** A try whose post is not known to be there: the next one goes under the same key. */
export interface Tried {
  /** What was sent, letter by letter, but for its photos. */
  post: string;
  key: string;
}

export interface KeptWords {
  page: SheetPage;
  words: string;
  /** The member who wrote them, by their tag (WRITTEN_BY). Without one they are for whoever signs in here next. */
  by?: string;
  /** Photos went with them. */
  photos?: boolean;
  tried?: Tried;
}

export function keepWords({ page: { kind, id, name }, words, by, photos, tried }: KeptWords, now = Date.now(), store: Store | null = tab()): void {
  if (!words.trim()) return;
  try {
    // Of a try its words and its key alone, whatever else is handed over with it: the photos of a post are part of it, with where they were taken.
    store?.setItem(KEY, JSON.stringify({ page: { kind, id, name }, words, by, photos: photos === true || undefined, tried: tried && { post: tried.post, key: tried.key }, at: now }));
  } catch {
    // Not kept: there is no storage in this browser.
  }
}

/** What is kept, for whichever page and whomever; null when it is older than half an hour, or not ours. */
function kept(now: number, store: Store | null): KeptWords | null {
  try {
    const { page, words, by, photos, tried, at } = JSON.parse(store?.getItem(KEY) ?? 'null') as {
      page: { [is in keyof SheetPage]?: unknown };
      tried?: { [is in keyof Tried]?: unknown };
      words?: unknown;
      by?: unknown;
      photos?: unknown;
      at?: unknown;
    };
    const kind = [...PAGE_KINDS, 'here' as const].find((one) => one === page.kind);
    if (!kind || typeof page.id !== 'string' || typeof page.name !== 'string' || typeof words !== 'string' || typeof at !== 'number' || now - at > KEPT_MS) return null;
    return {
      page: { kind, id: page.id, name: page.name } as SheetPage,
      words,
      by: typeof by === 'string' ? by : undefined,
      photos: photos === true || undefined,
      tried: typeof tried?.post === 'string' && typeof tried.key === 'string' ? { post: tried.post, key: tried.key } : undefined,
    };
  } catch {
    return null;
  }
}

/** The page that words were kept for. They stay where they are, for takeWords(). */
export function keptPage(now = Date.now(), store: Store | null = tab()): SheetPage | null {
  return kept(now, store)?.page ?? null;
}

/**
 * What waited for this page and this member, once; else null. What nobody can have any more goes too:
 * another member's words, and old ones. Words for another page stay, for it.
 */
export function takeWords(page: Which, by: string, now = Date.now(), store: Store | null = tab()): KeptWords | null {
  const was = kept(now, store);
  if (was && (was.page.kind !== page.kind || was.page.id !== page.id)) return null;
  forgetWords(undefined, store);
  return was && (was.by ?? by) === by ? was : null;
}

/** With `words`: only if it is these that are kept. The tab may hold newer ones by now. */
export function forgetWords(words?: string, store: Store | null = tab()): void {
  try {
    if (words === undefined || kept(Date.now(), store)?.words === words) store?.removeItem(KEY);
  } catch {
    // Nothing was kept either.
  }
}
