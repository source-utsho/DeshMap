'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { WorkCardSkeleton } from '@/components/ui/Skeleton';
import { WorkCard } from '@/components/work/WorkCard';
import { feedUrl, FEED_PAGE_DEFAULT, type FeedSource } from '@/lib/data/feed-url';
import type { Page, WorkCardData } from '@/lib/data/types';

export interface WorkListProps {
  /** What the list is: a place's feed section, a firm's works, an office's works. */
  source: FeedSource;
  /** The first page, rendered on the server. */
  initial: WorkCardData[];
  /** Where the second page starts; null when the first page is all there is. */
  nextCursor: string | null;
  pageSize?: number;
  /** h3 under a section heading (default), h2 when the list is the page's main list. */
  headingLevel?: 'h2' | 'h3';
  /** Load the next page when the end comes into view (default), or only on "Show more". */
  auto?: boolean;
  className?: string;
}

type Status = 'idle' | 'loading' | 'error';

/**
 * Pages filtered with a rare filter can come back empty with a cursor to go on (the server reads a
 * bounded number of rows per request). The list goes on by itself this many times, then asks.
 */
const AUTO_EMPTY_PAGES = 4;

/**
 * A list of work cards that grows as it is scrolled (docs/SPEC.md §2 "Infinite scroll;
 * server-rendered first page"). The next page comes from /api/feed when the end of the list comes
 * within a screen of view; "Show more" does the same for keyboards, screen readers and when the
 * automatic loading has paused. Skeletons stand where the next cards will be.
 */
export function WorkList({ source, initial, nextCursor, pageSize = FEED_PAGE_DEFAULT, headingLevel = 'h3', auto = true, className }: WorkListProps) {
  const { lang, t } = useI18n();
  const [items, setItems] = useState(initial);
  const [cursor, setCursor] = useState(nextCursor);
  const [status, setStatus] = useState<Status>('idle');
  const [emptyRun, setEmptyRun] = useState(0);
  const [ended, setEnded] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  // The last card when "show more" or "try again" had focus as its page was asked for (handFocus, below).
  const focusFrom = useRef<Element | false | null | undefined>(null);
  const inFlight = useRef<AbortController | null>(null);
  const sourceKey = JSON.stringify(source);

  // A new source (another place, other filters) or a new first page from the server starts the list
  // again. Adjusted while rendering, the way React recommends for state that follows a prop.
  const [shown, setShown] = useState({ sourceKey, initial, nextCursor });
  if (shown.sourceKey !== sourceKey || shown.initial !== initial || shown.nextCursor !== nextCursor) {
    setShown({ sourceKey, initial, nextCursor });
    setItems(initial);
    setCursor(nextCursor);
    setStatus('idle');
    setEmptyRun(0);
    setEnded(false);
  }
  // A page that arrives for the old source after the change is dropped.
  const currentKey = useRef(sourceKey);
  useEffect(() => {
    currentKey.current = sourceKey;
    return () => inFlight.current?.abort();
  }, [sourceKey]);

  // The pages loaded beyond the first are kept for this visit, so Back to the list finds the card
  // it left from (review round 1, 9 Dec 2026). Only while the first page is still the same.
  // (read after hydration, so the server's first page matches; its code loads after the page)
  useEffect(() => {
    let live = true;
    void import('./kept-pages').then(({ readKeptPages }) => {
      const kept = live ? readKeptPages(sourceKey, initial) : null;
      if (kept) {
        setItems(kept.items);
        setCursor(kept.cursor);
      }
    });
    return () => {
      live = false;
    };
  }, [sourceKey, initial]);
  useEffect(() => {
    if (items.length > initial.length) void import('./kept-pages').then(({ keepPages }) => keepPages(sourceKey, { items, cursor }));
  }, [sourceKey, items, cursor, initial.length]);

  const loadMore = useCallback(async () => {
    if (!cursor || inFlight.current) return;
    const controller = new AbortController();
    inFlight.current = controller;
    // (focus in the list's box but not on a card: "show more" or "try again")
    const ul = list.current!;
    focusFrom.current = ul.parentElement!.contains(document.activeElement) && !ul.contains(document.activeElement) && ul.lastElementChild;
    setStatus('loading');
    try {
      const response = await fetch(feedUrl(JSON.parse(sourceKey) as FeedSource, cursor, pageSize), {
        signal: controller.signal,
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`feed ${response.status}`);
      const page = (await response.json()) as Page<WorkCardData>;
      if (currentKey.current !== sourceKey) return;
      setItems((prev) => {
        const seen = new Set(prev.map((w) => w.workId));
        return [...prev, ...page.items.filter((w) => !seen.has(w.workId))];
      });
      setCursor(page.nextCursor);
      setEnded(page.ended === true);
      setEmptyRun((n) => (page.items.length === 0 ? n + 1 : 0));
      setStatus('idle');
    } catch (error) {
      if (controller.signal.aborted) return;
      console.warn('feed', error);
      setStatus('error');
    } finally {
      if (inFlight.current === controller) inFlight.current = null;
    }
  }, [cursor, pageSize, sourceKey]);

  // "Show more" goes when the list ends or a page fails, and focus with it went to <body> (review
  // round 5); so does "try again" while its page loads (round 6). Focus moves to the first new
  // card, or to "try again" (handFocus; loaded on demand, the map route has no room for it).
  useEffect(() => {
    const last = focusFrom.current;
    if (!last || status === 'loading') return;
    focusFrom.current = null;
    if (document.activeElement === document.body) void import('./kept-pages').then((m) => m.handFocus(last));
  }, [cursor, status]);

  const paused = emptyRun >= AUTO_EMPTY_PAGES;
  useEffect(() => {
    const el = sentinel.current;
    if (!auto || !el || !cursor || status !== 'idle' || paused) return;
    // A screen ahead, so the next cards are there before the thumb gets to them.
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && void loadMore(), { rootMargin: '0px 0px 600px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [auto, cursor, status, paused, loadMore, items.length]);

  return (
    <div className={cn('flex flex-col gap-3', className)} data-testid="work-list" aria-busy={status === 'loading' || undefined}>
      <ul ref={list} className="flex flex-col gap-3">
        {items.map((work) => (
          <li key={work.workId}>
            <WorkCard work={work} lang={lang} headingLevel={headingLevel} feedPlaceId={source.kind === 'place' ? source.placeId : undefined} />
          </li>
        ))}
      </ul>

      {status === 'loading' && (
        <div className="flex flex-col gap-3" role="status">
          <span className="sr-only">{t('feed.loading')}</span>
          <WorkCardSkeleton />
          <WorkCardSkeleton />
        </div>
      )}

      {status === 'error' && (
        <div role="alert" className="flex flex-col items-start gap-2 rounded-card border border-dashed border-line px-4 py-3">
          <p className="text-small text-muted">{t('feed.error')}</p>
          <Button variant="outline" onClick={() => void loadMore()}>
            {t('common.action.retry')}
          </Button>
        </div>
      )}

      {ended && !cursor && (
        <p className="text-small text-muted" data-testid="work-list-ended">
          {t('feed.ended')}
        </p>
      )}

      {/* Kept while the page loads (aria-disabled, not disabled): tabbing to it scrolls it into view and
          starts the next page, and a focused button taken away left focus on <body> (review round 4). */}
      {cursor && status !== 'error' && (
        <div ref={sentinel} className="flex justify-center">
          <Button
            variant="soft"
            aria-disabled={status !== 'idle'}
            onClick={() => void loadMore()}
            data-testid="work-list-more"
          >
            {t('feed.more')}
          </Button>
        </div>
      )}
    </div>
  );
}
