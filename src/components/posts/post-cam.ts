// The way to a photo for a post, and off it again (docs/specs/network-3-posts, C9 to C11): on the
// member's tap the phone's position, then, with one that is good enough, the camera; and both off at
// once when the member is done, the tab is hidden, or somebody signs out in another tab. PostCamera.tsx
// draws it. Nothing is sent from here: a position leaves the phone with a photo, on "Post".

import { onHereStop } from '@/components/join/here-stop';
import type { PhotoLimits } from '@/lib/posts/types';
import { inPhoneTime, NO_CLOCKS, waitsFor, type Clocks, type TimedPosition } from './photo-fix';

/** Why there is no camera; each has its own line. The first four are about the position. */
export type CamTrouble = 'refused' | 'nowhere' | 'rough' | 'outside' | 'cameraRefused' | 'noCamera' | 'cameraBroken' | 'otherBrowser';

export interface CamState {
  /** What is under way, one after the other; or it is on. */
  at: 'off' | 'position' | 'camera' | 'on';
  trouble: CamTrouble | null;
  /** The newest one the phone gave. */
  position: TimedPosition | null;
  picture: MediaStream | null;
  /** It has been on since the member's tap: its view stays while it comes back in a tab that was hidden. */
  shown: boolean;
}

const OFF: CamState = { at: 'off', trouble: null, position: null, picture: null, shown: false };

/** A position is looked for this long; the member can try again. */
const LOOK_MS = 60_000;
/** Indoors a precise position may not come: after this long any is asked for. */
const COARSE_AFTER_MS = 5_000;
/** A phone that lies still may say nothing new: after this long without a word it is asked again. */
const STILL_MS = 20_000;
/** A picture that stands still for this long is not waited for any more. */
const MUTED_MS = 10_000;
const FRESH = { maximumAge: 0 };
const PERMISSION_DENIED = 1;

/** The sizes are wishes: without them many phones give 640 × 480. A stored photo is at most 1,600 px long. */
const CAMERA: MediaStreamConstraints = { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false };

export class PostCam {
  #now = OFF;
  #seen = new Set<() => void>();
  #clocks: Clocks = NO_CLOCKS;
  /** Goes up whenever everything is switched off: what was asked for before that is not used. */
  #turn = 0;
  /** Switches off what is running, one by one. */
  #off: (() => void)[] = [];
  /** Listens no more to the tab and to the other tabs. */
  #deaf: (() => void) | null = null;

  constructor(
    private readonly limits: PhotoLimits,
    /** Asks who is signed in, when the tab is seen again: false when nobody is. */
    private readonly stillIn: () => Promise<boolean>,
  ) {}

  get = (): CamState => this.#now;
  subscribe = (look: () => void): (() => void) => {
    this.#seen.add(look);
    return () => void this.#seen.delete(look);
  };
  #set(change: Partial<CamState>): void {
    this.#now = { ...this.#now, ...change };
    for (const look of this.#seen) look();
  }

  /** The member's tap: the phone asks them for the position, and then for the camera. */
  open(): void {
    if (this.#now.at !== 'off') return;
    // Known without asking for anything.
    if (!navigator.mediaDevices?.getUserMedia || !navigator.geolocation) return this.#set({ ...OFF, trouble: 'otherBrowser' });
    const turned = () => (document.visibilityState === 'hidden' ? this.#pause() : void this.#resume());
    document.addEventListener('visibilitychange', turned);
    const unhear = onHereStop(() => this.stop());
    this.#deaf = () => {
      document.removeEventListener('visibilitychange', turned);
      unhear();
    };
    this.#set({ ...OFF });
    this.#look();
  }

  stop(): void {
    this.#end(OFF);
  }
  #end(state: CamState): void {
    this.#rest();
    this.#deaf?.();
    this.#deaf = null;
    if (this.#now !== state) this.#set(state);
  }
  #fail(trouble: CamTrouble): void {
    this.#end({ ...OFF, trouble, position: this.#now.position });
  }

  /** Position and camera off. */
  #rest(): void {
    this.#turn += 1;
    for (const off of this.#off.splice(0)) off();
  }
  #pause(): void {
    this.#rest();
    this.#set({ at: 'position', picture: null });
  }
  async #resume(): Promise<void> {
    const turn = this.#turn;
    const still = await this.stillIn();
    if (turn !== this.#turn) return;
    if (still) this.#look();
    else this.stop();
  }

  /* ───────────── the position ───────────── */

  #look(): void {
    const turn = this.#turn;
    const { geolocation } = navigator;
    let heard = 0;
    /** Which of the two ways to a first position have failed. */
    const failed = { watch: false, coarse: false };
    let coarse = false;
    let still: ReturnType<typeof setTimeout>;

    const take = (position: GeolocationPosition) => {
      heard += 1;
      failed.watch = false;
      clearTimeout(still);
      still = setTimeout(askStill, STILL_MS);
      this.#take(position);
    };
    const missed = (which: keyof typeof failed, error: GeolocationPositionError) => {
      if (error.code === PERMISSION_DENIED) return this.#fail(insideAnotherApp() ? 'otherBrowser' : 'refused');
      if (heard > 0) return; // A lost signal: the newest position gets old, and the shutter waits.
      failed[which] = true;
      if (failed.watch && failed.coarse) this.#fail('nowhere');
      else askCoarse();
    };
    /** One question beside the watch, a watch itself that ends with its first answer: getCurrentPosition cannot be taken back, and would go on asking the phone after everything is switched off. */
    let aside: number | null = null;
    const endAside = () => {
      if (aside !== null) geolocation.clearWatch(aside);
      aside = null;
    };
    /** Its answer is not used once everything was switched off, or when another came first. */
    const once = (precise: boolean, lost: PositionErrorCallback) => {
      endAside();
      const before = heard;
      const answered = (hear: () => void) => {
        if (turn !== this.#turn) return;
        endAside();
        if (heard === before) hear();
      };
      aside = geolocation.watchPosition(
        (position) => answered(() => take(position)),
        (error) => answered(() => lost(error)),
        { ...FRESH, enableHighAccuracy: precise, timeout: STILL_MS },
      );
    };
    const askCoarse = () => {
      if (coarse || heard > 0) return;
      coarse = true;
      once(false, (error) => missed('coarse', error));
    };
    const askStill = () => {
      once(true, () => {});
      still = setTimeout(askStill, STILL_MS);
    };

    this.#set({ at: 'position', trouble: null });
    const watch = geolocation.watchPosition(
      (position) => void (turn === this.#turn && take(position)),
      (error) => void (turn === this.#turn && missed('watch', error)),
      { ...FRESH, enableHighAccuracy: true, timeout: 30_000 },
    );
    const timers = [
      setTimeout(askCoarse, COARSE_AFTER_MS),
      setTimeout(() => {
        const { at, position } = this.#now;
        if (at === 'position') this.#fail(position && position.accuracy > this.limits.maxAccuracyM ? 'rough' : 'nowhere');
      }, LOOK_MS),
    ];
    this.#off.push(
      () => geolocation.clearWatch(watch),
      endAside,
      () => clearTimeout(still),
      () => timers.forEach(clearTimeout),
    );
    this.#judge(); // The position of a moment ago may still do, when the tab was hidden for a moment.
  }

  #take({ coords, timestamp }: GeolocationPosition): void {
    const { clocks, position } = inPhoneTime(this.#clocks, { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy, timestamp }, Date.now(), this.limits);
    this.#clocks = clocks;
    if (!position) return;
    this.#set({ position });
    this.#judge();
  }
  #judge(): void {
    const { at, position } = this.#now;
    if (at !== 'position') return;
    const wait = waitsFor(position, Date.now(), this.limits);
    if (wait === null) void this.#camera();
    else if (wait === 'outside') this.#fail('outside');
  }

  /* ───────────── the camera ───────────── */

  async #camera(): Promise<void> {
    const turn = this.#turn;
    this.#set({ at: 'camera' });
    let picture: MediaStream;
    try {
      picture = await navigator.mediaDevices.getUserMedia(CAMERA);
    } catch (error) {
      if (turn === this.#turn) this.#fail(cameraTrouble(error));
      return;
    }
    const off = () => picture.getTracks().forEach((track) => track.stop());
    // Closed or hidden while the phone was asking: let go at once.
    if (turn !== this.#turn) return off();
    this.#off.push(off);
    let muted: ReturnType<typeof setTimeout> | undefined;
    this.#off.push(() => clearTimeout(muted));
    /** A call can take the picture from an iPhone, and a switch of the phone's can cover it: it stands still, and no photo is taken of it, until it goes on. */
    const look = () => {
      if (turn !== this.#turn) return;
      const still = picture.getTracks().some((track) => track.muted);
      clearTimeout(muted);
      if (still) muted = setTimeout(() => this.#fail('cameraBroken'), MUTED_MS);
      this.#set({ at: still ? 'camera' : 'on', picture, shown: true });
    };
    for (const track of picture.getTracks()) {
      // Not said when it is switched off here: another app took it, or the permission is gone.
      track.addEventListener('ended', () => turn === this.#turn && this.#fail('cameraBroken'));
      track.addEventListener('mute', look);
      track.addEventListener('unmute', look);
    }
    look();
  }
}

function cameraTrouble(error: unknown): CamTrouble {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'noCamera';
  if (name === 'NotAllowedError' || name === 'SecurityError') return insideAnotherApp() ? 'otherBrowser' : 'cameraRefused';
  return 'cameraBroken';
}

/**
 * The page is open inside another app, as a link tapped in Facebook or Messenger is. Such a browser
 * often gives neither camera nor position, and has no sign beside the address to allow them. An iPhone's
 * says it by leaving out "Safari", as does DeshMap itself when it stands on the home screen (`standalone`).
 */
export function insideAnotherApp({ userAgent, standalone }: { userAgent: string; standalone?: boolean } = navigator): boolean {
  return /\b(FBAN|FBAV|FB_IAB|Instagram)\b|\bLine\/|; wv\)/.test(userAgent) || (/\((iPhone|iPad|iPod)/.test(userAgent) && !userAgent.includes('Safari') && standalone !== true);
}
