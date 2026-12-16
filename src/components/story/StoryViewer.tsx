'use client';

// Shows a story one part at a time (docs/DESIGN.md "Stories"). No timer: a story never moves on by
// itself. Tap the right two thirds for the next part, the left third for the previous one; past the
// last part the next work of the list it was opened from (src/components/story/queue.ts). A
// sideways swipe changes the work, a swipe down closes, a swipe up (or "পুরো পাতা", always shown)
// opens the work's page. The same moves have visible 44 px buttons and keys (← →, Esc).
// A part longer than the screen scrolls; pulled down at its top it closes, pushed up at its foot it
// opens the work's page (the browser has taken the movement by then: read from the touch events).
// While a view transition runs, the story scrolls the part itself (installFinger).

import { ArrowUpRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { addTransitionType, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, ViewTransition, type ReactNode } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { stageVar } from '@/lib/design/tokens';
import type { StageKey } from '@/lib/i18n';
import { cameFromMap, focusAfterStory, forgetCameFromMap, parseQueue, setStoryGoingTo, storyGoingTo, storyQueueText, subscribeQueue } from './queue';
import { dragScrollTop, edgeSwipe, flingStep, heldAxis, neighbours, releaseVelocity, stepStory, storyPath, storySwipe, tapZone } from './story-nav';

export interface StoryViewerProps {
  mode: 'overlay' | 'page';
  recordId: string;
  stage: StageKey;
  label: string;
  pagePath: string;
  /** Where "close" goes when the story was not opened from the map in this visit. */
  mapPath: string;
  parts: { key: string; title: string; content: ReactNode }[];
  actions: ReactNode;
}

/* ───────────── the finger, read on the document (module state) ─────────────
   A story's taps and swipes are read on the document, not on its stage, and by listeners that stay
   for the page's life (X3 check: every other quick swipe was lost):
   - while a story fades in or a work slides in (160-240 ms, longer on a slow phone), the story's own
     elements are only pictures in a view transition and the finger lands on <body> or on what lies
     under the story;
   - while the next work is fetched, its skeleton (loading.tsx) stands where the story was and no
     StoryViewer is mounted at all;
   - a swipe that starts on one work may end on the next one.
   A push up or down that begins on the pictures scrolls nothing by itself (the finger is on <body>,
   which may not pan then): the story scrolls its current part with the finger, and lets it run on
   as a phone's scroll does (X3 second check: the scroll was lost, every time a reader swiped to
   the next work and read on at once). */

type Gesture = {
  id: number;
  x: number;
  y: number;
  outside: boolean;
  /** A finger or a pen (a mouse never drags a part). */
  touch: boolean;
  axis: 'x' | 'y' | null;
  /** The part this gesture scrolls, its scrollTop and the finger's y when it was taken. */
  part: HTMLElement | null;
  top: number;
  y0: number;
  scrolled: boolean;
  samples: { t: number; y: number }[];
};
let gesture: Gesture | null = null;
/** A press read through a transition's pictures: its click must not reach what lies under the story. */
let eatClick = false;
/** The story on the screen: its stage, and what a finger lifted over it does. */
let live: { stage: () => HTMLElement | null; up: (event: PointerEvent, g: Gesture) => void } | null = null;
/** The app's router, for a swipe made over the next work's skeleton. */
let lastRouter: { replace: (href: string, options?: { scroll?: boolean }) => void } | null = null;
let installed = false;

/** The story's stage on the screen, or the next work's skeleton while it is fetched. */
const storyArea = () => live?.stage() ?? document.querySelector<HTMLElement>('[data-story-skeleton] .dm-story-stage');
const currentPart = () => storyArea()?.querySelector<HTMLElement>('[data-story-part][data-current]') ?? null;

let flingFrame = 0;
function stopFling(): void {
  cancelAnimationFrame(flingFrame);
  flingFrame = 0;
}

/** Lets a part scrolled by the story run on after the finger is lifted, slowing to a stop. */
function fling(part: HTMLElement, speed: number): void {
  stopFling();
  if (!speed) return;
  let v = speed;
  let at = part.scrollTop;
  let last = performance.now();
  const step = () => {
    // performance.now(), not the frame's time: that is when the frame began, before the lift.
    const now = performance.now();
    const s = flingStep(v, now - last);
    last = now;
    v = s.v;
    const max = part.scrollHeight - part.clientHeight;
    at = dragScrollTop(at, -s.by, max);
    part.scrollTop = at;
    if (!v || !part.isConnected || at <= 0 || at >= max) {
      flingFrame = 0;
      return;
    }
    flingFrame = requestAnimationFrame(step);
  };
  flingFrame = requestAnimationFrame(step);
}

/** A view transition is running (a story fading in, a work sliding): its pictures cover the page. */
function inTransition(): boolean {
  try {
    return document.documentElement.matches(':active-view-transition');
  } catch {
    return false;
  }
}

/**
 * To the work before or after `current` in the list, or after the one already on its way (a swipe
 * made before it arrived goes one further, not to the same work again). False when there is none.
 */
function walk(which: 'prev' | 'next', current: string, router: NonNullable<typeof lastRouter>): boolean {
  const from = storyGoingTo() ?? current;
  const id = neighbours(parseQueue(storyQueueText()), from)[which];
  if (!id) return false;
  setStoryGoingTo(id === current ? null : id);
  startTransition(() => {
    addTransitionType(which === 'next' ? 'story-next' : 'story-prev');
    router.replace(storyPath(id), { scroll: false });
  });
  return true;
}

function installFinger(): void {
  if (installed) return;
  installed = true;
  document.addEventListener(
    'pointerdown',
    (event) => {
      stopFling();
      const stage = storyArea();
      const target = event.target as Element | null;
      if (!stage || !target || !event.isPrimary || event.button > 0) return;
      const outside = !stage.contains(target);
      if (outside) {
        if (!inTransition()) return;
        const box = stage.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) return;
      }
      const part = currentPart();
      gesture = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        outside,
        touch: event.pointerType !== 'mouse',
        axis: null,
        part,
        top: part?.scrollTop ?? 0,
        y0: event.clientY,
        scrolled: false,
        samples: [],
      };
    },
    true,
  );
  // A push that began on the pictures: the current part follows the finger (whichever part is
  // current by now: the next work may have arrived under the finger).
  document.addEventListener(
    'pointermove',
    (event) => {
      const g = gesture;
      if (!g || !g.outside || !g.touch || g.id !== event.pointerId) return;
      g.axis ??= heldAxis(event.clientX - g.x, event.clientY - g.y);
      if (g.axis !== 'y') return;
      const part = currentPart();
      if (!part?.hasAttribute('data-scrolls')) return;
      if (part !== g.part) {
        g.part = part;
        g.top = part.scrollTop;
        g.y0 = event.clientY;
        g.samples = [];
      }
      part.scrollTop = dragScrollTop(g.top, event.clientY - g.y0, part.scrollHeight - part.clientHeight);
      if (Math.abs(part.scrollTop - g.top) > 1) g.scrolled = true;
      g.samples.push({ t: event.timeStamp, y: event.clientY });
      if (g.samples.length > 8) g.samples.shift();
    },
    true,
  );
  document.addEventListener(
    'pointerup',
    (event) => {
      const g = gesture;
      gesture = null;
      if (!g || g.id !== event.pointerId) return;
      if (g.outside) {
        eatClick = true;
        window.setTimeout(() => (eatClick = false), 400);
      }
      // It scrolled the part: a scroll, never a swipe (as when the browser scrolls it).
      if (g.scrolled && g.part) {
        fling(g.part, releaseVelocity(g.samples, event.timeStamp));
        return;
      }
      if (live) {
        live.up(event, g);
        return;
      }
      // Over the next work's skeleton: a sideways swipe goes on from the work on its way.
      const swipe = storySwipe(event.clientX - g.x, event.clientY - g.y);
      const current = storyGoingTo() ?? lastShown;
      if ((swipe === 'nextWork' || swipe === 'prevWork') && current && lastRouter) walk(swipe === 'nextWork' ? 'next' : 'prev', current, lastRouter);
    },
    true,
  );
  document.addEventListener(
    'pointercancel',
    (event) => {
      if (gesture?.id === event.pointerId) gesture = null;
    },
    true,
  );
  document.addEventListener(
    'click',
    (event) => {
      if (!eatClick) return;
      eatClick = false;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );
}

/** The work whose story was shown last (the card to give the focus back to on close). */
let lastShown: string | null = null;

/** Makes everything on the page but `node` (and its ancestors) inert; returns the undo. */
function shutAround(node: HTMLElement): () => void {
  const shut: HTMLElement[] = [];
  for (let el: HTMLElement | null = node; el && el !== document.body; el = el.parentElement) {
    for (const sibling of el.parentElement?.children ?? []) {
      if (sibling !== el && sibling instanceof HTMLElement && !sibling.inert && sibling.tagName !== 'SCRIPT') {
        sibling.inert = true;
        shut.push(sibling);
      }
    }
  }
  return () => {
    for (const el of shut) el.inert = false;
  };
}

/** What in a part keeps its own tap (a link, a button, the photos). */
const OWN_TAP = 'a, button, input, select, textarea, label, summary, details, dialog, [role="button"], [role="link"], [data-own-tap]';

export function StoryViewer({ mode, recordId, stage, label, pagePath, mapPath, parts, actions }: StoryViewerProps) {
  const { t } = useI18n();
  const router = useRouter();
  const [index, setIndex] = useState(0);
  // The list this story was opened from (this visit's, on this phone); none while the server draws it.
  // A pin's story gets its place's list a moment after it opens (Panes.tsx): subscribed.
  const queue = useSyncExternalStore(subscribeQueue, storyQueueText, () => '');
  const near = useMemo(() => neighbours(parseQueue(queue), recordId), [queue, recordId]);
  const stageEl = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const count = parts.length;

  useEffect(() => {
    if (mode === 'page') forgetCameFromMap();
  }, [mode]);

  // A new work starts at its first part, with the focus on the story.
  const [shownFor, setShownFor] = useState(recordId);
  if (shownFor !== recordId) {
    setShownFor(recordId);
    setIndex(0);
  }
  useLayoutEffect(() => {
    root.current?.focus({ preventScroll: true });
    lastShown = recordId;
    // The work a swipe asked for has arrived.
    if (storyGoingTo() === recordId) setStoryGoingTo(null);
  }, [recordId]);

  // A part that fits leaves every movement to the story (swipe down closes, up opens the page); a
  // part longer than the screen scrolls by itself, and then only sideways swipes are the story's
  // (globals.css: `touch-action` by `data-scrolls`). Measured again as its content settles.
  useLayoutEffect(() => {
    const part = stageEl.current?.querySelector<HTMLElement>('[data-story-part][data-current]');
    if (!part) return;
    const measure = () => part.toggleAttribute('data-scrolls', part.scrollHeight > part.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(part);
    for (const child of part.children) observer.observe(child);
    return () => observer.disconnect();
  }, [index, recordId]);

  // The story owns the screen: the page under it does not scroll, and is out of reach of the
  // keyboard and of screen readers while the story is open (a modal dialog). In the layout phase:
  // passive effects wait for the story's fade-in to end, and until then a press went through the
  // transition's pictures to the card under the story.
  useLayoutEffect(() => {
    if (mode !== 'overlay' || !root.current) return;
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = 'hidden';
    const open = shutAround(root.current);
    return () => {
      html.style.overflow = before;
      open();
      // Closed, not replaced by the next work of the list: the focus goes back to the card of the
      // work last shown, else to what opened the story (a dialog's rule; X3 check: it went to <body>).
      requestAnimationFrame(() => {
        if (document.querySelector('[data-testid="story-view"]')) return;
        focusAfterStory(lastShown)?.focus({ preventScroll: true });
      });
    };
  }, [mode]);

  const close = useCallback(() => {
    setStoryGoingTo(null);
    // Opened from the map in this visit: Back returns to where it was (the list, its scroll).
    if (mode === 'overlay' && cameFromMap()) router.back();
    else router.push(mapPath, { scroll: false });
  }, [router, mapPath, mode]);

  // The same history entry (replace): Back from any work of the list goes back to the list.
  const toWork = useCallback((which: 'prev' | 'next') => void walk(which, recordId, router), [recordId, router]);

  const step = useCallback(
    (dir: 'prev' | 'next') => {
      const next = stepStory(index, count, dir, { prev: Boolean(near.prev), next: Boolean(near.next) });
      if ('part' in next) setIndex(next.part);
      else if ('work' in next) toWork(next.work);
    },
    [index, count, near, toWork],
  );

  const openPage = useCallback(() => router.push(pagePath), [router, pagePath]);

  // Keys: ← → for the parts, Esc closes (a dialog's own key).
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if ((event.target as Element).closest('input, textarea, select, dialog')) return;
    if (event.key === 'ArrowRight') step('next');
    else if (event.key === 'ArrowLeft') step('prev');
    else if (event.key === 'Escape') close();
    else return;
    event.preventDefault();
  };

  /* ───────────── taps and swipes on the part ───────────── */

  const swallow = useRef(false);

  // A finger lifted over this story (installFinger above reads it on the document).
  const onPointerUp = (event: PointerEvent, g: Gesture) => {
    const part = stageEl.current?.querySelector<HTMLElement>('[data-story-part][data-current]');
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    let swipe = storySwipe(dx, dy);
    // A part that scrolls keeps its vertical movement for itself.
    if (part && (swipe === 'close' ? part.scrollTop > 0 : swipe === 'page' ? part.scrollTop + part.clientHeight < part.scrollHeight - 1 : false)) swipe = null;
    if (!swipe) {
      // A tap made on the transition's pictures: no click reaches the stage, so it is read here.
      const box = stageEl.current?.getBoundingClientRect();
      if (g.outside && box && Math.abs(dx) < 10 && Math.abs(dy) < 10) {
        swallow.current = true;
        window.setTimeout(() => (swallow.current = false), 0);
        step(tapZone(event.clientX - box.left, box.width));
      }
      return;
    }
    swallow.current = true;
    window.setTimeout(() => (swallow.current = false), 0);
    if (swipe === 'nextWork' || swipe === 'prevWork') toWork(swipe === 'nextWork' ? 'next' : 'prev');
    else if (swipe === 'close') close();
    else openPage();
  };

  const upRef = useRef(onPointerUp);
  useLayoutEffect(() => {
    upRef.current = onPointerUp;
  });

  // In the layout phase: React runs a new story's passive effects only once its view transition has
  // ended, and a swipe made during it found nobody to take it.
  useLayoutEffect(() => {
    installFinger();
    lastRouter = router;
    const mine = { stage: () => stageEl.current, up: (event: PointerEvent, g: Gesture) => upRef.current(event, g) };
    live = mine;
    return () => {
      if (live === mine) live = null;
    };
  }, [router]);

  // A part that scrolls: the browser takes vertical movement (pointercancel above), so a pull past
  // its top or a push past its foot is read from the touch events, which go on regardless.
  const edge = useRef<{ x: number; y: number; scrollTop: number; atTop: boolean; atBottom: boolean } | null>(null);

  const onTouchStart = (event: React.TouchEvent) => {
    edge.current = null;
    const part = stageEl.current?.querySelector<HTMLElement>('[data-story-part][data-current]');
    if (event.touches.length !== 1 || !part?.hasAttribute('data-scrolls')) return;
    const touch = event.touches[0];
    edge.current = {
      x: touch.clientX,
      y: touch.clientY,
      scrollTop: part.scrollTop,
      atTop: part.scrollTop <= 0,
      atBottom: part.scrollTop + part.clientHeight >= part.scrollHeight - 1,
    };
  };

  const onTouchEnd = (event: React.TouchEvent) => {
    const g = edge.current;
    edge.current = null;
    // Taken already as a pointer swipe (the browser did not take the movement), or a second finger.
    if (!g || swallow.current || event.touches.length > 0) return;
    const part = stageEl.current?.querySelector<HTMLElement>('[data-story-part][data-current]');
    const touch = event.changedTouches[0];
    if (!part || !touch) return;
    const swipe = edgeSwipe(touch.clientX - g.x, touch.clientY - g.y, { atTop: g.atTop, atBottom: g.atBottom, scrolled: Math.abs(part.scrollTop - g.scrollTop) > 1 });
    if (swipe === 'close') close();
    else if (swipe === 'page') openPage();
  };

  const onClick = (event: React.MouseEvent) => {
    if (swallow.current) {
      event.preventDefault();
      return;
    }
    const target = event.target as Element;
    if (target.closest(OWN_TAP)) return;
    const box = stageEl.current?.getBoundingClientRect();
    if (!box) return;
    step(tapZone(event.clientX - box.left, box.width));
  };

  const last = index === count - 1;

  return (
    <ViewTransition enter={{ 'story-next': 'dm-story-in-next', 'story-prev': 'dm-story-in-prev', default: 'dm-story-in' }} exit={{ 'story-next': 'dm-story-out-next', 'story-prev': 'dm-story-out-prev', default: 'dm-story-out' }} default="none">
      <div
        ref={root}
        role="dialog"
        aria-modal={mode === 'overlay' || undefined}
        aria-label={label}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={cn('dm-story', mode === 'page' && 'dm-story-page')}
        data-testid="story-view"
        data-record-id={recordId}
        data-part={parts[index]?.key}
        data-index={index}
      >
        <span aria-hidden className="dm-story-bar" style={{ backgroundColor: stageVar(stage) }} />
        <div className="dm-story-top">
          {/* Thin marks, one per part: the current one in the text colour. */}
          <ol className="dm-story-marks" aria-label={t('story.progress.label', { n: index + 1, total: count })} data-testid="story-marks">
            {parts.map((p, i) => (
              <li key={p.key} aria-current={i === index ? "step" : undefined}>
                <span className="sr-only">{p.title}</span>
              </li>
            ))}
          </ol>
          <div className="flex items-center gap-2">
            <p className="num min-w-0 flex-1 text-caption text-muted" aria-hidden>
              {t('story.progress', { n: index + 1, total: count })}
            </p>
            <button type="button" onClick={close} className="pressable tap -mr-2 inline-flex items-center justify-center rounded-full text-fg hover:bg-surface-2" aria-label={t('story.nav.close')} title={t('story.nav.close')} data-testid="story-close">
              <X aria-hidden className="size-5" />
            </button>
          </div>
        </div>

        <div ref={stageEl} className="dm-story-stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={() => (edge.current = null)} onClick={onClick} data-testid="story-stage">
          {parts.map((p, i) => (
            <section
              key={p.key}
              aria-labelledby={`story-part-${p.key}`}
              hidden={i !== index}
              data-story-part={p.key}
              data-current={i === index || undefined}
              className="dm-story-part"
            >
              {p.content}
            </section>
          ))}
        </div>

        <div className="dm-story-foot">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => step('prev')} disabled={index === 0 && !near.prev} className={buttonClass('outline', 'min-h-11 px-3')} data-testid="story-prev">
              <ChevronLeft aria-hidden className="size-5" />
              {index === 0 && near.prev ? t('story.nav.prevWork') : t('story.nav.prev')}
            </button>
            {/* Said, not shown: in Bangla it wrapped onto four lines between the buttons and shrank
                the last part (X3 check); the button's own word ("পরের কাজ") shows it. */}
            <span className="flex-1" aria-hidden />
            <p className="sr-only" aria-live="polite" data-testid="story-last">
              {last ? t('story.nav.last') : null}
            </p>
            <button type="button" onClick={() => step('next')} disabled={last && !near.next} className={buttonClass('outline', 'min-h-11 px-3')} data-testid="story-next">
              {last && near.next ? t('story.nav.nextWork') : t('story.nav.next')}
              <ChevronRight aria-hidden className="size-5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Link href={pagePath} className={buttonClass('primary', 'min-h-11 flex-none px-4 whitespace-nowrap')} data-testid="story-page">
              {t('story.nav.page')}
              <ArrowUpRight aria-hidden className="size-5" />
            </Link>
            {actions}
          </div>
        </div>
      </div>
    </ViewTransition>
  );
}
