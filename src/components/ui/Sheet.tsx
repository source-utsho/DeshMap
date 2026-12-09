'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { cn } from './cn';
import { nextStopAfterDrag, SHEET_STOPS, springPosition, type SheetStop } from './sheet-physics';

export { SHEET_STOPS, type SheetStop };

/** How much of the map the sheet covers once it has settled, in CSS pixels. */
export interface SheetCover {
  /** From the bottom edge on phones (capped at the half stop: a full sheet hides the map anyway). */
  bottom: number;
  /** From the left edge on wide screens, where the sheet is a panel. */
  left: number;
}

export interface SheetProps {
  /** Controlled stop. Leave out (and use defaultStop) to let the sheet keep its own. */
  stop?: SheetStop;
  defaultStop?: SheetStop;
  onStopChange?: (stop: SheetStop) => void;
  /** Called when the sheet settles and when the window changes size, so the map can pad its camera. */
  onCoverChange?: (cover: SheetCover) => void;
  /** Always visible, also at the peek stop: the place name and a one-line summary. */
  header: ReactNode;
  /** Accessible name of the region. */
  label: string;
  /**
   * 'auto' (default) is a sheet on phones and a left panel from 1024px. 'sheet' keeps it a sheet at
   * every width — for a sheet shown inside a frame.
   */
  layout?: 'auto' | 'sheet';
  children: ReactNode;
  className?: string;
}

const WIDE_QUERY = '(min-width: 1024px)';
const DRAG_THRESHOLD = 6;
/** What in the header keeps its own tap (everything else in the header moves the sheet). */
const INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role="button"], [role="link"], [role="radio"], [role="tab"], [role="switch"], [role="checkbox"]';

function translateY(el: HTMLElement): number {
  const transform = getComputedStyle(el).transform;
  return transform && transform !== 'none' ? new DOMMatrixReadOnly(transform).m42 : 0;
}

/**
 * The bottom sheet of docs/DESIGN.md "Layout": three stops (peek, half, full), dragged with
 * momentum, settling on a critically damped spring; the handle is a keyboard slider. From 1024px
 * it is a fixed left panel and none of the dragging applies (the CSS in globals.css decides that,
 * so the first paint is right before any script runs).
 *
 * The resting position of each stop is CSS (`data-stop`). Script only writes an inline transform
 * while a finger is down or the spring is running, and removes it afterwards.
 */
export function Sheet({ stop: controlled, defaultStop = 'peek', onStopChange, onCoverChange, header, label, layout = 'auto', children, className }: SheetProps) {
  const { t } = useI18n();
  const [own, setOwn] = useState<SheetStop>(defaultStop);
  const stop = controlled ?? own;

  const sheet = useRef<HTMLElement>(null);
  const headerEl = useRef<HTMLDivElement>(null);
  const peekProbe = useRef<HTMLSpanElement>(null);
  const halfProbe = useRef<HTMLSpanElement>(null);

  const frame = useRef(0);
  const previousStop = useRef<SheetStop>(stop);
  const releaseVelocity = useRef(0);
  const drag = useRef<{ pointerId: number; startY: number; startTranslate: number; moved: boolean; samples: { t: number; y: number }[] } | null>(null);
  const swallowClick = useRef(false);

  const isWide = useCallback(() => layout === 'auto' && window.matchMedia(WIDE_QUERY).matches, [layout]);

  /** Where each stop rests, as a translateY in pixels, measured from the CSS so safe areas are included. */
  const stopOffsets = useCallback((): Record<SheetStop, number> => {
    const height = sheet.current?.offsetHeight ?? 0;
    const peek = peekProbe.current?.offsetHeight ?? 96;
    const half = halfProbe.current?.offsetHeight ?? height / 2;
    return { peek: Math.max(height - peek, 0), half: Math.max(height - half, 0), full: 0 };
  }, []);

  const reportCover = useCallback(() => {
    const el = sheet.current;
    if (!el || !onCoverChange) return;
    if (isWide()) {
      onCoverChange({ bottom: 0, left: el.offsetWidth });
      return;
    }
    const peek = peekProbe.current?.offsetHeight ?? 96;
    const half = halfProbe.current?.offsetHeight ?? el.offsetHeight / 2;
    onCoverChange({ bottom: stop === 'peek' ? peek : half, left: 0 });
  }, [onCoverChange, stop, isWide]);

  const change = useCallback(
    (next: SheetStop) => {
      if (controlled === undefined) setOwn(next);
      onStopChange?.(next);
    },
    [controlled, onStopChange],
  );

  /** Runs the spring from wherever the sheet is drawn now to the resting place of `target`. */
  const settle = useCallback(
    (target: SheetStop, from: number, velocity: number) => {
      const el = sheet.current;
      if (!el) return;
      cancelAnimationFrame(frame.current);
      const to = stopOffsets()[target];
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced || isWide() || Math.abs(from - to) < 1) {
        el.style.transform = '';
        return;
      }
      const started = performance.now();
      const step = (now: number) => {
        const seconds = (now - started) / 1000;
        const { position, settled } = springPosition(from, to, velocity, seconds);
        if (settled) {
          // Hand the position back to the stylesheet, which also keeps it right through a resize.
          el.style.transform = '';
          return;
        }
        el.style.transform = `translateY(${position}px)`;
        frame.current = requestAnimationFrame(step);
      };
      el.style.transform = `translateY(${from}px)`;
      frame.current = requestAnimationFrame(step);
    },
    [stopOffsets, isWide],
  );

  // A change of stop (drag release, keyboard, or the parent) animates from the previous resting
  // place — or from under the finger, if an inline transform is still there.
  useLayoutEffect(() => {
    const el = sheet.current;
    const previous = previousStop.current;
    previousStop.current = stop;
    if (!el || previous === stop) return;
    const from = el.style.transform ? translateY(el) : stopOffsets()[previous];
    settle(stop, from, releaseVelocity.current);
    releaseVelocity.current = 0;
  }, [stop, settle, stopOffsets]);

  useEffect(() => {
    reportCover();
    window.addEventListener('resize', reportCover);
    return () => window.removeEventListener('resize', reportCover);
  }, [reportCover]);

  // The half stop limits the body to what is on screen; that needs the header's real height.
  useEffect(() => {
    const el = sheet.current;
    const head = headerEl.current;
    if (!el || !head) return;
    const apply = () => el.style.setProperty('--sheet-header-height', `${head.offsetHeight}px`);
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(head);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  /* ───────────── dragging ───────────── */

  /** The parts of a pointer event the drag uses; React's and the DOM's both have them. */
  type Pointer = { pointerId: number; clientY: number; timeStamp: number };

  const onPointerMove = (event: Pointer) => {
    const state = drag.current;
    const el = sheet.current;
    if (!state || !el || event.pointerId !== state.pointerId) return;
    const dy = event.clientY - state.startY;
    if (!state.moved) {
      if (Math.abs(dy) < DRAG_THRESHOLD) return;
      state.moved = true;
      // From here on the gesture is a drag even if it began on a button. Capturing only now (not on
      // pointerdown) keeps a plain tap on a button in the header a click on that button.
      try {
        el.setPointerCapture(event.pointerId);
      } catch {
        // The pointer is already gone; the window listeners still see the rest of the gesture.
      }
    }
    const { peek } = stopOffsets();
    let y = state.startTranslate + dy;
    // Past either end the sheet follows at a third of the speed, so the ends feel like ends.
    if (y < 0) y = y / 3;
    else if (y > peek) y = peek + (y - peek) / 3;
    el.style.transform = `translateY(${y}px)`;
    state.samples.push({ t: event.timeStamp, y: event.clientY });
    if (state.samples.length > 6) state.samples.shift();
  };

  const endDrag = (event: Pointer) => {
    const state = drag.current;
    const el = sheet.current;
    if (!state || event.pointerId !== state.pointerId) return;
    drag.current = null;
    if (!el || !state.moved) return;
    swallowClick.current = true;
    // The click that follows a drag must not follow a link or toggle the handle.
    setTimeout(() => (swallowClick.current = false), 0);

    const first = state.samples[0];
    const last = state.samples[state.samples.length - 1];
    const elapsed = last.t - first.t;
    // Pixels per second, positive downwards; a finger that rested before lifting has no momentum.
    const velocity = elapsed > 0 && event.timeStamp - last.t < 80 ? ((last.y - first.y) / elapsed) * 1000 : 0;

    const position = translateY(el);
    const next = nextStopAfterDrag(position, velocity, stopOffsets(), stop);
    if (next === stop) {
      settle(next, position, velocity);
    } else {
      releaseVelocity.current = velocity;
      change(next);
    }
  };

  // The window listeners below outlive a render; they call whatever these are now.
  const latestDrag = useRef({ move: onPointerMove, end: endDrag });
  useEffect(() => {
    latestDrag.current = { move: onPointerMove, end: endDrag };
  });
  const stopListening = useRef<(() => void) | null>(null);
  useEffect(() => () => stopListening.current?.(), []);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (isWide() || event.button > 0 || drag.current) return;
    const el = sheet.current;
    if (!el) return;
    cancelAnimationFrame(frame.current);
    drag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startTranslate: translateY(el),
      moved: false,
      samples: [{ t: event.timeStamp, y: event.clientY }],
    };
    // The rest of the gesture is followed on the window: a fast first move can leave the sheet
    // before the drag has begun (and a mouse, unlike a finger, is not captured by what it pressed).
    stopListening.current?.();
    const move = (e: globalThis.PointerEvent) => latestDrag.current.move(e);
    const end = (e: globalThis.PointerEvent) => {
      latestDrag.current.end(e);
      if (!drag.current) stopListening.current?.();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    stopListening.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      stopListening.current = null;
    };
  };

  const onClickCapture = (event: React.MouseEvent) => {
    if (swallowClick.current) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  /* ───────────── keyboard and tap on the handle ───────────── */

  const index = SHEET_STOPS.indexOf(stop);

  const onHandleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    let next: SheetStop | null = null;
    switch (event.key) {
      case 'ArrowUp':
      case 'ArrowRight':
      case 'PageUp':
        next = SHEET_STOPS[Math.min(index + 1, SHEET_STOPS.length - 1)];
        break;
      case 'ArrowDown':
      case 'ArrowLeft':
      case 'PageDown':
        next = SHEET_STOPS[Math.max(index - 1, 0)];
        break;
      case 'Home':
        next = 'peek';
        break;
      case 'End':
        next = 'full';
        break;
      case 'Enter':
      case ' ':
        next = SHEET_STOPS[(index + 1) % SHEET_STOPS.length];
        break;
      default:
        return;
    }
    event.preventDefault();
    if (next !== stop) change(next);
  };

  // A tap on the handle, or anywhere in the header that is not a control of its own, moves the
  // sheet on to the next stop: the whole header is the target, not only the thin handle.
  const onHeaderClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (isWide()) return;
    const target = event.target as Element;
    if (target.closest(INTERACTIVE)) return;
    change(SHEET_STOPS[(index + 1) % SHEET_STOPS.length]);
  };

  const dragHandlers = { onPointerDown };

  return (
    <section ref={sheet} aria-label={label} data-stop={stop} data-layout={layout} data-testid="sheet" data-map-overlay className={cn('dm-sheet', className)} onClickCapture={onClickCapture}>
      <span ref={peekProbe} aria-hidden className="pointer-events-none invisible absolute top-0 left-0 w-0" style={{ height: 'var(--sheet-peek)' }} />
      <span ref={halfProbe} aria-hidden className="pointer-events-none invisible absolute top-0 left-0 w-0" style={{ height: 'var(--sheet-half)' }} />
      {/* The handle is the keyboard's way to move the sheet; a pointer has the whole header (onHeaderClick). */}
      <div ref={headerEl} className="dm-sheet-header" onClick={onHeaderClick} {...dragHandlers}>
        <div
          role="slider"
          tabIndex={0}
          aria-label={t('common.sheet.handle')}
          aria-orientation="vertical"
          aria-valuemin={0}
          aria-valuemax={SHEET_STOPS.length - 1}
          aria-valuenow={index}
          aria-valuetext={t(`common.sheet.stop.${stop}`)}
          data-testid="sheet-handle"
          className="dm-sheet-handle"
          onKeyDown={onHandleKeyDown}
        />
        {header}
      </div>
      <div className="dm-sheet-body" {...(stop === 'full' ? {} : dragHandlers)}>
        {children}
      </div>
    </section>
  );
}
