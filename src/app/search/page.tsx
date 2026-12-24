// /search?q= — search results, rendered on the server (docs/SPEC.md §6). Owner: the search session.
// The same search as the overlay on the map (src/lib/search/server.ts), with more of each kind:
// places first, then works (paged), firms and offices; ?kind= shows one kind only. A record id or
// a tender number of five digits or more goes straight to its work. Works without JavaScript.

import { ArrowLeft, ArrowRight, Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { ExactRow, FirmRow, IntentRow, OfficeRow, PlaceRow } from '@/components/search/rows';
import { SearchWorkCard } from '@/components/search/SearchWorkCard';
import { PageFrame } from '@/components/shell/PageFrame';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatCount } from '@/lib/format';
import type { Translator } from '@/lib/i18n/core';
import { getT } from '@/lib/i18n/server';
import { firmPath, officePath, placePath, workPath } from '@/lib/ids';
import { MAX_WORK_PAGES, PAGE_LIMITS, search, type SearchLimits } from '@/lib/search/server';
import { isEmptyResponse, type SearchKind } from '@/lib/search/types';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const KINDS: SearchKind[] = ['place', 'work', 'firm', 'office'];
type View = 'all' | SearchKind;

/** How many of each kind a view shows: everything a little, or one kind fully. */
const LIMITS: Record<View, SearchLimits> = {
  // A few works, so the firms and offices below are in reach; their own view pages through all.
  all: { ...PAGE_LIMITS, works: 8 },
  place: { places: 40, works: 0, firms: 0, offices: 0, candidates: 0 },
  work: { places: 0, works: PAGE_LIMITS.works, firms: 0, offices: 0, candidates: PAGE_LIMITS.candidates },
  firm: { places: 0, works: 0, firms: 40, offices: 0, candidates: 0 },
  office: { places: 0, works: 0, firms: 0, offices: 40, candidates: 0 },
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function readView(v: string | undefined): View {
  return KINDS.includes(v as SearchKind) ? (v as SearchKind) : 'all';
}

function readPage(v: string | undefined): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, MAX_WORK_PAGES) : 1;
}

function href(q: string, view: View, page = 1): string {
  const p = new URLSearchParams({ q });
  if (view !== 'all') p.set('kind', view);
  if (page > 1) p.set('page', String(page));
  return `/search?${p.toString()}`;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t } = await getT();
  const q = first((await searchParams).q)?.trim();
  return { title: q ? `${q} · ${t('search.title')}` : t('search.title'), robots: { index: false } };
}

export default async function SearchPage({ searchParams }: Props) {
  const params = await searchParams;
  const q = (first(params.q) ?? '').trim().slice(0, 200);
  const view = readView(first(params.kind));
  const page = view === 'work' ? readPage(first(params.page)) : 1;
  const { lang, t } = await getT();
  const results = q ? await search(q, { partial: false, page, limits: LIMITS[view] }) : null;

  // A record id or a tender number goes straight to its work (docs/SPEC.md §6).
  if (results?.exact?.go && view === 'all') redirect(workPath(results.exact.work.recordId));

  const words = results?.words ?? [];
  const nothing = results !== null && isEmptyResponse(results);
  const shown = LIMITS[view].works;
  const worksMore = results?.worksTotal ? results.worksTotal.more || results.worksTotal.n > page * shown : (results?.works.length ?? 0) >= shown;

  return (
    <PageFrame>
      <div data-testid="search-page" data-view={view}>
        <h1 className="text-page font-bold text-fg">{t('search.title')}</h1>
        <form role="search" action="/search" className="mt-3 flex gap-2">
          <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full border border-line bg-surface px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
            <Search aria-hidden className="size-5 flex-none text-muted" />
            <span className="sr-only">{t('search.label')}</span>
            <input
              name="q"
              type="search"
              defaultValue={q}
              placeholder={t('search.placeholder')}
              autoComplete="off"
              enterKeyHint="search"
              className="min-w-0 flex-1 bg-transparent text-body text-fg outline-none placeholder:text-muted"
              data-testid="search-page-input"
            />
          </label>
          <button type="submit" className={buttonClass('primary', 'px-4 sm:px-5')}>
            {t('search.submit')}
          </button>
        </form>

        {!q && <Hint lang={lang} t={t} />}

        {results && !nothing && (
          <nav aria-label={t('search.title')} className="-mx-4 mt-4 overflow-x-auto px-4 [scrollbar-width:none]">
            {/* One row that scrolls sideways at 360 px, never "অফিস" alone on a second (review round 1). */}
            <ul className="flex w-max gap-1.5">
              {(['all', ...KINDS] as View[]).map((v) => (
                <li key={v}>
                  <Link
                    href={href(q, v)}
                    aria-current={v === view ? 'page' : undefined}
                    className={cn(
                      'pressable inline-flex h-11 items-center rounded-full border px-3.5 text-small whitespace-nowrap no-underline',
                      v === view ? 'border-fg bg-fg font-medium text-bg' : 'border-line bg-surface text-fg hover:bg-surface-2',
                    )}
                    data-testid={`search-kind-${v}`}
                  >
                    {v === 'all' ? t('search.group.all') : t(`search.group.${v}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}

        {nothing && (
          <div className="mt-6" data-testid="search-none">
            <EmptyState icon={Search} title={t('search.none', { q })} body={t('search.none.tips')} />
            {results.suggestions.length > 0 && (
              <Group id="r-suggest" title={t('search.suggest')}>
                <RowList>
                  {results.suggestions.map((p) => (
                    <RowLink key={p.placeId} href={placePath(p)}>
                      <PlaceRow place={p} words={[]} lang={lang} t={t} />
                    </RowLink>
                  ))}
                </RowList>
              </Group>
            )}
          </div>
        )}

        {results && (results.exact || results.intent) && (
          <div className="mt-5 flex flex-col gap-2">
            {results.exact && (
              <Link href={workPath(results.exact.work.recordId)} className="block rounded-card border border-accent/40 bg-accent-soft/50 px-4 py-3 text-fg no-underline hover:bg-accent-soft" data-testid="search-exact">
                <ExactRow exact={results.exact} lang={lang} t={t} />
              </Link>
            )}
            {results.intent && (
              <Link href={results.intent.href} className="block rounded-card border border-accent/40 bg-accent-soft/50 px-4 py-3 text-fg no-underline hover:bg-accent-soft" data-testid="search-intent">
                <IntentRow intent={results.intent} lang={lang} t={t} />
              </Link>
            )}
          </div>
        )}

        {results && results.places.length > 0 && (
          <Group id="r-place" title={t('search.group.place')} more={view === 'all' && results.places.length >= LIMITS.all.places ? href(q, 'place') : undefined} t={t}>
            <RowList>
              {results.places.map((p) => (
                <RowLink key={p.placeId} href={placePath(p)}>
                  <PlaceRow place={p} words={words} lang={lang} t={t} />
                </RowLink>
              ))}
            </RowList>
          </Group>
        )}

        {results && results.works.length > 0 && (
          <Group id="r-work" title={t('search.group.work')} t={t}>
            <div className="-mt-1 mb-3 text-small text-muted" data-testid="search-works-count">
              <p className="font-medium text-fg">
                {results.worksTotal
                  ? results.worksTotal.more
                    ? t('search.works.countMore', { n: formatCount(results.worksTotal.n, lang) })
                    : t('search.works.count', { n: results.worksTotal.n })
                  : t('search.works.many', { q })}
              </p>
              {results.worksTotal && <p>{t('search.works.order')}</p>}
            </div>
            <ul className="flex flex-col gap-3">
              {results.works.map((w) => (
                <li key={w.workId}>
                  <SearchWorkCard work={w} words={words} lang={lang} titleLabel={t('search.title.matched')} />
                </li>
              ))}
            </ul>
            {(view === 'all' ? worksMore : page > 1 || worksMore) && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2" data-testid="search-works-pages">
                {view === 'work' && page > 1 ? (
                  <Link href={href(q, 'work', page - 1)} className={buttonClass('outline', 'no-underline')} rel="prev">
                    <ArrowLeft aria-hidden className="size-4" />
                    {t('search.works.prev')}
                  </Link>
                ) : (
                  <span />
                )}
                {view === 'work' && page > 1 && <span className="text-small text-muted">{t('search.works.page', { page })}</span>}
                {worksMore && view === 'work' && page >= MAX_WORK_PAGES && (
                  <p className="text-small text-muted" data-testid="search-works-ended">
                    {t('search.works.ended')}
                  </p>
                )}
                {worksMore && page < MAX_WORK_PAGES && (
                  <Link href={href(q, 'work', view === 'work' ? page + 1 : 1)} className={buttonClass('outline', 'no-underline')} rel="next" data-testid="search-works-more">
                    {t('search.works.more')}
                    <ArrowRight aria-hidden className="size-4" />
                  </Link>
                )}
              </div>
            )}
          </Group>
        )}

        {results && results.firms.length > 0 && (
          <Group id="r-firm" title={t('search.group.firm')} more={view === 'all' && results.firms.length >= LIMITS.all.firms ? href(q, 'firm') : undefined} t={t}>
            <RowList>
              {results.firms.map((f) => (
                <RowLink key={f.id} href={firmPath(f.id)}>
                  <FirmRow firm={f} words={words} lang={lang} t={t} />
                </RowLink>
              ))}
            </RowList>
          </Group>
        )}

        {results && results.offices.length > 0 && (
          <Group id="r-office" title={t('search.group.office')} more={view === 'all' && results.offices.length >= LIMITS.all.offices ? href(q, 'office') : undefined} t={t}>
            <RowList>
              {results.offices.map((o) => (
                <RowLink key={o.id} href={officePath(o.id)}>
                  <OfficeRow office={o} words={words} lang={lang} t={t} />
                </RowLink>
              ))}
            </RowList>
          </Group>
        )}
      </div>
    </PageFrame>
  );
}

function Group({ id, title, more, t, children }: { id: string; title: string; more?: string; t?: Translator; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-8" data-group={id.slice(2)}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id={id} className="text-title font-semibold text-fg">
          {title}
        </h2>
        {more && t && (
          <Link href={more} className="tap inline-flex items-center gap-1 text-small font-medium">
            {t('common.action.seeAll')}
            <ArrowRight aria-hidden className="size-4" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

function RowList({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">{children}</ul>;
}

function RowLink({ href: to, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <Link href={to} className="block px-4 py-3 text-fg no-underline transition-colors duration-150 hover:bg-surface-2">
        {children}
      </Link>
    </li>
  );
}

/** Before a query: what can be searched, and a few examples. */
function Hint({ t }: { lang: string; t: Translator }) {
  const examples = [t('search.examples.1'), t('search.examples.2'), t('search.examples.3')];
  return (
    <div className="mt-5" data-testid="search-hint">
      <p className="text-body text-fg">{t('search.hint')}</p>
      <p className="mt-1 text-small text-muted">{t('search.hint.scripts')}</p>
      <p className="mt-5 text-caption font-semibold text-muted">{t('search.examples.title')}</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {examples.map((e) => (
          <li key={e}>
            <Link href={href(e, 'all')} className="pressable inline-flex h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-small text-fg no-underline hover:bg-surface-2">
              <Search aria-hidden className="size-4 text-muted" />
              {e}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
