'use client';

// "Which page is this post for?" (docs/specs/network-3-posts, C2): what the post sheet begins with where
// "Post" stands on no page of the record, as in the feed. The work and the place that are open on the
// reader's map come first, each a button that names it; then any work, place, office or firm, by the
// requests and the rows of the map's own search. With the whole country on the map nothing is offered: no
// post stands on the country's page by accident. The frame (PostSheetLazy.tsx) asks for this in the place
// of PostSheet.tsx, which it goes on with.

import { Building2, ChevronRight, FileText, HardHat, MapPin } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { enterChoice } from '@/components/join/area-client';
import { Field } from '@/components/join/parts';
import { useI18n } from '@/components/providers/I18nProvider';
import { FirmRow, OfficeRow, PlaceRow, WorkRow } from '@/components/search/rows';
import { searchable, useInstantSearch } from '@/components/search/useInstantSearch';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import type { PageKind, PostPage, SheetPage } from '@/lib/posts/types';
import { ComposeWords } from './ComposeWords';
import { pagesFound, type FoundPage } from './page-results';
import { PostDraft } from './post-draft';
import { PostSheet } from './PostSheet';
import type { PostSheetPartProps } from './PostSheetLazy';

const ICONS = { work: FileText, place: MapPin, office: Building2, firm: HardHat } as const satisfies Record<PageKind, unknown>;
/** The kinds in the order of the map's own search. */
const GROUPS = ['place', 'work', 'firm', 'office'] as const satisfies readonly PageKind[];

/** The page first, then the sheet for it. Words that are there already stay, whichever page they end up on. */
export function ChoosePage(props: PostSheetPartProps) {
  return (
    <ComposeWords>
      <Choose {...props} />
    </ComposeWords>
  );
}

function Choose({ near = [], draft: given, ...frame }: PostSheetPartProps) {
  const { t } = useI18n();
  const [draft] = useState(() => given ?? new PostDraft(frame.initialPhoto));
  // As the map was when the sheet opened: it may move behind it ("Keep my area where I am").
  const [offered] = useState(near);
  const [page, setPage] = useState(() => draft.pageOfWords());
  /** Chosen just now, by hand: what comes next is writing. */
  const [byHand, setByHand] = useState(false);

  const { onTitle } = frame;
  const question = t('compose.choose.title');
  useEffect(() => onTitle(page ? null : question), [onTitle, page, question]);

  const turnTo = (to: SheetPage | null) => {
    draft.turnTo(to);
    setByHand(to !== null);
    setPage(to);
  };
  if (page) return <PostSheet {...frame} page={page} draft={draft} toWords={byHand} onAnother={() => turnTo(null)} />;
  return <PageChooser near={offered} written={draft.get().words.trim() !== ''} onChoose={turnTo} />;
}

export interface PageRowProps {
  page: PostPage;
  /** Under its name. */
  line: ReactNode;
  onChoose: (page: PostPage) => void;
  'data-testid': string;
}
/** A page that is offered before anything is searched. */
export function PageRow({ page, line, onChoose, ...rest }: PageRowProps) {
  const Icon = ICONS[page.kind];
  return (
    <button
      type="button"
      onClick={() => onChoose(page)}
      className="pressable flex min-h-14 w-full items-center gap-3 rounded-card border border-line bg-surface px-4 py-2.5 text-left hover:bg-surface-2"
      data-page={`${page.kind}:${page.id}`}
      {...rest}
    >
      <Icon aria-hidden className="size-5 flex-none text-accent" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="clamp-2 text-body font-semibold break-words text-fg">{page.name}</span>
        <span className="text-small text-muted">{line}</span>
      </span>
      <ChevronRight aria-hidden className="size-5 flex-none text-muted" />
    </button>
  );
}

export interface PageChooserProps {
  near: readonly PostPage[];
  /** Words are written already. */
  written: boolean;
  onChoose: (page: PostPage) => void;
  /** For a photo that came first: works alone are found; what stands over all of it, over the search while nothing is searched, and at the end. */
  photo?: { top: ReactNode; offered: ReactNode; end: ReactNode };
}

export function PageChooser({ near, written, onChoose, photo }: PageChooserProps) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState('');
  // From the first tap into the box on, the sheet is as tall as it can be: it does not grow and shrink with the answers while somebody types.
  const [tall, setTall] = useState(false);
  const { state, retry } = useInstantSearch(query, true);
  const searching = searchable(query);
  const data = searching && state.status !== 'idle' ? state.data : null;
  const found = data ? pagesFound(data, lang).filter(({ page }) => !photo || page.kind === 'work') : [];
  const none = searching && state.status === 'done' && found.length === 0 ? t(photo ? 'compose.which.notFound' : 'compose.choose.none', { q: state.q.trim() }) : null;
  const offers = near.length > 0 || Boolean(photo?.offered);

  return (
    <div className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain', tall && 'basis-[100dvh]')} data-testid="post-chooser">
      <div className="flex flex-col gap-4 px-4 pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]">
        {written && <p className="text-small text-muted">{t('compose.sheet.wordsStay')}</p>}
        {photo?.top}
        {!searching && photo?.offered}
        {near.length > 0 && !searching && (
          <ul className="flex flex-col gap-2">
            {near.map((page) => (
              <li key={page.kind}>
                <PageRow page={page} line={t('compose.choose.near', { kind: t(`common.page.kind.${page.kind}`) })} onChoose={onChoose} data-testid="post-near" />
              </li>
            ))}
          </ul>
        )}
        {/* It stays in reach over a long list of answers. */}
        <form
          role="search"
          className="sticky top-0 z-10 -mx-4 bg-bg px-4 pb-1"
          onSubmit={(event) => {
            event.preventDefault();
            const first = enterChoice(state, found);
            if (first) onChoose(first.page);
          }}
        >
          <Field
            id="post-search"
            data-testid="post-search"
            type="search"
            label={t(`compose.${photo ? 'which' : 'choose'}.search${offers && !searching ? '.or' : ''}`)}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onFocus={() => setTall(true)}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            // The browser's own clear button is off the design, as in SearchOverlay.
            className="[&::-webkit-search-cancel-button]:hidden"
          />
        </form>
        <p role="status" className="sr-only">
          {none ?? (searching && state.status === 'done' ? t('search.results', { n: found.length }) : '')}
        </p>
        {none && (
          <p aria-hidden className="text-body break-words text-fg" data-testid="post-none">
            {none}
          </p>
        )}
        {searching && state.status === 'loading' && !data && <p className="text-small text-muted">{t('search.loading')}</p>}
        {searching && state.status === 'error' && (
          <div role="alert" className="flex flex-col items-start gap-2" data-testid="post-search-failed">
            <p className="text-small text-fg">{t(state.offline ? 'search.offline' : 'search.error')}</p>
            <button type="button" onClick={retry} className={buttonClass('outline')}>
              {t('common.action.retry')}
            </button>
          </div>
        )}
        {data &&
          GROUPS.map((kind) => {
            const rows = found.filter(({ page }) => page.kind === kind);
            if (rows.length === 0) return null;
            return (
              <section key={kind} aria-labelledby={`post-found-${kind}`}>
                <h3 id={`post-found-${kind}`} className="pb-1 text-caption font-semibold text-muted">
                  {t(kind === 'place' && data.places.length === 0 ? 'search.suggest' : `search.group.${kind}`)}
                </h3>
                <ul className="-mx-4">
                  {rows.map(({ page, row }) => (
                    <li key={page.id}>
                      <button type="button" onClick={() => onChoose(page)} className="block w-full px-4 py-2.5 text-left hover:bg-surface-2" data-testid="post-found" data-page={`${kind}:${page.id}`}>
                        <Found row={row} words={data.words} />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        {photo?.end}
      </div>
    </div>
  );
}

/** What the map's own search shows of it. */
function Found({ row, words }: { row: FoundPage['row']; words: string[] }) {
  const { t, lang } = useI18n();
  if ('place' in row) return <PlaceRow place={row.place} words={words} lang={lang} t={t} />;
  if ('work' in row) return <WorkRow work={row.work} words={words} lang={lang} />;
  if ('firm' in row) return <FirmRow firm={row.firm} words={words} t={t} />;
  return <OfficeRow office={row.office} words={words} t={t} />;
}
