// The words and photos of one post, the key it goes under and what became of sending it
// (docs/specs/network-3-posts, C3 to C6, C8, C11). All of it in one place that is no part of the
// screen: the post sheet draws it, and the button on the page holds it for as long as the page is
// open, so a sheet that was closed by mistake has lost nothing. A photo stays on the phone until
// "Post", and so does the position it was taken on.
//
// The answer to a try can be lost, and then nobody here knows whether the post is there, for everybody to
// see. So one key goes with every try until an answer comes, whatever was changed meanwhile; and a
// picture that the server has is blurred there, not here alone.

import { call } from '@/lib/contrib/client';
import type { ConfirmAnswer } from '@/lib/contrib/confirm';
import { MAX_PHOTOS, type PhotoTag } from '@/lib/contrib/rules';
import { keptIntent, pageOf } from '@/lib/posts/intent';
import { forgetWords, keepWords, keptPage, takeWords, type Tried } from '@/lib/posts/kept-words';
import { checkPostText } from '@/lib/posts/text';
import { POST_STATES, WRITTEN_BY, type PostState, type SheetPage } from '@/lib/posts/types';
import type { BlurProblem } from './blur-photo';
import type { TimedPosition } from './photo-fix';
import { overAt, uploadPhoto } from './photo-upload';

/** Why a post did not go through; at a limit, from when the member can post again (`photos`: with photos). */
export type DraftProblem =
  /** `another`: somebody else is signed in now than when this was written. */
  | { key: 'offline' | 'network' | 'failed' | 'signedOut' | 'another' | 'blocked' | 'gone' }
  | { key: 'hour' | 'day' | 'address' | 'photos'; from: number }
  /** Too many photos of this member wait at the server and are in no post. */
  | { key: 'unsent' }
  /** The server does not take this photo, whatever is tried: it has to go. */
  | { key: 'refused'; photo: string; reason: PhotoReason }
  /** An earlier try has made this post, as it was then. What has been changed since is here still, and not in it. */
  | { key: 'already'; post: string };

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
  /** The post of an earlier try may have it: for another post it is sent anew. */
  posted?: boolean;
  /** No answer came when it was sent: the server may have it, in no post. */
  unheard?: boolean;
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
  /** What has become of the answer to "Is this the site?". `unheard`: nothing came back, so it may have arrived. */
  site?: 'going' | 'waits' | 'already' | 'failed' | 'unheard';
}

export interface DraftState {
  words: string;
  photos: readonly DraftPhoto[];
  /** There were some and there are none now: the page was left, or another member has signed in. */
  photosGone?: 'left' | 'another';
  /** On its way: the words and photos stand still until the answer is there. */
  sending: boolean;
  /** Which photo is on its way, and how much of it has gone. */
  upload: { nth: number; of: number; pct: number } | null;
  problem: DraftProblem | null;
  site?: SiteAnswer;
  sent: SentPost | null;
  /** Whose the next photo is. Before that no camera comes on: nobody's photo would be the next member's, with the spot where somebody else stood. */
  known?: true;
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
/** In the place of what was sent: the tries under one key were not alike, so which of them has made the post is not known. */
const UNLIKE = 'unlike';
/** Or the server has said that none has made one. */
const NOTHING = 'nothing';

let made = 0;
const inDraft = ({ tag = null, ...taken }: TakenPhoto): DraftPhoto => ({ ...taken, tag, pinHere: false, id: `photo-${++made}`, photoId: null });

export class PostDraft {
  #now: DraftState = { words: '', photos: [], sending: false, upload: null, problem: null, sent: null };
  #seen = new Set<() => void>();
  /** The last try, until the post is known to be there: the next one goes under the same key, or there could be two. Its photos, by id, mark and pin, stand by themselves, as they never wait in the tab. */
  #tried: (Tried & { photos: string }) | null = null;
  /** The member at the phone, by the tag that is theirs alone (WRITTEN_BY): whose name was heard last, and before that whom the page was drawn for. */
  #by: string | undefined;
  /** Whom the page was drawn for, when it last said so. */
  #drawnFor: string | undefined;
  /** The member who took the photos. */
  #owner: string | undefined;
  /** The words of this draft that wait in the tab, in case the page is left. */
  #kept: string | null = null;
  #left: (() => void) | null = null;

  /** A sheet shows it now. If none does, whoever sent it says what became of it. */
  shown = false;
  #page: SheetPage | null = null;

  /** Whom the page is drawn for, where that is known already (drawnFor). */
  constructor(member?: string | null) {
    this.drawnFor(member);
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
    this.answerSite();
    this.pin(null);
    if (page && page.kind !== 'work') this.#change((photos) => photos.map((photo) => ({ ...photo, tag: null })));
  }
  /** The page such a sheet begins with: that of the words and photos in hand, or of words that waited for the way back. Without any it is null, and the sheet asks. */
  pageOfWords(): SheetPage | null {
    return this.#inHand() ? this.#page : keptPage();
  }
  #inHand(): boolean {
    return this.#now.words.trim() !== '' || this.#now.photos.length > 0;
  }

  open(): void {
    this.shown = true;
    this.#stay();
    this.#forget();
  }
  /** The page says whom it was drawn for: known at once, also without a connection. Said again it is no news, for somebody else may have been heard since. */
  drawnFor(member: string | null | undefined): void {
    if (!member || member === this.#drawnFor) return;
    this.#drawnFor = member;
    this.readBy(member);
  }
  /** The sheet, or the camera before it (then without a page), has heard who is signed in, by their tag. Words of theirs that waited for the way back are here again, with their key, unless there are newer ones. */
  readBy(member: string, page?: Pick<SheetPage, 'kind' | 'id'>): void {
    const another = this.#by !== undefined && this.#by !== member;
    this.#by = member;
    if (!this.#now.known) this.#set({ known: true });
    const { words, sending, problem } = this.#now;
    // What was said to the one before is said to nobody else; a page that is gone is gone for all.
    if (problem && (problem.key === 'signedOut' || (another && problem.key !== 'gone'))) this.#set({ problem: null });
    this.#settle();
    if (!page || words || sending) return;
    const was = takeWords(page, member);
    if (!was) return;
    this.#page = was.page;
    this.#tried = was.tried ? { ...was.tried, photos: NONE } : null;
    this.#set({ words: was.words, ...(was.photos && { photosGone: 'left' }) });
  }
  close(): void {
    this.shown = false;
    this.#forget();
    this.#set({ photosGone: undefined });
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
    // With nothing in hand and no sheet open it is of a post to come, and can be of another work. Not told by the sheet's closing: in development React closes each sheet once as it opens.
    if (!this.shown && !this.#inHand()) this.#page = null;
    if (this.#now.photos.length >= MAX_PHOTOS || !this.#change((photos) => [...photos, inDraft(photo)])) return false;
    this.#set({ photosGone: undefined });
    return true;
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
  /** "Is this the site?" of the work the post is for; nothing: no answer. */
  answerSite(site?: SiteAnswer): void {
    if (!this.#now.sending && this.#now.site !== site) this.#set({ site });
  }
  /** The picture blurred on the phone takes the place of the clear one, which the server does not have. */
  blur(id: string, picture: Blob): void {
    this.#change((photos) => photos.map((photo) => (photo.id === id ? { ...photo, picture, photoId: null } : photo)));
  }
  /**
   * Blurs one that the server has, and that a try without an answer may have put into a post: `there` first,
   * where the clear picture is destroyed, and then here. The photo keeps its id, and the post its key. Null:
   * it is done.
   */
  async blurSent(id: string, picture: Blob, there: (photoId: string, by: string | undefined) => Promise<BlurProblem | null>): Promise<BlurProblem | null> {
    const photoId = this.#now.photos.find((photo) => photo.id === id)?.photoId;
    const problem = photoId ? await there(photoId, this.#by) : null;
    if (problem?.key === 'another' && !this.#now.sending) this.#failed({ key: 'another' });
    if (problem && problem.key !== 'gone') return problem;
    // Not there any more, after a day or with its post: the blurred one is sent anew.
    this.#put(this.#now.photos.map((photo) => (photo.id === id ? { ...photo, picture, ...(problem && { photoId: null, posted: false }) } : photo)));
    return null;
  }
  #change(to: (photos: readonly DraftPhoto[]) => readonly DraftPhoto[]): boolean {
    if (this.#now.sending) return false;
    this.#put(to(this.#now.photos));
    return true;
  }
  #put(photos: readonly DraftPhoto[]): void {
    const { problem } = this.#now;
    const over =
      problem !== null &&
      (tryAgain(problem) || (problem.key === 'refused' ? photos.every((photo) => photo.id !== problem.photo) : ['photos', 'unsent'].includes(problem.key) && photos.length === 0));
    this.#set({ photos, problem: over ? null : problem });
  }
  /**
   * With a photo goes the spot where the one who took it stood, and nobody else has been told so: once
   * another member has signed in, theirs go, and so does what they answered about the site. So does what was
   * taken before it was known by whom. Not while they are on their way: that ends first, and in the name of
   * the one who sent them.
   */
  #settle(): void {
    if (this.#now.sending) return;
    if (this.#owner !== this.#by) {
      this.answerSite();
      if (this.#now.photos.length > 0) {
        this.#put([]);
        this.#set({ photosGone: 'another' });
      }
    }
    this.#owner = this.#by;
  }

  /* ───────────── sending ───────────── */

  /** Sends the photos, one by one, and then the post, once, however often it is called meanwhile. What became of it is in the state for a sheet that is open, and else for whoever sent it. */
  async send(page: SheetPage): Promise<SentPost | DraftProblem | null> {
    const { words, sending } = this.#now;
    const withPhotos = this.#now.photos.length > 0;
    const check = checkPostText(words);
    const wordless = !check.ok && check.reason === 'empty' && withPhotos;
    if (sending || !(check.ok || wordless)) return null;
    if (navigator.onLine === false) return this.#failed({ key: 'offline' });
    // Whose it is to the end, whoever signs in meanwhile.
    const by = this.#by;
    this.#set({ sending: true, problem: null });
    // From here on the page can be left, and then nobody hears the answer: until the post is there, its words wait in the tab. With the key of a try before: sent again when the page was loaded anew, they are no second post if that one is there.
    this.#kept = words;
    const keep = () => keepWords({ page, words, by, photos: withPhotos, tried: this.#tried ?? undefined });
    if (withPhotos) {
      keep();
      const stopped = await this.#upload(by);
      if (stopped) return this.#failed(stopped);
    }
    const post = { page: page.kind === 'here' ? { kind: page.kind } : { kind: page.kind, id: page.id }, body: check.ok ? check.text : '' };
    const photos = this.#now.photos.map(({ photoId, position, takenAt, tag, pinHere }) => ({ photoId, position, takenAt, ...(tag && { tag }), ...(pinHere && { pinHere }) }));
    const now = { post: JSON.stringify(post), photos: JSON.stringify(photos.map(({ photoId, tag, pinHere }) => [photoId, tag, pinHere])) };
    const was = this.#tried;
    const alike = was === null || was.post === NOTHING || (was.post === now.post && was.photos === now.photos);
    this.#tried = { key: was?.key ?? newKey(), post: alike ? now.post : UNLIKE, photos: now.photos };
    keep();
    const became = await ask({ key: this.#tried.key, ...post, ...(withPhotos && { photos }) }, by);
    if (!('id' in became)) {
      if (!('key' in became) || ['gone', 'hour', 'day'].includes(became.key)) this.#tried.post = NOTHING;
      if ('key' in became) return this.#failed(became);
      if ('lost' in became) {
        // Forgotten after a day: the next try sends them again.
        this.#put(this.#now.photos.map((photo) => ({ ...photo, photoId: null })));
        return this.#failed({ key: 'failed' });
      }
      const photo = this.#now.photos.find((one) => one.photoId === became.refused);
      return this.#failed(photo ? { key: 'refused', photo: photo.id, reason: became.reason } : { key: 'failed' });
    }
    const { made, ...there } = became;
    const already = !made && this.#tried.post === UNLIKE;
    this.#tried = null;
    if (already) {
      // What is here would be another post. The words go on waiting, for that one.
      this.#put(this.#now.photos.map((photo) => ({ ...photo, posted: photo.photoId !== null })));
      keep();
      return this.#failed({ key: 'already', post: there.id });
    }
    this.#letGo();
    this.#page = null; // The next photo is of a post to come.
    const { site } = this.#now;
    const sent: SentPost = site ? { ...there, site: 'going' } : there;
    this.#set({ sending: false, words: '', photos: [], photosGone: undefined, site: undefined, sent: this.shown ? sent : null });
    this.#settle();
    if (!site) return sent;
    const told = { ...sent, site: await giveAnswer(page.id, site, by) };
    if (this.#now.sent?.id === sent.id) this.#set({ sent: told });
    return told;
  }
  /** Sends the photos that the server does not have, up to the first that does not go through. */
  async #upload(by: string | undefined): Promise<DraftProblem | null> {
    const all = this.#now.photos;
    const put = (id: string, change: Partial<DraftPhoto>) => this.#set({ photos: this.#now.photos.map((photo) => (photo.id === id ? { ...photo, ...change } : photo)) });
    for (const [i, { id, picture, photoId, posted }] of all.entries()) {
      if (photoId && !posted) continue;
      const on = (pct: number) => this.#set({ upload: { nth: i + 1, of: all.length, pct } });
      on(0);
      const became = await uploadPhoto(picture, by, on);
      this.#set({ upload: null });
      if ('unusable' in became) return { key: 'refused', photo: id, reason: 'unusable' };
      if ('key' in became) {
        if (tryAgain(became)) put(id, { unheard: true });
        return became;
      }
      put(id, { photoId: became.photoId, posted: false });
    }
    return null;
  }
  #failed(problem: DraftProblem): DraftProblem {
    // The name in the sheet is not the one who is signed in: whose it is, the sheet has yet to hear.
    if (problem.key === 'another') this.#by = undefined;
    this.#set({ sending: false, problem, ...(this.#by === undefined && { known: undefined }) });
    this.#settle();
    return problem;
  }

  /** The member goes to sign in again. On the way to Facebook the page is left, and the words wait in this tab for whoever comes back signed in. */
  leaveToSignIn(page: SheetPage): void {
    this.#stay();
    this.#left = () => {
      const { words, photos } = this.#now;
      if (keptIntent(pageOf(window.location)) === 'post') keepWords({ page, words, photos: photos.length > 0, tried: this.#tried ?? undefined });
    };
    window.addEventListener('pagehide', this.#left);
  }
  #stay(): void {
    if (this.#left) window.removeEventListener('pagehide', this.#left);
    this.#left = null;
  }
}

/** The post is there, by this try (`made`) or by one before; or the server does not know its photos; or does not take one of them; or something else is in the way. */
type Became = (Omit<SentPost, 'site'> & { made: boolean }) | { lost: true } | { refused: string; reason: PhotoReason } | DraftProblem;

/** One try, and what became of it. Only an answer of our own server is one: a tunnel or a hotel's sign-in page can answer in its place. */
async function ask(post: object, by: string | undefined): Promise<Became> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), PATIENCE_MS);
  try {
    const answer = await fetch('/api/posts', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(by && { [WRITTEN_BY]: by }) },
      body: JSON.stringify(post),
      credentials: 'same-origin',
      cache: 'no-store',
      signal: stop.signal,
    });
    const said = (await answer.json().catch(() => null)) as { id?: unknown; state?: unknown; pinOffered?: unknown; type?: unknown; retryAfter?: unknown; photoId?: unknown } | null;
    if (answer.ok) {
      const state = POST_STATES.find((one) => one === said?.state);
      if (typeof said?.id !== 'string' || !state) return { key: 'network' };
      return { id: said.id, state, made: answer.status !== 200, ...(typeof said.pinOffered === 'boolean' && { pin: said.pinOffered ? 'waits' : 'notTaken' }) };
    }
    if (answer.status === 429) {
      const key = said?.type === 'posts_per_hour' ? 'hour' : said?.type === 'posts_per_day' ? 'day' : 'address';
      return { key, from: overAt(said?.retryAfter ?? answer.headers.get('retry-after')) };
    }
    if (answer.status === 401) return { key: 'signedOut' };
    if (said?.type === 'blocked') return { key: 'blocked' };
    if (said?.type === 'another_member') return { key: 'another' };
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

/** The answer about the work's site, as today's waiting one, by the member who gave it. Whatever becomes of it, the post is there. */
async function giveAnswer(recordId: string, site: SiteAnswer, by: string | undefined): Promise<SentPost['site']> {
  const late = new Promise<null>((done) => setTimeout(() => done(null), PATIENCE_MS));
  const became = await Promise.race([call('/api/contrib', { body: { kind: 'confirm', recordId, ...site }, headers: by ? { [WRITTEN_BY]: by } : {} }).catch(() => null), late]);
  if (became?.ok) return 'waits';
  if (!became || became.code === 'network') return 'unheard';
  return became.code === 'already_answered' ? 'already' : 'failed';
}

/** 128 random bits as the address takes them (src/lib/identity/token.ts). */
function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
