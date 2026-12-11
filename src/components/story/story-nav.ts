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
