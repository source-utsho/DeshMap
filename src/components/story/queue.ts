// The list a story was opened from, so "next work" and a sideways swipe go to the work after it in
// that list (docs/DESIGN.md "Stories"). Kept for this visit only (sessionStorage), never sent; a
// story opened from a link has no list and simply has no next work.

const KEY = 'deshmap.story.queue.v1';
/** Enough for any list a person scrolls through; the record ids are short. */
const MAX = 400;

function store(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Whether the story showing was opened from inside the app in this page's life (the stories pane, a
 * pin): closing it is then the browser's Back, which returns to the list as it was. A story loaded
 * from a link (a page of its own) closes to the map instead. Module state: a reload forgets it.
 */
let openedInApp = false;

export function cameFromMap(): boolean {
  return openedInApp;
}

/** A story shown as a page of its own: whatever follows it was not opened from the map. */
export function forgetCameFromMap(): void {
  openedInApp = false;
}

/** Told when the list changes (a pin's story gets its place's list once that has arrived). */
const CHANGED = 'deshmap:story-queue';

export function setStoryQueue(recordIds: readonly string[]): void {
  openedInApp = true;
  try {
    store()?.setItem(KEY, JSON.stringify(recordIds.slice(0, MAX)));
  } catch {
    // Private mode or full: the story still opens, without a next work.
  }
  try {
    window.dispatchEvent(new Event(CHANGED));
  } catch {
    // No window (tests): nobody to tell.
  }
}

/** For useSyncExternalStore: calls `onChange` when the list is replaced. */
export function subscribeQueue(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

/**
 * The work a story is on its way to (a swipe or "next work" asked for it; its page is loading), so
 * a second swipe before it arrives goes one further instead of asking for the same work again.
 */
let goingTo: string | null = null;

export function storyGoingTo(): string | null {
  return goingTo;
}

export function setStoryGoingTo(recordId: string | null): void {
  goingTo = recordId;
}

/**
 * The element that opened the story (a card's link, the map), so closing it gives the focus back
 * (a dialog's rule). Module state, like `openedInApp`.
 */
let opener: HTMLElement | null = null;

export function rememberOpener(el: Element | null): void {
  opener = el instanceof HTMLElement && el !== document.body ? el : null;
}

/**
 * Where the focus goes once a story has closed: the card of the work last shown when it is on the
 * screen (a swipe may have moved to another work of the list), else the element that opened it.
 */
export function focusAfterStory(lastShown: string | null): HTMLElement | null {
  const card = lastShown ? document.querySelector<HTMLElement>(`[data-story-card="${CSS.escape(lastShown)}"]`) : null;
  if (card?.isConnected) return card;
  return opener?.isConnected ? opener : null;
}

/** The list as stored (a string, so React can compare it between renders); '' for none. */
export function storyQueueText(): string {
  try {
    return store()?.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}

export function parseQueue(raw: string): string[] {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function storyQueue(): string[] {
  return parseQueue(storyQueueText());
}
