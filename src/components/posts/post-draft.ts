// The words of one post, the key it goes under and what became of sending it
// (docs/specs/network-3-posts, C4 to C6, C8). All of it in one place that is no part of the screen:
// the post sheet draws it, the photos (card 9) join it here, and the button on the page holds it for
// as long as the page is open, so a sheet that was closed by mistake has lost nothing.

import { keptIntent, pageOf, tab, type Store } from '@/lib/posts/intent';
import { checkPostText } from '@/lib/posts/text';
import { POST_STATES, type PageRef, type PostState } from '@/lib/posts/types';

/** Why a post did not go through: a key of the `compose.sheet` words; at a limit, from when the member can post again. */
export type DraftProblem = { key: 'offline' | 'network' | 'failed' | 'signedOut' | 'blocked' | 'gone' } | { key: 'hour' | 'day' | 'address'; from: number };

export interface DraftState {
  words: string;
  /** On its way: the words stand still until the answer is there. */
  sending: boolean;
  problem: DraftProblem | null;
  sent: { id: string; state: PostState } | null;
}

/** After this long without an answer the member can try again. */
const PATIENCE_MS = 30_000;
/** About one try, and over when the words change. The others are about the member or the page. */
const OF_THE_TRY = ['offline', 'network', 'failed'];

export class PostDraft {
  #now: DraftState = { words: '', sending: false, problem: null, sent: null };
  #seen = new Set<() => void>();
  /** The last try whose post is not known to be there: the same post goes under the same key, or it could be made twice. */
  #tried: { post: string; key: string } | null = null;
  #left: (() => void) | null = null;

  /** A sheet shows it now. If none does, whoever sent it says what became of it. */
  shown = false;

  get = (): DraftState => this.#now;
  subscribe = (look: () => void): (() => void) => {
    this.#seen.add(look);
    return () => void this.#seen.delete(look);
  };
  #set(change: Partial<DraftState>): void {
    this.#now = { ...this.#now, ...change };
    for (const look of this.#seen) look();
  }

  /** A sheet shows it. Words that waited for the way back are here again, unless there are newer ones. */
  open(page: PageRef): void {
    this.shown = true;
    this.#stay();
    this.#forget();
    const kept = takeWords(page);
    if (kept && !this.#now.words) this.#set({ words: kept });
  }
  close(): void {
    this.shown = false;
    this.#forget();
  }
  /** What is over is not said again by the sheet that opens next: only a limit that still holds. */
  #forget(): void {
    const { problem } = this.#now;
    this.#set({ sent: null, problem: problem && 'from' in problem && problem.from > Date.now() ? problem : null });
  }

  write(words: string): void {
    const { sending, problem } = this.#now;
    if (sending) return;
    this.#set({ words, problem: problem && OF_THE_TRY.includes(problem.key) ? null : problem });
  }

  /** Sends the post, once, however often it is called meanwhile. What became of it is in the state for a sheet that is open, and else for whoever sent it. */
  async send({ kind, id }: PageRef): Promise<DraftState['sent'] | DraftProblem> {
    const check = checkPostText(this.#now.words);
    if (this.#now.sending || !check.ok) return null;
    if (navigator.onLine === false) return this.#failed({ key: 'offline' });
    const post = { page: { kind, id }, body: check.text };
    const same = JSON.stringify(post);
    if (this.#tried?.post !== same) this.#tried = { post: same, key: newKey() };
    this.#set({ sending: true, problem: null });
    const became = await ask({ key: this.#tried.key, ...post });
    if (!('id' in became)) return this.#failed(became);
    this.#tried = null;
    this.#set({ sending: false, words: '', sent: this.shown ? became : null });
    return became;
  }
  #failed(problem: DraftProblem): DraftProblem {
    this.#set({ sending: false, problem });
    return problem;
  }

  /** The member goes to sign in again. On the way to Facebook the page is left, and the words wait in this tab. */
  leaveToSignIn(page: PageRef): void {
    this.#stay();
    this.#left = () => {
      if (keptIntent(pageOf(window.location)) === 'post') keepWords(page, this.#now.words);
    };
    window.addEventListener('pagehide', this.#left);
  }
  #stay(): void {
    if (this.#left) window.removeEventListener('pagehide', this.#left);
    this.#left = null;
  }
}

/** One try, and what became of it. Only an answer of our own server is one: a tunnel or a hotel's sign-in page can answer in its place. */
async function ask(post: object): Promise<DraftProblem | { id: string; state: PostState }> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), PATIENCE_MS);
  try {
    const answer = await fetch('/api/posts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(post),
      credentials: 'same-origin',
      cache: 'no-store',
      signal: stop.signal,
    });
    const said = (await answer.json().catch(() => null)) as { id?: unknown; state?: unknown; type?: unknown; retryAfter?: unknown } | null;
    if (answer.ok) {
      const state = POST_STATES.find((one) => one === said?.state);
      return typeof said?.id === 'string' && state ? { id: said.id, state } : { key: 'network' };
    }
    if (answer.status === 429) {
      const seconds = Number(said?.retryAfter ?? answer.headers.get('retry-after')) || 60;
      const key = said?.type === 'posts_per_hour' ? 'hour' : said?.type === 'posts_per_day' ? 'day' : 'address';
      // To the full minute: limits end on one, and the answer was a moment on its way.
      return { key, from: Math.round((Date.now() + seconds * 1000) / 60_000) * 60_000 };
    }
    if (answer.status === 401) return { key: 'signedOut' };
    if (said?.type === 'blocked') return { key: 'blocked' };
    if (said?.type === 'no_such_page') return { key: 'gone' };
    return { key: 'failed' };
  } catch {
    return { key: 'network' };
  } finally {
    clearTimeout(timer);
  }
}

/** 128 random bits as the address takes them (src/lib/identity/token.ts). */
function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/* ───────────── in this tab, while the page is left ───────────── */

const KEY = 'deshmap.words';
/** As long as what was tapped is kept (KEPT_MS in src/lib/posts/intent.ts). */
const WORDS_MS = 30 * 60_000;
const nameOf = ({ kind, id }: PageRef) => `${kind}:${id}`;

export function keepWords(page: PageRef, words: string, now = Date.now(), store: Store | null = tab()): void {
  if (!words.trim()) return;
  try {
    store?.setItem(KEY, JSON.stringify({ page: nameOf(page), words, at: now }));
  } catch {
    // Not kept: there is no storage in this browser.
  }
}

/** What was kept for this page not long ago. It is read once: whatever was there is gone afterwards. */
export function takeWords(page: PageRef, now = Date.now(), store: Store | null = tab()): string | null {
  try {
    const kept = store?.getItem(KEY);
    if (kept == null) return null;
    store!.removeItem(KEY);
    const { page: of, words, at } = JSON.parse(kept) as { page?: unknown; words?: unknown; at?: unknown };
    return of === nameOf(page) && typeof words === 'string' && typeof at === 'number' && now - at <= WORDS_MS ? words : null;
  } catch {
    return null;
  }
}
