'use client';

// "Now" (SPEC A2, A4, A8–A12): what is new in the record for the place on the map, widened to the
// chosen reach, or for what this device follows. The last 30 days first, 50 at a time, then
// "Older" back to 180 days. A thin feed says so in one line and offers the wider reach; when the
// place has nothing at all the wider area's items show under it, so the screen is never empty.
// Which items carry "You follow" is decided here, on the device (follow-mark.ts).

import { ArrowLeft } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import { rememberOpener } from '@/components/story/queue';
import { Button, buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import type { NowEventItem, NowItem, NowPage, NowList } from '@/lib/data/now';
import { useFollowState } from '@/lib/follow/client';
import { placeName } from '@/lib/i18n';
import type { HomeView } from '@/lib/map/home-view';
import { defaultReach, fetchFollowing, fetchFollowingFold, fetchNowFold, fetchNowPage, nowUrl, reachOptions, type NowFirstData } from '@/lib/now/client';
import { followMark, followTargets } from '@/lib/now/follow-mark';
import type { Reach } from '@/lib/now/rules';
import { NowFold } from './NowFold';
import { NowItemCard } from './NowItemCard';
import { chipClass, ReachRow } from './ReachRow';
import { SuggestAll } from './SuggestAll';
import { suggestAnswerOf, Suggestions } from './Suggestions';

export interface NowViewProps {
  view: HomeView;
  /** The first page as the server rendered it (C5); used when it answers the same query. */
  first?: NowFirstData;
  onOpen: (recordId: string, queue: readonly string[]) => void;
  onClose: () => void;
}

/** One answer and the pages added under it ("Show more", "Older"). */
interface Feed {
  /** The first answer: a place's page (thin, wider, fallback) or the followed list. */
  head: NowPage | null;
  items: NowItem[];
  /** Where the older items start, once "Older" has been asked. */
  olderFrom: number | null;
  cursor: string | null;
  older: boolean;
  ended: boolean;
  busy: boolean;
  failed: boolean;
}

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; feed: Feed };

const fromList = (head: NowPage | null, list: NowList): Feed => ({
  head,
  items: list.items,
  olderFrom: null,
  cursor: list.nextCursor,
  older: false,
  ended: !!list.ended,
  busy: false,
  failed: false,
});

export function NowView({ view, first, onOpen, onClose }: NowViewProps) {
  const { t, lang } = useI18n();
  const placeId = view.place?.placeId ?? 'BD';
  const options = useMemo(() => reachOptions(view.place?.tier ?? null), [view.place?.tier]);

  // The reach chosen for this place; another place on the map starts again at the default.
  const [choice, setChoice] = useState<{ placeId: string; reach: Reach } | null>(null);
  const reach = choice?.placeId === placeId && options.includes(choice.reach) ? choice.reach : defaultReach(options);
  const [following, setFollowing] = useState(false);
  // "Following" was opened with nothing followed: its box of pages stays while the visitor is in it.
  const [fromEmpty, setFromEmpty] = useState(false);

  const follows = useFollowState().items;
  const targets = useMemo(() => followTargets(follows), [follows]);
  const targetsKey = useMemo(() => JSON.stringify(targets), [targets]);

  const url = nowUrl({ place: placeId, reach });
  const [attempt, setAttempt] = useState(0);
  const key = following ? `following:${targetsKey}#${attempt}` : `${url}#${attempt}`;

  // What came back, for which request: anything older reads as loading (no state reset in an effect).
  const [fetched, setFetched] = useState<{ key: string; state: State } | null>(() =>
    first && first.url === url ? { key: `${url}#0`, state: { status: 'ready', feed: fromList(first.page, first.page) } } : null,
  );
  const nothingFollowed = following && targets.length === 0;
  const mine = fetched?.key === key ? fetched.state : null;
  // A Follow while "Following" is open asks for the list again. The list on screen stays until the
  // new one is here, so the row a finger is on is not taken away and the pane does not jump.
  const kept = !mine && following && fetched?.key.startsWith('following:') && fetched.state.status === 'ready' ? fetched.state : null;
  const state: State = nothingFollowed ? { status: 'ready', feed: fromList(null, { items: [], nextCursor: null }) } : (mine ?? kept ?? { status: 'loading' });
  const scroller = useRef<HTMLDivElement>(null);

  // Where "Pages to follow" sits is settled when the feed opens for a place (SPEC A20): at the top
  // when nothing is followed then, after the second item otherwise. A Follow does not move it (A22).
  const [opened, setOpened] = useState(() => ({ placeId, top: targets.length === 0 }));
  // "See all" of the row, by place. Held here: the row can be drawn afresh while it is open.
  const [seeAll, setSeeAll] = useState<string | null>(null);
  if (opened.placeId !== placeId) {
    setOpened({ placeId, top: targets.length === 0 });
    setSeeAll(null);
  }
  const rowAtTop = following ? nothingFollowed || fromEmpty : opened.placeId === placeId ? opened.top : targets.length === 0;
  const allAnswer = seeAll === placeId ? suggestAnswerOf(placeId) : null;

  // Where the row was on screen before a list asked again came in, and back there once it is drawn.
  const rowWas = useRef<number | null>(null);
  const rowTop = () => scroller.current?.querySelector('[data-testid="suggest-row"]')?.getBoundingClientRect().top ?? null;
  useLayoutEffect(() => {
    const was = rowWas.current;
    rowWas.current = null;
    const now = rowTop();
    if (was !== null && now !== null && scroller.current) scroller.current.scrollTop += now - was;
  }, [fetched]);

  useEffect(() => {
    if (nothingFollowed || fetched?.key === key) return;
    const abort = new AbortController();
    const refresh = !!kept;
    const request = following ? fetchFollowing(targets, {}, abort.signal).then((list) => fromList(null, list)) : fetchNowPage(url, abort.signal).then((page) => fromList(page, page));
    request.then(
      (feed) => {
        // The new list can be longer or shorter above the row a finger is on: remember where the row is.
        if (refresh) rowWas.current = rowTop();
        setFetched({ key, state: { status: 'ready', feed } });
        if (!refresh) scroller.current?.scrollTo({ top: 0 });
      },
      () => {
        if (!abort.signal.aborted) setFetched({ key, state: { status: 'error' } });
      },
    );
    return () => abort.abort();
    // `fetched` is read only to skip an answer already here; `targets` is in `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nothingFollowed]);

  const feed = state.status === 'ready' ? state.feed : null;
  const update = (change: (f: Feed) => Feed) => setFetched((x) => (x && x.key === key && x.state.status === 'ready' ? { key, state: { status: 'ready', feed: change(x.state.feed) } } : x));

  // "Show more" in the same window while there is a cursor; then "Older" (31 to 180 days back).
  const more = async () => {
    if (!feed || feed.busy || kept) return;
    const older = feed.cursor ? feed.older : true;
    const cursor = feed.cursor;
    update((f) => ({ ...f, busy: true, failed: false }));
    try {
      const list: NowList = following ? await fetchFollowing(targets, { older, cursor }) : await fetchNowPage(nowUrl({ place: placeId, reach, older, cursor }));
      update((f) => ({
        ...f,
        items: [...f.items, ...list.items],
        olderFrom: f.olderFrom ?? (older ? f.items.length : null),
        cursor: list.nextCursor,
        older,
        ended: !!list.ended,
        busy: false,
      }));
    } catch {
      update((f) => ({ ...f, busy: false, failed: true }));
    }
  };

  const mark = (item: NowItem) => followMark(item, targets);
  const loadFold = (open: string) => (following ? fetchFollowingFold(targets, open) : fetchNowFold(open));

  const head = feed?.head ?? null;
  // The wider area stands in only while the place itself has nothing; its own older items replace it.
  const fallback = head?.thin && feed && feed.items.length === 0 ? (head.fallback ?? null) : null;
  const shown = fallback ? fallback.items : (feed?.items ?? []);
  // The Earlier heading only with something under it, and never inside the wider area's items.
  const olderAt = !fallback && feed?.olderFrom != null && feed.olderFrom < shown.length ? feed.olderFrom : null;
  const queue = shown.filter((i): i is NowEventItem => i.type === 'event').map((i) => i.card.recordId);
  const open = (recordId: string, list: string[] = queue) => {
    rememberOpener(document.activeElement);
    onOpen(recordId, list);
  };

  const headingPlace = head?.place ?? view.place;
  const heading = following
    ? t('now.heading.following')
    : headingPlace && headingPlace.placeId !== 'BD' && reach !== 'country'
      ? t('now.heading.place', { place: placeName(headingPlace, lang, 'in') })
      : t('now.heading.country');

  const chip = (
    <button
      type="button"
      aria-pressed={following}
      onClick={() => {
        setFromEmpty(!following && targets.length === 0);
        setFollowing(!following);
      }}
      className={chipClass(following)}
      data-testid="now-following-chip"
    >
      {t('now.following.chip')}
    </button>
  );

  const suggestions = <Suggestions placeId={placeId} onSeeAll={() => setSeeAll(placeId)} />;
  const list = (all: NowItem[], withSuggestions = true): ReactNode => {
    const items = all.filter((i) => i.type !== 'post'); // card 13a of step 3 draws people's posts
    // After the second item; after the only one when there is no second.
    const rowAfter = withSuggestions && !rowAtTop ? Math.min(1, items.length - 1) : -1;
    return (
      <ul className="flex flex-col gap-3">
        {items.map((item, i) => (
          <li key={item.key} className="flex flex-col gap-3">
            {item.type === 'event' ? (
              <NowItemCard item={item} marked={mark(item)} onOpen={(rid) => open(rid)} />
            ) : (
              <NowFold fold={item} marked={mark(item)} load={loadFold} markOf={mark} onOpen={open} />
            )}
            {i === rowAfter && suggestions}
          </li>
        ))}
      </ul>
    );
  };

  return (
    <div ref={scroller} className="dm-pane-scroll" data-testid="now-view" data-status={state.status} data-mode={following ? 'following' : 'place'}>
      <header className="mx-auto flex max-w-[60rem] items-start gap-2 px-4 pt-2 pb-1">
        <button type="button" onClick={onClose} className="pressable tap -ml-2 inline-flex flex-none items-center justify-center rounded-full text-fg hover:bg-surface-2" aria-label={t('now.back')} title={t('now.back')} data-testid="now-back">
          <ArrowLeft aria-hidden className="size-5" />
        </button>
        <div className="min-w-0 flex-1 pt-2">
          <h2 className="text-title font-bold text-fg" data-testid="now-heading">
            {heading}
          </h2>
          <p className="mt-0.5 text-caption text-muted">{t('now.intro')}</p>
        </div>
      </header>

      <div className="mx-auto flex max-w-[60rem] flex-col gap-3 px-4 pt-1 pb-6">
        <ReachRow
          options={options}
          value={following ? null : reach}
          onChange={(r) => {
            setFollowing(false);
            setChoice({ placeId, reach: r });
          }}
        >
          {chip}
        </ReachRow>

        {/* The row at the top is outside the list's own states: the list may be asked again under it. */}
        {rowAtTop && following && (
          // A plain box: the row inside is the one region named "Pages to follow".
          <div className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4" data-testid="now-following-empty">
            <h3 id="now-pages-to-follow" className="text-title font-semibold text-fg">
              {t('now.following.pages')}
            </h3>
            {suggestions}
            {/* Under the row, so the first Follow, which takes this line away, does not move the row. */}
            {nothingFollowed && (
              <p className="text-small text-muted" data-testid="now-following-empty-text">
                {t('now.following.empty')}
              </p>
            )}
          </div>
        )}
        {rowAtTop && !following && state.status !== 'error' && suggestions}

        {state.status === 'loading' && (
          <div aria-busy="true" aria-label={t('now.loading')} className="flex flex-col gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} aria-hidden className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
                <div className="flex items-center gap-2">
                  <Skeleton className="size-9 rounded-full" />
                  <Skeleton className="h-5 w-28" />
                </div>
                <Skeleton className="h-5 w-11/12" />
                <Skeleton className="h-6 w-8/12" />
                <Skeleton className="h-7 w-32" />
              </div>
            ))}
          </div>
        )}

        {state.status === 'error' && (
          <EmptyState
            title={t('now.error')}
            action={
              <Button variant="outline" onClick={() => setAttempt((n) => n + 1)} data-testid="now-retry">
                {t('now.retry')}
              </Button>
            }
          />
        )}

        {feed && !nothingFollowed && (
          <>
            {head?.thin && (
              <div className="flex flex-col items-start gap-2">
                <p className="text-body text-fg" data-testid="now-thin">
                  {t('now.thin')}
                </p>
                {head.wider && (
                  <button type="button" onClick={() => setChoice({ placeId, reach: head.wider as Reach })} className={buttonClass('outline')} data-testid="now-wider">
                    {t(`now.wider.${head.wider as Exclude<Reach, 'union'>}`)}
                  </button>
                )}
              </div>
            )}
            {following && feed.items.length === 0 && <p className="text-body text-muted">{t('now.following.none')}</p>}
            {fallback && (
              <p className="text-small text-muted" data-testid="now-fallback">
                {t('now.fallback', { place: placeName(fallback.place, lang) })}
              </p>
            )}

            {/* No newer item to hang the row under: it goes first, also once Older has brought its list. */}
            {(shown.length === 0 || olderAt === 0) && !rowAtTop && suggestions}
            {olderAt === null ? (
              list(shown)
            ) : (
              <>
                {list(shown.slice(0, olderAt))}
                <h3 className="text-title font-semibold text-fg" data-testid="now-older-heading">
                  {t('now.older.heading')}
                </h3>
                {list(shown.slice(olderAt), false)}
              </>
            )}

            {/* Under the wider area's items, Older still asks for the place's own; once asked, it is done. */}
            {(!fallback || !feed.older) &&
              (feed.ended ? (
                <p className="text-small text-muted" data-testid="now-ended">
                  {t('now.ended')}
                </p>
              ) : feed.cursor || !feed.older ? (
                <button type="button" onClick={() => void more()} disabled={feed.busy} aria-busy={feed.busy || undefined} className={buttonClass('outline', 'self-center')} data-testid={feed.cursor ? 'now-more' : 'now-older'}>
                  {feed.failed ? t('now.retry') : feed.cursor ? t('now.more') : t('now.older')}
                </button>
              ) : (
                <p className="text-small text-muted" data-testid="now-end">
                  {t('now.end')}
                </p>
              ))}
          </>
        )}
      </div>
      {allAnswer && <SuggestAll answer={allAnswer} onClose={() => setSeeAll(null)} />}
    </div>
  );
}
