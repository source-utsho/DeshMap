'use client';

// Shows a story one part at a time (docs/DESIGN.md "Stories"). No timer: a story never moves on by
// itself. Tap the right two thirds for the next part, the left third for the previous one; past the
// last part the next work of the list it was opened from (src/components/story/queue.ts). A
// sideways swipe changes the work, a swipe down closes, a swipe up (or "পুরো পাতা", always shown)
// opens the work's page. The same moves have visible 44 px buttons and keys (← →, Esc).

import { ArrowUpRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { addTransitionType, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, ViewTransition, type ReactNode } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { stageVar } from '@/lib/design/tokens';
import type { StageKey } from '@/lib/i18n';
import { cameFromMap, forgetCameFromMap, parseQueue, storyQueueText } from './queue';
import { neighbours, stepStory, storyPath, storySwipe, tapZone } from './story-nav';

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

const noSubscription = () => () => {};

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
  const queue = useSyncExternalStore(noSubscription, storyQueueText, () => '');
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
  // keyboard and of screen readers while the story is open (a modal dialog).
  useEffect(() => {
    if (mode !== 'overlay' || !root.current) return;
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = 'hidden';
    const open = shutAround(root.current);
    return () => {
      html.style.overflow = before;
      open();
    };
  }, [mode]);

  const close = useCallback(() => {
    // Opened from the map in this visit: Back returns to where it was (the list, its scroll).
    if (mode === 'overlay' && cameFromMap()) router.back();
    else router.push(mapPath, { scroll: false });
  }, [router, mapPath, mode]);

  const toWork = useCallback(
    (which: 'prev' | 'next') => {
      const id = near[which];
      if (!id) return;
      // The same history entry: Back from any work of the list goes back to the list.
      startTransition(() => {
        addTransitionType(which === 'next' ? 'story-next' : 'story-prev');
        router.replace(storyPath(id), { scroll: false });
      });
    },
    [near, router],
  );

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

  const gesture = useRef<{ id: number; x: number; y: number } | null>(null);
  const swallow = useRef(false);

  const onPointerDown = (event: React.PointerEvent) => {
    if (!event.isPrimary || event.button > 0) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const onPointerUp = (event: React.PointerEvent) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || g.id !== event.pointerId) return;
    const part = stageEl.current?.querySelector<HTMLElement>('[data-story-part][data-current]');
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    let swipe = storySwipe(dx, dy);
    // A part that scrolls keeps its vertical movement for itself.
    if (part && (swipe === 'close' ? part.scrollTop > 0 : swipe === 'page' ? part.scrollTop + part.clientHeight < part.scrollHeight - 1 : false)) swipe = null;
    if (!swipe) return;
    swallow.current = true;
    window.setTimeout(() => (swallow.current = false), 0);
    if (swipe === 'nextWork' || swipe === 'prevWork') toWork(swipe === 'nextWork' ? 'next' : 'prev');
    else if (swipe === 'close') close();
    else openPage();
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

        <div ref={stageEl} className="dm-story-stage" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => (gesture.current = null)} onClick={onClick} data-testid="story-stage">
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
            <p className="min-w-0 flex-1 text-center text-caption text-muted" aria-live="polite">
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
