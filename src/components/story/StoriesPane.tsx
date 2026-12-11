'use client';

// The stories pane (docs/DESIGN.md "Stories"): the feed of the place on the map, the same sections
// in the same order as the sheet, as tall cards (two per row from 600 px). A tap opens that work's
// story over the panes; the list it was opened from is what "next work" walks through. The first
// view is one request (/api/stories, getPlaceFeed); more of a section comes from /api/feed.

import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button, buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { feedUrl } from '@/lib/data/feed-url';
import type { FeedSection, Page, PlaceFeed, WorkCardData } from '@/lib/data/types';
import { formatCount, formatFiscalYear } from '@/lib/format';
import { placeName, type Lang, type Translator } from '@/lib/i18n';
import { filterQuery } from '@/lib/map/home-link';
import type { HomeView } from '@/lib/map/home-view';
import { StoryCard } from './StoryCard';

export interface StoriesPaneProps {
  view: HomeView;
  /** The pane is the one showing (it stays mounted, with its scroll, when it is not). */
  active: boolean;
  onOpen: (recordId: string, queue: readonly string[]) => void;
  onClose: () => void;
}

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; feed: PlaceFeed };

/** More of a section per tap: a phone screen holds three tall cards. */
const MORE = 12;

function storiesUrl(view: HomeView): string {
  const params = new URLSearchParams(filterQuery(view.filters));
  if (view.place) params.set('place', view.place.placeId);
  const q = params.toString();
  return q ? `/api/stories?${q}` : '/api/stories';
}

function sectionTitle(section: FeedSection, t: Translator, lang: Lang): string {
  if (section.key === 'also_parent' || section.key === 'also_district') {
    return section.place ? t('feed.section.coarser', { place: placeName(section.place, lang, 'of') }) : t('feed.section.works');
  }
  return t(`feed.section.${section.key}`);
}

export function StoriesPane({ view, active, onOpen, onClose }: StoriesPaneProps) {
  const { lang, t } = useI18n();
  const url = storiesUrl(view);
  const [attempt, setAttempt] = useState(0);
  const key = `${url}#${attempt}`;
  // What came back, for which request: anything older reads as loading (no state reset in an effect).
  const [fetched, setFetched] = useState<{ key: string; state: State } | null>(null);
  const state: State = fetched?.key === key ? fetched.state : { status: 'loading' };
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const abort = new AbortController();
    fetch(url, { signal: abort.signal, headers: { accept: 'application/json' } })
      .then((res) => (res.ok ? (res.json() as Promise<PlaceFeed>) : Promise.reject(new Error(String(res.status)))))
      .then(
        (feed) => {
          setFetched({ key, state: { status: 'ready', feed } });
          scroller.current?.scrollTo({ top: 0 });
        },
        () => {
          if (!abort.signal.aborted) setFetched({ key, state: { status: 'error' } });
        },
      );
    return () => abort.abort();
  }, [url, key]);

  // More cards of a section, appended in place (for this list only: another place starts afresh).
  type Extra = Record<string, { items: WorkCardData[]; cursor: string | null; busy: boolean; failed: boolean }>;
  const [extraFor, setExtraFor] = useState<{ url: string; extra: Extra }>({ url, extra: {} });
  const extra = useMemo(() => (extraFor.url === url ? extraFor.extra : {}), [extraFor, url]);
  const setExtra = useCallback((change: (e: Extra) => Extra) => setExtraFor((x) => ({ url, extra: change(x.url === url ? x.extra : {}) })), [url]);

  const more = useCallback(
    async (section: FeedSection, placeId: string, filters: PlaceFeed['filters']) => {
      const have = extra[section.key];
      const cursor = have ? have.cursor : section.nextCursor;
      if (!cursor) return;
      setExtra((e) => ({ ...e, [section.key]: { items: have?.items ?? [], cursor, busy: true, failed: false } }));
      try {
        const res = await fetch(feedUrl({ kind: 'place', placeId, section: section.key, filters }, cursor, MORE));
        if (!res.ok) throw new Error(String(res.status));
        const page = (await res.json()) as Page<WorkCardData>;
        setExtra((e) => ({ ...e, [section.key]: { items: [...(e[section.key]?.items ?? []), ...page.items], cursor: page.nextCursor, busy: false, failed: false } }));
      } catch {
        setExtra((e) => ({ ...e, [section.key]: { items: e[section.key]?.items ?? [], cursor, busy: false, failed: true } }));
      }
    },
    [extra, setExtra],
  );

  const feed = state.status === 'ready' ? state.feed : null;
  const sections = feed
    ? feed.sections.map((s) => {
        const x = extra[s.key];
        return { section: s, items: x ? [...s.items, ...x.items] : s.items, cursor: x ? x.cursor : s.nextCursor, busy: x?.busy ?? false, failed: x?.failed ?? false };
      })
    : [];
  // Every card in the order shown: what "next work" walks through.
  const queue = sections.flatMap((s) => s.items.map((w) => w.recordId));
  const open = (recordId: string) => onOpen(recordId, queue);

  const heading = view.place ? t('story.pane.heading.place', { place: placeName(view.place, lang, 'in') }) : t('story.pane.heading.country');

  return (
    <div ref={scroller} className="dm-pane-scroll" data-testid="stories-pane" data-active={active || undefined} data-status={state.status}>
      <header className="mx-auto flex max-w-[60rem] items-start gap-2 px-4 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pb-2">
        <button type="button" onClick={onClose} className="pressable tap -ml-2 inline-flex flex-none items-center justify-center rounded-full text-fg hover:bg-surface-2" aria-label={t('story.pane.back')} title={t('story.pane.back')} data-testid="stories-back">
          <ArrowLeft aria-hidden className="size-5" />
        </button>
        <div className="min-w-0 flex-1 pt-1.5">
          <h2 className="text-page font-bold text-fg" data-testid="stories-heading">
            {heading}
          </h2>
          <p className="mt-1 text-small text-muted">{t('story.pane.intro')}</p>
        </div>
      </header>

      <div className="mx-auto flex max-w-[60rem] flex-col gap-7 px-4 pt-3 pb-6">
        {state.status === 'loading' && (
          <div aria-busy="true" aria-label={t('story.pane.loading')} className="dm-story-grid">
            {[0, 1, 2].map((i) => (
              <div key={i} aria-hidden className="flex min-h-[13.5rem] flex-col gap-3 rounded-card border border-line bg-surface p-4">
                <div className="flex justify-between">
                  <Skeleton className="size-9 rounded-full" />
                  <Skeleton className="h-7 w-28 rounded-full" />
                </div>
                <Skeleton className="h-6 w-11/12" />
                <Skeleton className="h-6 w-7/12" />
                <Skeleton className="mt-auto h-7 w-32" />
              </div>
            ))}
          </div>
        )}

        {state.status === 'error' && (
          <EmptyState
            title={t('story.pane.error')}
            action={
              <Button variant="outline" onClick={() => setAttempt((n) => n + 1)} data-testid="stories-retry">
                {t('story.pane.retry')}
              </Button>
            }
          />
        )}

        {feed && queue.length === 0 && <EmptyState title={t('story.pane.empty')} />}

        {feed &&
          sections
            .filter((s) => s.items.length > 0)
            .map(({ section, items, cursor, busy, failed }) => {
              const id = `stories-${section.key}`;
              return (
                <section key={section.key} aria-labelledby={id} data-section={section.key} className="flex flex-col gap-3">
                  <h2 id={id} className="flex flex-wrap items-baseline gap-x-2 text-title font-semibold text-fg">
                    <span>{sectionTitle(section, t, lang)}</span>
                    {section.total !== null && section.total > 0 && (
                      <span className="num text-small font-normal text-muted">
                        {formatCount(section.total, lang)}
                        {section.totalCapped && '+'}
                      </span>
                    )}
                  </h2>
                  {section.key === 'planned_this_year' && <p className="-mt-2 text-small text-muted">{t('feed.note.planned_this_year', { year: formatFiscalYear(feed.fiscalYear, lang) })}</p>}
                  <ul className="dm-story-grid">
                    {items.map((work) => (
                      <li key={work.recordId}>
                        <StoryCard work={work} lang={lang} onOpen={open} />
                      </li>
                    ))}
                  </ul>
                  {cursor && (
                    <button
                      type="button"
                      onClick={() => void more(section, feed.place.placeId, feed.filters)}
                      disabled={busy}
                      className={buttonClass('outline', 'self-center')}
                      data-testid="stories-more"
                    >
                      {failed ? t('story.pane.retry') : t('story.pane.more')}
                    </button>
                  )}
                </section>
              );
            })}
      </div>
    </div>
  );
}
