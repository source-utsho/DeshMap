'use client';

// The body of the search overlay: recent searches before anything is typed, instant results while
// typing. Loaded only when the overlay is first wanted (SearchOverlay.tsx), so the map's own
// JavaScript stays small. The input stays in the overlay; this panel is its listbox
// (WAI-ARIA combobox: the input keeps focus, the active option is aria-activedescendant).

import { ArrowRight, History, Search, Building2, HardHat, MapPin, FileText, WifiOff, X, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { Skeleton } from '@/components/ui/Skeleton';
import { workHeadline } from '@/components/work/WorkCard';
import { placeName, type Lang } from '@/lib/i18n';
import type { Translator } from '@/lib/i18n/core';
import { firmPath, officePath, placePath, workPath } from '@/lib/ids';
import type { RecentEntry, RecentKind } from '@/lib/search/recent';
import type { SearchResponse } from '@/lib/search/types';
import { intentText, placeLine } from '@/lib/search/words';
import { ExactRow, FirmRow, IntentRow, OfficeRow, PlaceRow, Row, WorkRow } from './rows';
import { searchable, useInstantSearch } from './useInstantSearch';
import { recentStore, useRecent } from './useRecent';

export interface PanelHandle {
  /** Moves the active option (or, before any results, into the recent searches). False when there is nowhere to go. */
  move(delta: 1 | -1): boolean;
  /** Opens the active option. False when none is active. */
  enter(): boolean;
  /** Where Enter goes with no option active, when the results say: the work a tender number names. */
  direct(): string | null;
  /** Keeps a searched query in the recent searches. */
  remember(q: string): void;
}

export type Pick = { kind: RecentKind; href: string; label: string; detail?: string };

export interface SearchPanelProps {
  query: string;
  listboxId: string;
  handle: Ref<PanelHandle>;
  onActiveChange: (id: string | null) => void;
  /** Go to a result (the overlay decides how: it may replace its own history entry). */
  onNavigate: (href: string, pick?: Pick, place?: { placeId: string; slug: string }) => void;
  /** Put this text in the box (a recent search, an example). */
  onUseQuery: (q: string) => void;
  onFocusInput: () => void;
}

interface Option {
  id: string;
  href: string;
  group: string;
  pick?: Pick;
  place?: { placeId: string; slug: string };
  body: ReactNode;
}

const GROUP_HEADING = 'px-4 pt-4 pb-1.5 text-caption font-semibold text-muted';

/** The results as options, in the order shown: the named work, the shortcut, places, works, firms, offices. */
function buildOptions(data: SearchResponse, lang: Lang, t: Translator, prefix: string): { groups: { key: string; label: string | null; options: Option[] }[]; count: number } {
  const words = data.words;
  const groups: { key: string; label: string | null; options: Option[] }[] = [];
  let n = 0;
  const id = () => `${prefix}-${n++}`;
  const top: Option[] = [];
  if (data.exact) {
    const w = data.exact.work;
    top.push({ id: id(), group: 'top', href: workPath(w.recordId), pick: { kind: 'work', href: workPath(w.recordId), label: workHeadline(w, lang), detail: w.recordId }, body: <ExactRow exact={data.exact} lang={lang} t={t} /> });
  }
  if (data.intent) top.push({ id: id(), group: 'top', href: data.intent.href, body: <IntentRow intent={data.intent} lang={lang} t={t} />, pick: { kind: 'place', href: data.intent.href, label: intentText(data.intent, lang, t) } });
  if (top.length) groups.push({ key: 'top', label: null, options: top });
  const places = [...data.places, ...(data.places.length ? [] : data.suggestions)];
  if (places.length) {
    groups.push({
      key: 'place',
      label: data.places.length ? t('search.group.place') : t('search.suggest'),
      options: places.map((p) => ({
        id: id(),
        group: 'place',
        href: placePath(p),
        place: { placeId: p.placeId, slug: p.slug },
        pick: { kind: 'place', href: placePath(p), label: placeName(p, lang), detail: placeLine(p, lang, t) || undefined },
        body: <PlaceRow place={p} words={words} lang={lang} t={t} />,
      })),
    });
  }
  if (data.works.length) {
    groups.push({
      key: 'work',
      label: t('search.group.work'),
      options: data.works.map((w) => ({ id: id(), group: 'work', href: workPath(w.recordId), pick: { kind: 'work', href: workPath(w.recordId), label: workHeadline(w, lang) }, body: <WorkRow work={w} words={words} lang={lang} /> })),
    });
  }
  if (data.firms.length) {
    groups.push({ key: 'firm', label: t('search.group.firm'), options: data.firms.map((f) => ({ id: id(), group: 'firm', href: firmPath(f.id), pick: { kind: 'firm', href: firmPath(f.id), label: f.name }, body: <FirmRow firm={f} words={words} lang={lang} t={t} /> })) });
  }
  if (data.offices.length) {
    groups.push({ key: 'office', label: t('search.group.office'), options: data.offices.map((o) => ({ id: id(), group: 'office', href: officePath(o.id), pick: { kind: 'office', href: officePath(o.id), label: o.name }, body: <OfficeRow office={o} words={words} lang={lang} t={t} /> })) });
  }
  const count = n;
  if (count > 0 && data.q) {
    groups.push({ key: 'all', label: null, options: [{ id: id(), group: 'all', href: `/search?q=${encodeURIComponent(data.q)}`, body: <Row icon={Search} title={t('search.seeAll', { q: data.q })} trailing={<ArrowRight aria-hidden className="size-4" />} /> }] });
  }
  return { groups, count };
}

function plainClick(e: MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

const RECENT_ICONS: Record<RecentKind | 'query', LucideIcon> = { query: History, place: MapPin, work: FileText, firm: HardHat, office: Building2 };

export default function SearchPanel({ query, listboxId, handle, onActiveChange, onNavigate, onUseQuery, onFocusInput }: SearchPanelProps) {
  const { lang, t } = useI18n();
  const { state, retry } = useInstantSearch(query, true);
  const recent = useRecent();
  const recentList = useRef<HTMLUListElement>(null);
  const data = state.status === 'idle' ? null : state.data;
  const showResults = searchable(query);
  // The active option belongs to one answer: a new answer starts with none (the input itself).
  const [activeFor, setActiveFor] = useState<{ data: SearchResponse | null; index: number }>({ data: null, index: -1 });
  const active = activeFor.data === data ? activeFor.index : -1;
  const setActive = useCallback((next: (current: number) => number) => setActiveFor((s) => ({ data, index: next(s.data === data ? s.index : -1) })), [data]);

  const built = useMemo(() => (data && showResults ? buildOptions(data, lang, t, listboxId) : null), [data, showResults, lang, t, listboxId]);
  const options = useMemo(() => built?.groups.flatMap((g) => g.options) ?? [], [built]);

  useEffect(() => {
    const id = active >= 0 && options[active] ? options[active].id : null;
    onActiveChange(id);
    // Keep the active option in view as the arrows move through a long list.
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'nearest' });
  }, [active, options, onActiveChange]);

  const go = useCallback(
    (option: Option) => {
      if (option.pick) recentStore.add({ type: 'pick', ...option.pick, at: Date.now() });
      if (option.group === 'all') recentStore.add({ type: 'query', q: query.trim(), at: Date.now() });
      onNavigate(option.href, option.pick, option.place);
    },
    [onNavigate, query],
  );

  const focusRecent = useCallback((delta: 1 | -1) => {
    const items = [...(recentList.current?.querySelectorAll<HTMLElement>('[data-recent-item]') ?? [])];
    if (items.length === 0) return false;
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = at + delta;
    if (next < 0) {
      onFocusInput();
      return true;
    }
    items[Math.min(next, items.length - 1)].focus();
    return true;
  }, [onFocusInput]);

  useImperativeHandle(
    handle,
    () => ({
      move(delta) {
        if (!showResults) return focusRecent(delta);
        if (options.length === 0) return false;
        // -1 is the input itself: the arrows go round the options through it.
        setActive((a) => {
          const next = a + delta;
          if (next < -1) return options.length - 1;
          return next >= options.length ? -1 : next;
        });
        return true;
      },
      enter() {
        const option = options[active];
        if (!option) return false;
        go(option);
        return true;
      },
      direct() {
        if (data?.exact?.go && state.status === 'done') return workPath(data.exact.work.recordId);
        return null;
      },
      remember(q) {
        recentStore.add({ type: 'query', q, at: Date.now() });
      },
    }),
    [showResults, options, active, setActive, go, data, state.status, focusRecent],
  );

  const live =
    state.status === 'done' && showResults ? (built && built.count > 0 ? t('search.results', { n: built.count }) : t('search.none', { q: state.q.trim() })) : state.status === 'loading' ? t('search.loading') : '';

  return (
    <div className="pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]" data-testid="search-panel" data-status={state.status}>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {live}
      </p>

      {!showResults && (
        <RecentSearches
          recent={recent}
          listRef={recentList}
          lang={lang}
          t={t}
          onUseQuery={onUseQuery}
          onOpen={(entry, e) => {
            if (entry.type !== 'pick' || !plainClick(e)) return;
            e.preventDefault();
            recentStore.add({ ...entry, at: Date.now() });
            onNavigate(entry.href);
          }}
          onRemove={(entry) => recentStore.remove(entry)}
          onClear={() => recentStore.clear()}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              focusRecent(e.key === 'ArrowDown' ? 1 : -1);
            }
          }}
        />
      )}

      {showResults && state.status === 'error' && (
        <div role="alert" className="mx-4 mt-4 flex items-start gap-3 rounded-card border border-line bg-surface px-4 py-3" data-testid="search-error">
          <WifiOff aria-hidden className="mt-0.5 size-5 flex-none text-muted" />
          <div className="min-w-0 flex-1">
            <p className="text-small text-fg">{state.offline ? t('search.offline') : t('search.error')}</p>
            <Button variant="soft" className="mt-2 h-10 min-h-10 px-4 text-small" onClick={retry}>
              {t('common.action.retry')}
            </Button>
          </div>
        </div>
      )}

      {showResults && !data && state.status === 'loading' && <ResultsSkeleton />}

      {showResults && built && built.count === 0 && state.status === 'done' && (
        <div className="px-4 pt-6 text-center" data-testid="search-none">
          <p className="text-body font-medium text-fg">{t('search.none', { q: state.q.trim() })}</p>
          <p className="mx-auto mt-1 max-w-sm text-small text-muted">{t('search.none.tips')}</p>
        </div>
      )}

      {showResults && built && (built.count > 0 || data?.suggestions.length) ? (
        <div role="listbox" id={listboxId} aria-label={t('search.title')} className={cn('transition-opacity duration-150', state.status === 'loading' && 'opacity-70')} data-testid="search-results">
          {built.groups.map((group) => (
            <div key={group.key} role="group" aria-labelledby={group.label ? `${listboxId}-${group.key}` : undefined} data-group={group.key} className={group.key === 'all' ? 'mt-2 border-t border-line' : undefined}>
              {group.label && (
                <div id={`${listboxId}-${group.key}`} role="presentation" className={GROUP_HEADING}>
                  {group.label}
                </div>
              )}
              {group.options.map((option) => {
                const index = options.indexOf(option);
                return (
                  // A plain link: the click is handled here (the overlay may replace its history
                  // entry), and a middle-click or a long press still opens it like any link.
                  <a
                    key={option.id}
                    id={option.id}
                    href={option.href}
                    role="option"
                    aria-selected={index === active}
                    tabIndex={-1}
                    data-active={index === active || undefined}
                    data-kind={option.group}
                    onMouseMove={() => index !== active && setActive(() => index)}
                    onClick={(e) => {
                      if (!plainClick(e)) return;
                      e.preventDefault();
                      go(option);
                    }}
                    className="block px-4 py-2.5 text-fg no-underline outline-none hover:bg-surface-2 data-[active]:bg-surface-2"
                  >
                    {option.body}
                  </a>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div aria-hidden className="pt-4" data-testid="search-skeleton">
      <Skeleton className="mx-4 mb-3 h-3.5 w-16" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-start gap-3 px-4 py-2.5">
          <Skeleton className="size-9 flex-none rounded-full" />
          <div className="flex-1">
            <Skeleton className={cn('h-4', i % 2 ? 'w-7/12' : 'w-9/12')} />
            <Skeleton className="mt-2 h-3.5 w-5/12" />
          </div>
        </div>
      ))}
    </div>
  );
}

interface RecentProps {
  recent: RecentEntry[];
  listRef: Ref<HTMLUListElement>;
  lang: Lang;
  t: Translator;
  onUseQuery: (q: string) => void;
  onOpen: (entry: RecentEntry, e: MouseEvent) => void;
  onRemove: (entry: RecentEntry) => void;
  onClear: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
}

/** Before anything is typed: the recent searches on this device, or what can be searched, with examples. */
function RecentSearches({ recent, listRef, t, onUseQuery, onOpen, onRemove, onClear, onKeyDown }: RecentProps) {
  if (recent.length === 0) {
    return (
      <div className="px-4 pt-5" data-testid="search-hint">
        <p className="text-body text-fg">{t('search.hint')}</p>
        <p className="mt-1 text-small text-muted">{t('search.hint.scripts')}</p>
        <p className="mt-5 text-caption font-semibold text-muted">{t('search.examples.title')}</p>
        <ul className="mt-2 flex flex-wrap gap-2" onKeyDown={onKeyDown} ref={listRef}>
          {(['search.examples.1', 'search.examples.2', 'search.examples.3'] as const).map((key) => (
            <li key={key}>
              <button
                type="button"
                data-recent-item
                onClick={() => onUseQuery(t(key))}
                className="pressable inline-flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-small text-fg hover:bg-surface-2"
              >
                <Search aria-hidden className="size-4 text-muted" />
                {t(key)}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <section aria-labelledby="search-recent-h" data-testid="search-recent">
      <div className="flex items-center justify-between pr-2">
        <h3 id="search-recent-h" className={GROUP_HEADING}>
          {t('search.recent.title')}
        </h3>
        <button type="button" onClick={onClear} className="tap mt-2 rounded-full px-3 text-caption font-medium text-accent hover:bg-surface-2" data-testid="search-recent-clear">
          {t('search.recent.clear')}
        </button>
      </div>
      <ul ref={listRef} onKeyDown={onKeyDown}>
        {recent.map((entry) => {
          const label = entry.type === 'query' ? entry.q : entry.label;
          const Icon = RECENT_ICONS[entry.type === 'query' ? 'query' : entry.kind];
          const body = <Row icon={Icon} title={label} lines={[entry.type === 'pick' ? entry.detail ?? null : null]} />;
          return (
            <li key={entry.type === 'query' ? `q:${entry.q}` : `p:${entry.href}`} className="flex items-center hover:bg-surface-2">
              {entry.type === 'query' ? (
                <button type="button" data-recent-item onClick={() => onUseQuery(entry.q)} className="min-w-0 flex-1 py-2.5 pl-4 text-left outline-offset-[-2px]">
                  {body}
                </button>
              ) : (
                <a href={entry.href} data-recent-item onClick={(e) => onOpen(entry, e)} className="block min-w-0 flex-1 py-2.5 pl-4 text-fg no-underline outline-offset-[-2px]">
                  {body}
                </a>
              )}
              <button type="button" aria-label={t('search.recent.remove', { label })} title={t('search.recent.remove', { label })} onClick={() => onRemove(entry)} className="tap mr-1 inline-flex flex-none items-center justify-center rounded-full text-muted hover:bg-surface hover:text-fg">
                <X aria-hidden className="size-4" />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="px-4 pt-2 text-caption text-muted">{t('search.recent.note')}</p>
    </section>
  );
}
