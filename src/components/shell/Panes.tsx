'use client';

// The three panes of the map route (docs/DESIGN.md "The three panes"): stories ← map → camera.
// Loaded on demand (HomeShell mounts it client-side after the page has started): the map route's
// first load has no bytes to spare. The rail itself is server HTML (PaneRail.tsx); this module takes
// over its taps, arrow keys and sideways swipes, keeps the pane in the address (`?pane=`, one
// history entry, so the phone's Back returns to the map) and draws the two side panes over the map.
//
// Gestures start only on the rail, on the sheet's handle, or inside an open side pane; a swipe on
// the map always pans the map, and nothing listens at the screen's edges (the phone's own back
// gesture lives there). From 1024 px there are no panes: `?pane=stories` opens the list as a dialog
// over the map, and swipes do nothing.

import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from 'react';
import { I18nProvider, useI18n } from '@/components/providers/I18nProvider';
import { partOr } from '@/components/ui/lazy-part';
import { springPosition } from '@/components/ui/sheet-physics';
import type { SheetStop } from '@/components/ui/Sheet';
import type { PlaceChoice } from './home-context';
import { story as storyBn } from '@/lib/i18n/messages/bn/story';
import { story as storyEn } from '@/lib/i18n/messages/en/story';
import type { HomeView } from '@/lib/map/home-view';
import type { LastPlace, Signup } from '@/lib/map/last-place';
import type { NowFirstData } from '@/lib/now/client';
import type { FeedPaneProps } from '@/components/now/FeedPane';
import { feedOrder, fetchStories, keptList, queueAround, storiesUrl } from '@/components/story/place-feed';
import { rememberOpener, setStoryGoingTo, setStoryQueue, storyQueue } from '@/components/story/queue';
import { storyPath } from '@/components/story/story-nav';
import { besidePane, dragOffset, paneHref, paneOf, paneRest, settlePane, swipeAxis, type Pane } from './panes';

const StoriesPane = dynamic(partOr(() => import('@/components/story/StoriesPane').then((m) => m.StoriesPane)), { ssr: false });
// With the network switch on, the first pane is the feed (Now, All works); its code and words load only then.
// `onShown` runs in the commit that first puts it on screen: the server's copy of its first page
// (NowFirst, C5) goes in that same commit, so no frame shows both copies or neither.
const FeedPane = dynamic(
  partOr(() =>
    import('@/components/now/FeedPane').then(
      (m) =>
        function FeedPaneShown({ onShown, ...props }: FeedPaneProps & { onShown?: () => void }) {
          useLayoutEffect(() => onShown?.(), [onShown]);
          return <m.FeedPane {...props} />;
        },
    ),
  ),
  { ssr: false },
);
/** FeedPane's FEED_LABEL_ID (not imported: that would bring its code into this file's). */
const FEED_LABEL_ID = 'feed-pane-label';
// The camera view (X2; src/components/camera): its own chunk, loaded when the pane is first shown.
const CameraPane = dynamic(partOr(() => import('@/components/camera/CameraPane').then((m) => m.CameraPane)), { ssr: false });

/** Opens a work's story from the map (a pin or a line tapped on a phone); false where there are no panes. */
export type OpenStory = (recordId: string) => boolean;

export interface PanesProps {
  view: HomeView;
  setStop: (stop: SheetStop) => void;
  /** Filled here: what a tap on a pin or a line calls on a phone (HomeShell's `workClick`). */
  storyRef: MutableRefObject<OpenStory | null>;
  /** The shell's place choice (the camera tray's "List": the union's sheet). */
  selectPlace?: (choice: PlaceChoice, options?: { stop?: SheetStop; fly?: boolean }) => void;
  /** DESHMAP_NET_PAGES_FEED is on: the first pane is the feed (FeedPane) instead of the stories. */
  network?: boolean;
  /** The feed's first page as the server rendered it (C5), for FeedPane to start from. */
  first?: NowFirstData;
  /** The server's copy of that page (HomeShell's) is no longer needed: the feed is on screen, or another pane is. */
  onFirstGone?: () => void;
  /** Network step 2, only while DESHMAP_NET_SIGNUP is on: handed on to FeedPane (its Join button, C6). */
  signup?: Signup;
}

const WIDE = '(min-width: 1024px)';
const REDUCED = '(prefers-reduced-motion: reduce)';
const matches = (query: string) => window.matchMedia(query).matches;
const here = () => window.location.pathname + window.location.search;
/** Marks the history entry this module pushed for a side pane, so leaving it goes Back, not forward. */
const PUSHED = 'dmPane';

type HistoryState = Record<string, unknown> | null;

/**
 * Where the focus goes when the map comes back and it was lost: the map's tab on a phone; on a wide
 * screen, where there is no rail, the sheet's heading, as when a place is closed (X3 second check:
 * Esc on the stories dialog left it on <body>).
 */
function mapFocus(): HTMLElement | null {
  const tab = document.getElementById('rail-tab-map');
  if (tab && tab.getClientRects().length > 0) return tab;
  return document.querySelector<HTMLElement>('[data-testid="sheet"] h1[tabindex]') ?? document.querySelector<HTMLElement>('[data-testid="sheet"] h1, [data-testid="sheet"] h2');
}

export function Panes(props: PanesProps) {
  const { lang } = useI18n();
  // The words come with this code (docs/ARCHITECTURE.md "i18n"): not in the map route's HTML or JS.
  return (
    <I18nProvider lang={lang} messages={{ story: lang === 'bn' ? storyBn : storyEn }}>
      <PaneSet {...props} />
    </I18nProvider>
  );
}

function PaneSet({ view, setStop, storyRef, selectPlace, network, first, onFirstGone, signup }: PanesProps) {
  const { t } = useI18n();
  const router = useRouter();
  const [pane, setPaneState] = useState<Pane>(() => paneOf(window.location.search));
  const [seen, setSeen] = useState<Record<Pane, boolean>>(() => ({ stories: pane === 'stories', map: true, camera: pane === 'camera' }));
  const [moving, setMoving] = useState(false);
  const [wide, setWide] = useState(() => matches(WIDE));
  const paneRef = useRef(pane);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  // "Keep my area where I am" (C9, SPEC B31): its sender is loaded only for a member who turned it
  // on, never in a visitor's load. A new "here now" place moves the map only while the map still
  // shows the place DeshMap opened on (the member has not moved it, the live map does not hold the
  // camera); else it is kept on the account for the next opening. Before the opening place has
  // shown, a new one waits for it.
  const hereNow = useRef({ own: signup?.start?.placeId ?? null, seen: false, touched: false, pending: null as LastPlace | null });
  const selectRef = useRef(selectPlace);
  useEffect(() => {
    selectRef.current = selectPlace;
  }, [selectPlace]);
  const hereMove = useCallback((place: LastPlace) => {
    hereNow.current.own = place.placeId;
    selectRef.current?.(place);
  }, []);
  useEffect(() => {
    const h = hereNow.current;
    if (viewAt(view) !== h.own) {
      if (h.seen) h.touched = true;
      return;
    }
    h.seen = true;
    const next = h.pending;
    h.pending = null;
    if (next) hereMove(next);
  }, [view, hereMove]);
  useEffect(() => {
    if (!signup?.here) return;
    let stop: (() => void) | null = null;
    let gone = false;
    const onPlace = (place: LastPlace) => {
      const h = hereNow.current;
      const live = document.querySelector('[data-live]')?.getAttribute('data-live');
      if (live && live !== 'off') h.touched = true;
      if (h.touched || place.placeId === h.own) return;
      if (h.seen && viewAt(viewRef.current) === h.own) hereMove(place);
      else h.pending = place;
    };
    void import('@/components/join/here-now').then((m) => {
      if (!gone) stop = m.startHereNow({ onPlace });
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, [signup?.here, hereMove]);

  useEffect(() => {
    const query = window.matchMedia(WIDE);
    const onChange = () => setWide(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  const root = useRef<HTMLDivElement>(null);
  const frame = useRef(0);

  /* ───────────── drawing the side panes ───────────── */

  const sides = () => {
    const el = root.current;
    return {
      stories: el?.querySelector<HTMLElement>('[data-side="stories"]') ?? null,
      camera: el?.querySelector<HTMLElement>('[data-side="camera"]') ?? null,
    };
  };

  /** Draws the stories pane's left edge at `x` px (the camera pane two screens to its right). */
  const drawAt = (x: number) => {
    const { stories, camera } = sides();
    const width = root.current?.clientWidth ?? window.innerWidth;
    if (stories) stories.style.transform = `translateX(${x}px)`;
    if (camera) camera.style.transform = `translateX(${x + 2 * width}px)`;
  };

  /** Hands the resting place back to the stylesheet (`data-pane`), as the sheet does. */
  const clearDrawing = () => {
    const { stories, camera } = sides();
    if (stories) stories.style.transform = '';
    if (camera) camera.style.transform = '';
  };

  /** Springs from `from` px to where `target` rests (critically damped, ~280 ms), then rests there. */
  const settle = useCallback((target: Pane, from: number | null, velocity: number) => {
    cancelAnimationFrame(frame.current);
    const width = root.current?.clientWidth ?? window.innerWidth;
    const to = paneRest(target, width);
    if (from === null || matches(REDUCED) || matches(WIDE) || Math.abs(from - to) < 1) {
      clearDrawing();
      setMoving(false);
      return;
    }
    setMoving(true);
    const started = performance.now();
    const step = (now: number) => {
      const { position, settled } = springPosition(from, to, velocity, (now - started) / 1000);
      if (settled) {
        clearDrawing();
        setMoving(false);
        return;
      }
      drawAt(position);
      frame.current = requestAnimationFrame(step);
    };
    drawAt(from);
    frame.current = requestAnimationFrame(step);
    // drawAt/clearDrawing read only refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Shows `next` (from wherever the panes are drawn now, `from` px; null = from where they rest). */
  const show = useCallback(
    (next: Pane, from: number | null = null, velocity = 0) => {
      const previous = paneRef.current;
      paneRef.current = next;
      setPaneState(next);
      if (next !== 'map') setSeen((s) => (s[next] ? s : { ...s, [next]: true }));
      const width = root.current?.clientWidth ?? window.innerWidth;
      settle(next, from ?? (previous === next ? null : paneRest(previous, width)), velocity);
    },
    [settle],
  );

  /**
   * Moves to `next` and writes it into the address: from the map one new entry (Back returns to the
   * map), between the side panes the same entry, back to the map the entry before when this module
   * pushed it (else the address is put right in place).
   */
  const go = useCallback(
    (next: Pane, from: number | null = null, velocity = 0) => {
      const current = paneRef.current;
      if (next === current) {
        if (from !== null) show(current, from, velocity);
        return;
      }
      const state = window.history.state as HistoryState;
      if (next === 'map' && state?.[PUSHED]) {
        show(next, from, velocity);
        window.history.back();
        return;
      }
      const href = paneHref(here(), next);
      if (current === 'map') window.history.pushState({ ...state, [PUSHED]: true }, '', href);
      else window.history.replaceState(state, '', href);
      show(next, from, velocity);
    },
    [show],
  );

  // Back and Forward: the pane follows the address (only on the map's own address: a story's
  // address over the map leaves the pane under it as it was).
  useEffect(() => {
    const onPop = () => {
      if (window.location.pathname !== '/') return;
      const next = paneOf(window.location.search);
      if (next !== paneRef.current) show(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [show]);

  // The map's own navigations (a place restored on arrival, the filters) write the map's address
  // without the pane: put it back while a side pane is open.
  useEffect(() => {
    const current = paneRef.current;
    if (current === 'map' || window.location.pathname !== '/' || paneOf(window.location.search) === current) return;
    window.history.replaceState(window.history.state, '', paneHref(here(), current));
  }, [view]);

  /* ───────────── the rail: selection, taps, arrow keys ───────────── */

  const shownPane = useRef<Pane>(pane);
  useEffect(() => {
    for (const tab of document.querySelectorAll<HTMLAnchorElement>('[data-pane-rail] a[data-pane]')) {
      const on = tab.dataset.pane === pane;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
    }
    // The tabs name the panels they show (the map has none of its own: it is the page).
    for (const side of ['stories', 'camera'] as const) document.getElementById(`rail-tab-${side}`)?.setAttribute('aria-controls', `pane-${side}`);
    document.documentElement.dataset.pane = pane;
    // While a side pane is open (a dialog on a wide screen), the map's controls under it are out of
    // the keyboard's reach.
    const shell = document.querySelector<HTMLElement>('[data-testid="shell"]');
    const under = shell ? [...shell.children].filter((el): el is HTMLElement => el instanceof HTMLElement && !el.matches('.dm-panes, [data-pane-rail]')) : [];
    for (const el of under) el.inert = pane !== 'map';
    // A pane reached by a swipe, Esc, Ctrl+arrow or a button inside the pane left behind: the focus
    // was in what is now inert (or nowhere), so it goes to the pane shown, or to the map's tab
    // (X3 check: it stayed on <body>). A tap on the rail keeps it on the tab, as a tab list does.
    const changed = shownPane.current !== pane;
    shownPane.current = pane;
    const active = document.activeElement;
    // Never on the first map of a visit: the page's own focus stays where the browser put it.
    if ((changed || pane !== 'map') && (!active || active === document.body || active.closest('[inert]'))) {
      const target = pane === 'map' ? mapFocus() : document.getElementById(`pane-${pane}`);
      target?.focus({ preventScroll: true });
    }
    return () => {
      for (const el of under) el.inert = false;
    };
  }, [pane]);

  useEffect(() => () => void delete document.documentElement.dataset.pane, []);

  // The server's copy of the feed's first page (NowFirst) goes when another pane is chosen, or when
  // the live feed is on screen; then the live list takes its scroll and, if it had it, the focus.
  useEffect(() => {
    if (pane !== 'stories') onFirstGone?.();
  }, [pane, onFirstGone]);
  const feedShown = useCallback(() => {
    const copy = document.querySelector<HTMLElement>('[data-now-first]');
    if (!copy) return;
    const live = root.current?.querySelector<HTMLElement>('[data-testid="now-view"]');
    const from = copy.querySelector<HTMLElement>('.dm-pane-scroll');
    if (live && from) live.scrollTop = from.scrollTop;
    if (copy.contains(document.activeElement)) document.getElementById('pane-stories')?.focus({ preventScroll: true });
    onFirstGone?.();
  }, [onFirstGone]);

  // Whether the last thing the visitor did was a key (`data-keyed` on <html>): only then does a pane
  // that took the focus show its ring (globals.css). Chromium shows it after a swipe and on a page
  // that opens on a pane, where to a finger it was a stray green frame (X3 second check).
  useEffect(() => {
    const html = document.documentElement;
    const onKey = () => void (html.dataset.keyed = '');
    const onPointer = () => void delete html.dataset.keyed;
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer, true);
      delete html.dataset.keyed;
    };
  }, []);

  /** A swipe just ended: the click that follows it is not a tap on a tab. */
  const swallowClick = useRef(false);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      // The rail's tabs, and the links that stand for them where there is no rail (the sheet's Feed
      // button on a wide screen, the server feed's Back: data-pane-link).
      const tab = (event.target as Element | null)?.closest<HTMLAnchorElement>('[data-pane-rail] a[data-pane], a[data-pane-link][data-pane]');
      if (!tab) return;
      event.preventDefault();
      if (swallowClick.current) return;
      go(tab.dataset.pane as Pane);
    };
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as Element | null;
      const inRail = target?.closest('[data-pane-rail]');
      const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      if (inRail && (step || event.key === 'Home' || event.key === 'End')) {
        // A tab list: the arrows move along it and choose (docs/DESIGN.md "The three panes").
        const next = event.key === 'Home' ? 'stories' : event.key === 'End' ? 'camera' : besidePane(paneRef.current, step as -1 | 1);
        event.preventDefault();
        if (!next) return;
        go(next);
        inRail.querySelector<HTMLElement>(`a[data-pane="${next}"]`)?.focus();
        return;
      }
      if (event.key === 'Escape' && paneRef.current !== 'map' && !event.defaultPrevented) {
        go('map');
        return;
      }
      // Ctrl+← / Ctrl+→ anywhere but in a text field.
      if (!step || !event.ctrlKey || event.altKey || event.metaKey || matches(WIDE)) return;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const next = besidePane(paneRef.current, step as -1 | 1);
      if (!next) return;
      event.preventDefault();
      go(next);
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [go]);

  /* ───────────── swipes: on the rail, the sheet's handle, or an open side pane ───────────── */

  useEffect(() => {
    let gesture: { id: number; x: number; y: number; axis: 'x' | 'y' | null; handle: boolean; samples: { t: number; x: number }[] } | null = null;
    let ownCancel: PointerEvent | null = null;

    const startsHere = (target: Element) => {
      if (target.closest('[data-pane-rail]')) return true;
      if (paneRef.current === 'map') return Boolean(target.closest('[data-testid="sheet-handle"]'));
      // A sheet that was opened from the pane is in it, and over all of the screen: what is dragged there is its own.
      return Boolean(target.closest(`.dm-pane[data-side="${paneRef.current}"]`)) && !target.closest('dialog, [data-no-swipe]');
    };

    const onDown = (event: PointerEvent) => {
      if (gesture || !event.isPrimary || event.button > 0 || matches(WIDE)) return;
      const target = event.target as Element | null;
      if (!target || !startsHere(target)) return;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, axis: null, handle: Boolean(target.closest('[data-testid="sheet-handle"]')), samples: [{ t: event.timeStamp, x: event.clientX }] };
    };

    const onMove = (event: PointerEvent) => {
      if (!gesture || event.pointerId !== gesture.id) return;
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      if (!gesture.axis) {
        gesture.axis = swipeAxis(dx, dy);
        if (gesture.axis !== 'x') {
          if (gesture.axis === 'y') gesture = null;
          return;
        }
        // Sideways from the sheet's handle: the sheet lets go of its drag (Sheet.tsx ends a drag
        // that has not moved on pointercancel) and the panes take the gesture.
        if (gesture.handle) {
          ownCancel = new PointerEvent('pointercancel', { pointerId: event.pointerId });
          window.dispatchEvent(ownCancel);
          ownCancel = null;
        }
        cancelAnimationFrame(frame.current);
        setMoving(true);
      }
      gesture.samples.push({ t: event.timeStamp, x: event.clientX });
      if (gesture.samples.length > 6) gesture.samples.shift();
      // Reduced motion: nothing slides; the pane changes by a crossfade on release.
      if (!matches(REDUCED)) drawAt(dragOffset(paneRef.current, dx, root.current?.clientWidth ?? window.innerWidth));
    };

    const onEnd = (event: PointerEvent) => {
      // The cancel sent to the sheet above is not the end of this gesture.
      if (event === ownCancel) return;
      const g = gesture;
      if (!g || event.pointerId !== g.id) return;
      gesture = null;
      if (g.axis !== 'x') return;
      swallowClick.current = true;
      window.setTimeout(() => (swallowClick.current = false), 0);
      const width = root.current?.clientWidth ?? window.innerWidth;
      const dx = event.type === 'pointercancel' ? 0 : event.clientX - g.x;
      const first = g.samples[0];
      const last = g.samples[g.samples.length - 1];
      const elapsed = last.t - first.t;
      const velocity = elapsed > 0 && event.timeStamp - last.t < 80 ? ((last.x - first.x) / elapsed) * 1000 : 0;
      const from = paneRef.current;
      const target = settlePane(from, dx, width, velocity);
      go(target, matches(REDUCED) ? null : dragOffset(from, dx, width), velocity);
    };

    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
    // drawAt reads only refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  /* ───────────── stories from the map ───────────── */

  const openStory = useCallback(
    (recordId: string, queue?: readonly string[]) => {
      setStoryGoingTo(null);
      setStoryQueue(queue ?? [recordId]);
      router.push(storyPath(recordId), { scroll: false });
      if (queue) return;
      // A pin's story: "next work" and a sideways swipe walk the place's list, as from the stories
      // pane (X3 check: a pin's story had no list, and a swipe did nothing). The same request as the
      // pane's first view, or the pane's own copy; the story is open meanwhile, its buttons follow.
      const url = storiesUrl(viewRef.current);
      const kept = keptList(url);
      (kept ? Promise.resolve(kept.feed) : fetchStories(url)).then(
        (feed) => {
          // Not when another story has been opened since.
          const now = storyQueue();
          if (now.length === 1 && now[0] === recordId) setStoryQueue(queueAround(feedOrder(feed), recordId));
        },
        () => {
          // Offline or refused: the story stays without a next work.
        },
      );
    },
    [router],
  );

  useLayoutEffect(() => {
    storyRef.current = (recordId) => {
      if (matches(WIDE)) return false;
      rememberOpener(document.activeElement);
      openStory(recordId);
      return true;
    };
    return () => {
      storyRef.current = null;
    };
  }, [storyRef, openStory]);

  const toMap = useCallback(
    (stop?: SheetStop) => {
      if (stop) setStop(stop);
      go('map');
    },
    [go, setStop],
  );

  /**
   * The camera tray's "List": back to the map, then the union chosen with its sheet at half. When
   * this module pushed the camera's entry, leaving is a Back; choosing before it lands would be undone
   * by it, so the choice waits for it.
   */
  const choosePlace = useCallback(
    (choice: PlaceChoice) => {
      const pushed = !!(window.history.state as HistoryState)?.[PUSHED];
      const pick = () => (selectPlace ? selectPlace(choice, { stop: 'half' }) : setStop('half'));
      if (pushed) window.addEventListener('popstate', () => window.setTimeout(pick, 0), { once: true });
      toMap('half');
      if (!pushed) pick();
    },
    [selectPlace, setStop, toMap],
  );

  return (
    // A named region (a landmark: axe "region" on the panels) holding the two side panes.
    <div ref={root} role="region" aria-label={t('story.rail.label')} className="dm-panes" data-pane={pane} data-moving={moving || undefined} data-testid="panes">
      {/* A tab panel on a phone; on a wide screen, where there is no rail, a modal dialog over the map. */}
      <section
        id="pane-stories"
        className="dm-pane"
        data-side="stories"
        role={wide ? 'dialog' : 'tabpanel'}
        aria-modal={(wide && pane === 'stories') || undefined}
        aria-label={network ? undefined : t('story.rail.stories')}
        aria-labelledby={network ? FEED_LABEL_ID : undefined}
        aria-hidden={pane !== 'stories' && !moving}
        inert={pane !== 'stories'}
        tabIndex={-1}
        data-testid="pane-stories"
      >
        {seen.stories &&
          (network ? (
            <FeedPane view={view} first={first} signup={signup} active={pane === 'stories'} onOpen={openStory} onClose={() => toMap()} onShown={feedShown} />
          ) : (
            <StoriesPane view={view} active={pane === 'stories'} onOpen={openStory} onClose={() => toMap()} />
          ))}
      </section>
      <section
        id="pane-camera"
        className="dm-pane"
        data-side="camera"
        role={wide ? 'dialog' : 'tabpanel'}
        aria-modal={(wide && pane === 'camera') || undefined}
        aria-label={t('story.rail.camera')}
        aria-hidden={pane !== 'camera' && !moving}
        inert={pane !== 'camera'}
        tabIndex={-1}
        data-testid="pane-camera"
      >
        {seen.camera && (
          <CameraPane active={pane === 'camera'} onList={() => toMap('half')} onMap={() => toMap()} version={view.version} openStory={openStory} onPlace={choosePlace} posts={signup?.posts} />
        )}
      </section>
    </div>
  );
}

/** Where the map is, for "here now": a place's id, a work, or null for the country. */
function viewAt(view: HomeView): string | null {
  return view.kind === 'work' ? `work:${view.work?.recordId ?? ''}` : (view.place?.placeId ?? null);
}
