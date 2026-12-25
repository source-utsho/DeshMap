// The words and photos of one post, the key it goes under and what became of sending it
// (docs/specs/network-3-posts, C3 to C6, C8, C11). All of it in one place that is no part of the
// screen: the post sheet draws it, and the button on the page holds it for as long as the page is
// open, so a sheet that was closed by mistake has lost nothing. A photo stays on the phone until
// "Post", and so does the position it was taken on.

import { call } from '@/lib/contrib/client';
import type { ConfirmAnswer } from '@/lib/contrib/confirm';
import { MAX_PHOTOS, type PhotoTag } from '@/lib/contrib/rules';
import { keptIntent, pageOf } from '@/lib/posts/intent';
import { forgetWords, keepWords, keptPage, takeWords, type Tried } from '@/lib/posts/kept-words';
import { checkPostText } from '@/lib/posts/text';
import { POST_STATES, type PostState, type SheetPage } from '@/lib/posts/types';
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
  /** "Pin it here" is ticked for it (C16): where it was taken is offered as the work's site. */
  pinHere: boolean;
}

/** The member's own answer to "Is this the site?" (PLAN §2 u): beside the post, and no part of it. It goes once the post is there, and waits for a moderator as every such answer. */
export interface SiteAnswer {
  placeKey: string;
  answer: ConfirmAnswer;
}

export interface SentPost {
  id: string;
  state: PostState;
  /** What the server said of the pin that was ticked. Nothing, when none was, or when it had the post from an earlier try whose answer was lost: nobody knows then. */
  pin?: 'waits' | 'notTaken';
  /** What has become of the answer to "Is this the site?". */
  site?: 'going' | 'waits' | 'already' | 'failed';
}

export interface DraftState {
  words: string;
  photos: readonly DraftPhoto[];
  /** On its way: the words and photos stand still until the answer is there. */
  sending: boolean;
  /** Which photo is on its way, and how much of it has gone. */
  upload: { nth: number; of: number; pct: number } | null;
  problem: DraftProblem | null;
  site: SiteAnswer | null;
  sent: SentPost | null;
}

/** After this long without an answer the member can try again. */
const PATIENCE_MS = 30_000;
/** About one try: another one may go through, and it is over when the words or photos change. The others are about the member, the page or a photo. */
const OF_THE_TRY = ['offline', 'network', 'failed'];
export const tryAgain = (problem: DraftProblem | null): boolean => problem !== null && OF_THE_TRY.includes(problem.key);
/** What the server says of a photo's position. */
const REASONS: Record<string, PhotoReason> = { outside: 'outside', too_coarse: 'rough', stale: 'stale', clock: 'clock', old: 'old' };

/** As a post without photos has them (#tried). */
const NONE = '[]';

let made = 0;
const inDraft = ({ tag = null, ...taken }: TakenPhoto): DraftPhoto => ({ ...taken, tag, pinHere: false, id: `photo-${++made}`, photoId: null });

export class PostDraft {
  #now: DraftState;
  #seen = new Set<() => void>();
  /** The last try whose post is not known to be there: the same post goes under the same key, or it could be made twice. Its photos stand by themselves, as they never wait in the tab. */
  #tried: (Tried & { photos: string }) | null = null;
  /** The name in the sheet, once it is known: whose words these are. */
  #by: string | undefined;
  /** The words of this draft that wait in the tab, in case the page is left. */
  #kept: string | null = null;
  #left: (() => void) | null = null;

  /** A sheet shows it now. If none does, whoever sent it says what became of it. */
  shown = false;
  #page: SheetPage | null = null;

  /** `first`: a photo that was taken before the sheet opened. */
  constructor(first?: TakenPhoto) {
    this.#now = { words: '', photos: first ? [inDraft(first)] : [], sending: false, upload: null, problem: null, site: null, sent: null };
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

  /** In a sheet that asks for the page: the member has chosen it for these words and photos, or wants another. */
  turnTo(page: SheetPage | null): void {
    this.#page = page;
    // The pin and the answer about the site were for the work before this one; before, during and after are said of a work alone.
    this.answerSite(null);
    this.pin(null);
    if (page && page.kind !== 'work') this.#change((photos) => photos.map((photo) => ({ ...photo, tag: null })));
  }
  /** The page such a sheet begins with: that of the words and photos in hand, or of words that waited for the way back. Without any it is null, and the sheet asks. */
  pageOfWords(): SheetPage | null {
    return this.#now.words || this.#now.photos.length > 0 ? this.#page : keptPage();
  }

  open(): void {
    this.shown = true;
    this.#stay();
    this.#forget();
  }
  /** The sheet has heard who is signed in. Words of theirs that waited for the way back are here again, with their key, unless there are newer ones. */
  readBy(name: string, page: Pick<SheetPage, 'kind' | 'id'>): void {
    const another = this.#by !== undefined && this.#by !== name;
    this.#by = name;
    const { words, sending, problem } = this.#now;
    if (problem?.key === 'signedOut') this.#set({ problem: null });
    // With a photo goes the spot where the one who took it stood, and nobody else has been told so.
    if (another) {
      this.#change(() => []);
      this.answerSite(null);
    }
    if (words || sending) return;
    const was = takeWords(page, name);
    if (!was) return;
    this.#page = was.page;
    this.#tried = was.tried ? { ...was.tried, photos: NONE } : null;
    this.#set({ words: was.words });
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
    if (!words.trim()) this.#letGo(); // What a member takes out does not come back.
    this.#set({ words, problem: tryAgain(problem) ? null : problem });
  }
  #letGo(): void {
    if (this.#kept !== null) forgetWords(this.#kept);
    this.#kept = null;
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
  /** "Pin it here" for this photo and no other; null: for none. */
  pin(id: string | null): void {
    if (this.#now.photos.some((photo) => photo.pinHere !== (photo.id === id))) this.#change((photos) => photos.map((photo) => ({ ...photo, pinHere: photo.id === id })));
  }
  /** "Is this the site?" of the work the post is for; null: no answer. */
  answerSite(site: SiteAnswer | null): void {
    if (!this.#now.sending && this.#now.site !== site) this.#set({ site });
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
      (tryAgain(problem) || (problem.key === 'refused' ? photos.every((photo) => photo.id !== problem.photo) : ['photos', 'unsent'].includes(problem.key) && photos.length === 0));
    this.#set({ photos, problem: over ? null : problem });
    return true;
  }

  /* ───────────── sending ───────────── */

  /** Sends the photos, one by one, and then the post, once, however often it is called meanwhile. What became of it is in the state for a sheet that is open, and else for whoever sent it. */
  async send(page: SheetPage): Promise<SentPost | DraftProblem | null> {
    const { words, sending } = this.#now;
    const check = checkPostText(words);
    const wordless = !check.ok && check.reason === 'empty' && this.#now.photos.length > 0;
    if (sending || !(check.ok || wordless)) return null;
    if (navigator.onLine === false) return this.#failed({ key: 'offline' });
    this.#set({ sending: true, problem: null });
    // From here on the page can be left, and then nobody hears the answer: until the post is there, its words wait in the tab.
    this.#kept = words;
    if (this.#now.photos.length > 0) {
      keepWords({ page, words, by: this.#by });
      const stopped = await this.#upload();
      if (stopped) return this.#failed(stopped);
    }
    const post = { page: page.kind === 'here' ? { kind: page.kind } : { kind: page.kind, id: page.id }, body: check.ok ? check.text : '' };
    const photos = this.#now.photos.map(({ photoId, position, takenAt, tag, pinHere }) => ({ photoId, position, takenAt, ...(tag && { tag }), ...(pinHere && { pinHere }) }));
    const same = { post: JSON.stringify(post), photos: JSON.stringify(photos) };
    if (this.#tried?.post !== same.post || this.#tried.photos !== same.photos) this.#tried = { ...same, key: newKey() };
    // Now with the key: the words alone, sent again when the page was loaded anew, are not a second post if this one is there.
    keepWords({ page, words, by: this.#by, tried: this.#tried });
    const became = await ask({ key: this.#tried.key, ...post, ...(photos.length > 0 && { photos }) });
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
    const { site } = this.#now;
    this.#tried = null;
    this.#letGo();
    this.#page = null; // The next photo is of a post to come.
    const sent: SentPost = site ? { ...became, site: 'going' } : became;
    this.#set({ sending: false, words: '', photos: [], site: null, sent: this.shown ? sent : null });
    if (!site) return sent;
    const told = { ...sent, site: await giveAnswer(page.id, site) };
    if (this.#now.sent?.id === sent.id) this.#set({ sent: told });
    return told;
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

  /** The member goes to sign in again. On the way to Facebook the page is left, and the words wait in this tab for whoever comes back signed in. */
  leaveToSignIn(page: SheetPage): void {
    this.#stay();
    this.#left = () => {
      if (keptIntent(pageOf(window.location)) === 'post') keepWords({ page, words: this.#now.words, tried: this.#tried ?? undefined });
    };
    window.addEventListener('pagehide', this.#left);
  }
  #stay(): void {
    if (this.#left) window.removeEventListener('pagehide', this.#left);
    this.#left = null;
  }
}

/** The post is there; or the server does not know its photos; or does not take one of them; or something else is in the way. */
type Became = SentPost | { lost: true } | { refused: string; reason: PhotoReason } | DraftProblem;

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
    const said = (await answer.json().catch(() => null)) as { id?: unknown; state?: unknown; pinOffered?: unknown; type?: unknown; retryAfter?: unknown; photoId?: unknown } | null;
    if (answer.ok) {
      const state = POST_STATES.find((one) => one === said?.state);
      if (typeof said?.id !== 'string' || !state) return { key: 'network' };
      return { id: said.id, state, ...(typeof said.pinOffered === 'boolean' && { pin: said.pinOffered ? 'waits' : 'notTaken' }) };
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

/** The answer about the work's site, as today's waiting one. Whatever becomes of it, the post is there. */
async function giveAnswer(recordId: string, site: SiteAnswer): Promise<SentPost['site']> {
  const late = new Promise<null>((done) => setTimeout(() => done(null), PATIENCE_MS));
  const became = await Promise.race([call('/api/contrib', { body: { kind: 'confirm', recordId, ...site } }).catch(() => null), late]);
  if (became?.ok) return 'waits';
  return became?.code === 'already_answered' ? 'already' : 'failed';
}

/** 128 random bits as the address takes them (src/lib/identity/token.ts). */
function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
