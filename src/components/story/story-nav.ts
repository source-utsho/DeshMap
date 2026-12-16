// How a story moves (docs/DESIGN.md "Stories"): no timer, tap zones, buttons, swipes. Pure rules,
// unit-tested (story-nav.test.ts).

/** Which part a tap asks for: the left third goes back, the right two thirds go on. */
export function tapZone(x: number, width: number): 'prev' | 'next' {
  return width > 0 && x < width / 3 ? 'prev' : 'next';
}

export type StoryStep = { part: number } | { work: 'prev' | 'next' } | { stay: true };

/**
 * The outcome of "previous" or "next" at part `index` of `count`: another part, or past the last
 * part the next work (past the first, the previous one) when there is one, else nothing.
 */
export function stepStory(index: number, count: number, dir: 'prev' | 'next', has: { prev: boolean; next: boolean }): StoryStep {
  if (dir === 'next') {
    if (index < count - 1) return { part: index + 1 };
    return has.next ? { work: 'next' } : { stay: true };
  }
  if (index > 0) return { part: index - 1 };
  return has.prev ? { work: 'prev' } : { stay: true };
}

/** A finger must travel this far before a story reads a swipe (a tap wobbles a few pixels). */
export const STORY_SWIPE = 48;

/**
 * What a released swipe on a story asks for: sideways = another work (to the left = the next one,
 * as a page turns), down = close, up = the full page. Short or slanted movements are taps.
 */
export function storySwipe(dx: number, dy: number, min = STORY_SWIPE): 'nextWork' | 'prevWork' | 'close' | 'page' | null {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < min && ay < min) return null;
  if (ax > ay * 1.5) return dx < 0 ? 'nextWork' : 'prevWork';
  if (ay > ax * 1.5) return dy > 0 ? 'close' : 'page';
  return null;
}

/**
 * A vertical swipe on a part that scrolls (read from the touch events once the browser has taken
 * the movement): pulled down while already at its top = close, pushed up while already at its foot
 * = the full page. Only when the part did not scroll during the movement (a scroll that reaches the
 * top is not a close), and only up or down (sideways is the pointer's, as on any part).
 */
export function edgeSwipe(dx: number, dy: number, at: { atTop: boolean; atBottom: boolean; scrolled: boolean }, min = STORY_SWIPE): 'close' | 'page' | null {
  if (at.scrolled) return null;
  const swipe = storySwipe(dx, dy, min);
  if (swipe === 'close' && at.atTop) return 'close';
  if (swipe === 'page' && at.atBottom) return 'page';
  return null;
}

/* A part scrolled by the story itself: a push that began while a view transition ran, when the
   part was only a picture and the finger landed on <body>, where nothing scrolls (X3 second check:
   such a scroll was lost every time a reader swiped to the next work and read on at once). */

/** How far a finger moves before its direction counts (as a browser's own touch slop). */
export const DRAG_SLOP = 8;

/** The direction a held finger has taken: null until it has moved `slop` px; then the larger axis. */
export function heldAxis(dx: number, dy: number, slop = DRAG_SLOP): 'x' | 'y' | null {
  if (Math.hypot(dx, dy) < slop) return null;
  return Math.abs(dy) > Math.abs(dx) ? 'y' : 'x';
}

/** The part's scrollTop for a finger moved `dy` px since it was at `startTop`: the content follows the finger. */
export function dragScrollTop(startTop: number, dy: number, max: number): number {
  return Math.min(Math.max(startTop - dy, 0), Math.max(max, 0));
}

/**
 * The speed (scroll px per ms, positive = down the part) of a finger let go, from its last moves:
 * the moves of the last 100 ms; none when it rested more than 80 ms before it was lifted.
 */
export function releaseVelocity(samples: readonly { t: number; y: number }[], now: number): number {
  const recent = samples.filter((s) => now - s.t <= 100);
  if (recent.length < 2 || now - recent[recent.length - 1].t > 80) return 0;
  const first = recent[0];
  const last = recent[recent.length - 1];
  const dt = last.t - first.t;
  return dt > 0 ? -(last.y - first.y) / dt : 0;
}

/**
 * The fling after a let-go: `dt` ms more at speed `v` (px/ms), slowing as a phone's scroll does; v 0 =
 * stopped. A clock that went back (a frame's time is when the frame began, which can be before the
 * finger was lifted) moves nothing: it flung a part back to its top once.
 */
export function flingStep(v: number, dt: number): { by: number; v: number } {
  const ms = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const next = v * Math.pow(0.998, ms);
  return { by: v * ms, v: Math.abs(next) < 0.02 ? 0 : next };
}

/** The works on either side of `recordId` in the list the story was opened from. */
export function neighbours(queue: readonly string[], recordId: string): { prev: string | null; next: string | null } {
  const at = queue.indexOf(recordId);
  if (at < 0) return { prev: null, next: null };
  return { prev: at > 0 ? queue[at - 1] : null, next: at < queue.length - 1 ? queue[at + 1] : null };
}

/** A work's story: `/s/<recordId>` (over the map when opened from it, a page of its own from a link). */
export function storyPath(recordId: string): string {
  return `/s/${encodeURIComponent(recordId)}`;
}

/** The record id in a story address, or null. */
export function storyIdOf(pathname: string): string | null {
  const m = /^\/s\/([^/?#]+)$/.exec(pathname);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

/** The shared name of a work's headline in its card and in its story (a view transition's pair). */
export function headlineTransition(recordId: string): string {
  return `story-h-${recordId.replace(/[^A-Za-z0-9_-]/g, '_')}`;
}
