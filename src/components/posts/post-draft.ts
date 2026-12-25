// The words and photos of one post, the key it goes under and what became of sending it
// (docs/specs/network-3-posts, C3 to C6, C8, C11). All of it in one place that is no part of the
// screen: the post sheet draws it, and the button on the page holds it for as long as the page is
// open, so a sheet that was closed by mistake has lost nothing. A photo stays on the phone until
// "Post", and so does the position it was taken on.

import { MAX_PHOTOS, type PhotoTag } from '@/lib/contrib/rules';
import { keptIntent, pageOf, tab, type Store } from '@/lib/posts/intent';
import { checkPostText } from '@/lib/posts/text';
import { POST_STATES, type PageRef, type PostState } from '@/lib/posts/types';
import type { TimedPosition } from './photo-fix';
import { overAt, uploadPhoto } from './photo-upload';

/** Why a post did not go through; at a limit, from when the member can post again (`photos`: with photos). */
export type DraftProblem =
  | { key: 'offline' | 'network' | 'failed' | 'signedOut' | 'blocked' | 'gone' }
  | { key: 'hour' | 'day' | 'address' | 'photos'; from: number }
  /** Too many photos of this member wait at the server and are in no post. */
  | { key: 'unsent' }
  /** The server does not take this photo, whatever is tried: it has to go. */
  | { key: 'refused'; photo: string; reason: PhotoReason };

/** Why not: the picture; no position that can be read; or what is wrong with it (src/lib/posts/photo-position.ts). */
export type PhotoReason = 'unusable' | 'position' | 'outside' | 'rough' | 'stale' | 'clock' | 'old';

/** A photo as the camera gives it: with the position and the time of its own moment. */
export interface TakenPhoto {
  picture: Blob;
  position: TimedPosition;
  /** In the phone's time, as the position's `at` is. */
  takenAt: number;
  tag?: PhotoTag | null;
}
export interface DraftPhoto extends Required<TakenPhoto> {
  /** Its name here. */
  id: string;
  /** The server has this picture already, under this id, and it is not sent again. */
  photoId: string | null;
}

export interface DraftState {
  words: string;
  photos: readonly DraftPhoto[];
  /** On its way: the words and photos stand still until the answer is there. */
  sending: boolean;
  /** Which photo is on its way, and how much of it has gone. */
  upload: { nth: number; of: number; pct: number } | null;
  problem: DraftProblem | null;
  sent: { id: string; state: PostState } | null;
}

/** After this long without an answer the member can try again. */
const PATIENCE_MS = 30_000;
/** About one try, and over when the words or photos change. The others are about the member, the page or a photo. */
const OF_THE_TRY = ['offline', 'network', 'failed'];
/** What the server says of a photo's position. */
const REASONS: Record<string, PhotoReason> = { outside: 'outside', too_coarse: 'rough', stale: 'stale', clock: 'clock', old: 'old' };

let made = 0;
const inDraft = ({ tag = null, ...taken }: TakenPhoto): DraftPhoto => ({ ...taken, tag, id: `photo-${++made}`, photoId: null });

export class PostDraft {
  #now: DraftState;
  #seen = new Set<() => void>();
  /** The last try whose post is not known to be there: the same post goes under the same key, or it could be made twice. */
  #tried: { post: string; key: string } | null = null;
  #left: (() => void) | null = null;

  /** A sheet shows it now. If none does, whoever sent it says what became of it. */
  shown = false;

  /** `first`: a photo that was taken before the sheet opened. */
  constructor(first?: TakenPhoto) {
    this.#now = { words: '', photos: first ? [inDraft(first)] : [], sending: false, upload: null, problem: null, sent: null };
  }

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

  /* ───────────── photos ───────────── */

  /** False when there are four already, or the post is on its way. */
  add(photo: TakenPhoto): boolean {
    if (this.#now.photos.length >= MAX_PHOTOS) return false;
    return this.#change((photos) => [...photos, inDraft(photo)]);
  }
  remove(id: string): void {
    this.#change((photos) => photos.filter((photo) => photo.id !== id));
  }
  /** Before, during or after the work; null: not said. */
  mark(id: string, tag: PhotoTag | null): void {
    this.#change((photos) => photos.map((photo) => (photo.id === id ? { ...photo, tag } : photo)));
  }
  /** The picture blurred on the phone takes the place of the clear one, also where a first try had sent that. */
  blur(id: string, picture: Blob): void {
    this.#change((photos) => photos.map((photo) => (photo.id === id ? { ...photo, picture, photoId: null } : photo)));
  }
  #change(to: (photos: readonly DraftPhoto[]) => readonly DraftPhoto[]): boolean {
    if (this.#now.sending) return false;
    const photos = to(this.#now.photos);
    const { problem } = this.#now;
    const over =
      problem !== null &&
      (OF_THE_TRY.includes(problem.key) || (problem.key === 'refused' ? photos.every((photo) => photo.id !== problem.photo) : ['photos', 'unsent'].includes(problem.key) && photos.length === 0));
    this.#set({ photos, problem: over ? null : problem });
    return true;
  }

  /* ───────────── sending ───────────── */

  /** Sends the photos, one by one, and then the post, once, however often it is called meanwhile. What became of it is in the state for a sheet that is open, and else for whoever sent it. */
  async send({ kind, id }: PageRef): Promise<DraftState['sent'] | DraftProblem> {
    const { words, sending } = this.#now;
    const check = checkPostText(words);
    const wordless = !check.ok && check.reason === 'empty' && this.#now.photos.length > 0;
    if (sending || !(check.ok || wordless)) return null;
    if (navigator.onLine === false) return this.#failed({ key: 'offline' });
    this.#set({ sending: true, problem: null });
    const stopped = await this.#upload();
    if (stopped) return this.#failed(stopped);
    const photos = this.#now.photos.map(({ photoId, position, takenAt, tag }) => ({ photoId, position, takenAt, ...(tag && { tag }) }));
    const post = { page: { kind, id }, body: check.ok ? check.text : '', ...(photos.length > 0 && { photos }) };
    const same = JSON.stringify(post);
    if (this.#tried?.post !== same) this.#tried = { post: same, key: newKey() };
    const became = await ask({ key: this.#tried.key, ...post });
    if ('lost' in became) {
      // Forgotten after a day, or another member's by now: the next try sends them again.
      this.#set({ photos: this.#now.photos.map((photo) => ({ ...photo, photoId: null })) });
      return this.#failed({ key: 'failed' });
    }
    if ('refused' in became) {
      const photo = this.#now.photos.find((one) => one.photoId === became.refused);
      return this.#failed(photo ? { key: 'refused', photo: photo.id, reason: became.reason } : { key: 'failed' });
    }
    if (!('id' in became)) return this.#failed(became);
    this.#tried = null;
    this.#set({ sending: false, words: '', photos: [], sent: this.shown ? became : null });
    return became;
  }
  /** Sends the photos that the server does not have, up to the first that does not go through. */
  async #upload(): Promise<DraftProblem | null> {
    const all = this.#now.photos;
    for (const [i, { id, picture, photoId }] of all.entries()) {
      if (photoId) continue;
      const on = (pct: number) => this.#set({ upload: { nth: i + 1, of: all.length, pct } });
      on(0);
      const became = await uploadPhoto(picture, on);
      this.#set({ upload: null });
      if ('unusable' in became) return { key: 'refused', photo: id, reason: 'unusable' };
      if ('key' in became) return became;
      this.#set({ photos: this.#now.photos.map((photo) => (photo.id === id ? { ...photo, photoId: became.photoId } : photo)) });
    }
    return null;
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

/** The post is there; or the server does not know its photos; or does not take one of them; or something else is in the way. */
type Became = { id: string; state: PostState } | { lost: true } | { refused: string; reason: PhotoReason } | DraftProblem;

/** One try, and what became of it. Only an answer of our own server is one: a tunnel or a hotel's sign-in page can answer in its place. */
async function ask(post: object): Promise<Became> {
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
    const said = (await answer.json().catch(() => null)) as { id?: unknown; state?: unknown; type?: unknown; retryAfter?: unknown; photoId?: unknown } | null;
    if (answer.ok) {
      const state = POST_STATES.find((one) => one === said?.state);
      return typeof said?.id === 'string' && state ? { id: said.id, state } : { key: 'network' };
    }
    if (answer.status === 429) {
      const key = said?.type === 'posts_per_hour' ? 'hour' : said?.type === 'posts_per_day' ? 'day' : 'address';
      return { key, from: overAt(said?.retryAfter ?? answer.headers.get('retry-after')) };
    }
    if (answer.status === 401) return { key: 'signedOut' };
    if (said?.type === 'blocked') return { key: 'blocked' };
    if (said?.type === 'no_such_page') return { key: 'gone' };
    if (said?.type === 'photos_not_found') return { lost: true };
    if (typeof said?.photoId === 'string') return { refused: said.photoId, reason: REASONS[String(said.type)] ?? 'position' };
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
