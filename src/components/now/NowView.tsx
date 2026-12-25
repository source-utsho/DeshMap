'use client';

// "Now" (SPEC A2, A4, A8–A12): what is new in the record for the place on the map, widened to the
// chosen reach, or for what this device follows. The last 30 days first, 50 at a time, then
// "Older" back to 180 days. A thin feed says so in one line and offers the wider reach; when the
// place has nothing at all the wider area's items show under it, so the screen is never empty.
// Which items carry "You follow" is decided here, on the device (follow-mark.ts).
//
// With people's posts on (step 3, C24, C25) they stand among the record's items in the order the server
// gives, and the chip "People's posts" shows them alone. A post opens at its own address, so the feed is
// taken off the screen and drawn anew on the way back: it is remembered (feed.ts), stands as it was
// left, and is asked for again behind the reader.

import { ArrowLeft, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { GoneLine } from '@/components/posts/GoneLine';
import { beside, deletedHere } from '@/components/posts/list';
import { LivePostLazy } from '@/components/posts/LivePostLazy';
import { useI18n } from '@/components/providers/I18nProvider';
import { rememberOpener } from '@/components/story/queue';
import { Button, buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import type { NowEventItem, NowItem, NowList, NowPage } from '@/lib/data/now';
import { useFollowState } from '@/lib/follow/client';
import { placeName } from '@/lib/i18n';
import type { HomeView } from '@/lib/map/home-view';
import { defaultReach, fetchFollowing, fetchFollowingFold, fetchNowFold, fetchNowPage, nowUrl, reachOptions, type NowFirstData } from '@/lib/now/client';
import { followMark, followTargets } from '@/lib/now/follow-mark';
import { widerReach, type Reach } from '@/lib/now/rules';
import { postPath } from '@/lib/posts/paths';
import { EndedLine } from './EndedLine';
import { fromList, goOn, holds, keepFeed, keptFeed, readAgain, shownParts, underIt, type Feed, type KeptFeed, type LeftList, type Posted, type Spot } from './feed';
import { NowFold } from './NowFold';
import { NowItemCard, NowMark } from './NowItemCard';
import { OnOffChip, ReachRow } from './ReachRow';
import { SuggestAll } from './SuggestAll';
import { suggestAnswerOf, Suggestions } from './Suggestions';

export interface NowViewProps {
  view: HomeView;
  /** The first page as the server rendered it (C5); used when it answers the same query. */
  first?: NowFirstData;
  /** People's posts are on: their chip, and the words that name them. */
  posts?: boolean;
  /** The reader is signed in: only then can a post be theirs. */
  member?: boolean;
  /** The post the reader has just made from this feed: the list is read again, and begins with it, or a line says where it is. */
  posted?: Posted | null;
  /** The Join line for who could join: it stands under "Pages to follow", wherever that row is. */
  join?: ReactNode;
  onOpen: (recordId: string, queue: readonly string[]) => void;
  onClose: () => void;
}

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; feed: Feed };

/** What came back, for which request. `again`: it is from memory, or somebody else read it; it is asked for again behind the list. */
interface Fetched {
  key: string;
  state: State;
  again?: true;
}

/** So long a new post is looked for in the list. Then a line says where it is, and the list stays as it was. */
const POST_SOUGHT_MS = 20_000;

const itemAt = (box: HTMLElement, key: string) => [...box.querySelectorAll<HTMLElement>('li[data-key]')].find((li) => li.dataset.key === key);
/** How far a part of the list is below the top edge of the box it scrolls in. */
const below = (box: HTMLElement, part: Element) => part.getBoundingClientRect().top - box.getBoundingClientRect().top;

function spotOf(box: HTMLElement): Spot {
  const items = [...box.querySelectorAll<HTMLElement>('li[data-key]')];
  // While the start of the list is in view nothing has to be held: what comes on top of it is seen.
  if (!items[0] || below(box, items[0]) >= 0) return { top: box.scrollTop, item: null };
  const seen = items.find((li) => below(box, li) + li.offsetHeight > 0);
  return { top: box.scrollTop, item: seen ? { key: seen.dataset.key!, below: below(box, seen) } : null };
}

/** To the next wider reach, under a line that says there is little or nothing here. */
function WiderButton({ to, onChoose }: { to: Reach; onChoose: (to: Reach) => void }) {
  const { t } = useI18n();
  return (
    <button type="button" onClick={() => onChoose(to)} className={buttonClass('outline')} data-testid="now-wider">
      {t(`now.wider.${to as Exclude<Reach, 'union'>}`)}
    </button>
  );
}

export function NowView({ view, first, posts = false, member = false, posted = null, join, onOpen, onClose }: NowViewProps) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const placeId = view.place?.placeId ?? 'BD';
  const options = useMemo(() => reachOptions(view.place?.tier ?? null), [view.place?.tier]);
  // The feed as it was left in this tab, for a post's own address or another page.
  const [left] = useState(() => (posts ? keptFeed(placeId, member) : null));

  // The reach chosen for this place; another place on the map starts again at the default.
  const [choice, setChoice] = useState<{ placeId: string; reach: Reach } | null>(left && { placeId, reach: left.chips.reach });
  const reach = choice?.placeId === placeId && options.includes(choice.reach) ? choice.reach : defaultReach(options);
  const [following, setFollowing] = useState(left?.chips.following ?? false);
  // "Following" was opened with nothing followed: its box of pages stays while the visitor is in it.
  const [fromEmpty, setFromEmpty] = useState(left?.chips.fromEmpty ?? false);
  // "People's posts": with it, posts alone; the reach or "Following" still says whose.
  const [onlyPosts, setOnlyPosts] = useState(left?.chips.posts ?? false);

  const follows = useFollowState().items;
  const targets = useMemo(() => followTargets(follows), [follows]);
  const targetsKey = useMemo(() => JSON.stringify(targets), [targets]);

  /** What the chips ask for, by which a list is known. */
  const asks = (chips: { following: boolean; posts: boolean }) => (chips.following ? `following:${chips.posts ? 'posts' : 'all'}:${targetsKey}` : nowUrl({ place: placeId, reach, posts: chips.posts }));
  const asked = asks({ following, posts: onlyPosts });
  const [attempt, setAttempt] = useState(0);
  const key = `${asked}#${attempt}`;

  // Anything older than the request of now reads as loading (no state reset in an effect).
  const [back] = useState(() => left?.lists.get(asked) ?? null);
  const [fetched, setFetched] = useState<Fetched | null>(() => {
    if (back) return { key, state: { status: 'ready', feed: back.feed }, again: true };
    return first && first.url === asked ? { key, state: { status: 'ready', feed: fromList(first.page, first.page) } } : null;
  });
  // Joined with the feed open: the posts are read again, for some may be the reader's own.
  const [reader, setReader] = useState(member);
  if (reader !== member) {
    setReader(member);
    setFetched((x) => x && { ...x, again: true });
  }
  const nothingFollowed = following && targets.length === 0;
  /** The reader's new post, once this list has been looked through for it: it is in it, or a line says where it is. That goes with the list. `aside`: the reader has gone on down the list meanwhile, and stays there. */
  const [own, setOwn] = useState<{ post: Posted; here: boolean; aside?: boolean } | null>(null);
  const [known, setKnown] = useState(posted);
  if (known !== posted) {
    setKnown(posted);
    setOwn(posted && nothingFollowed ? { post: posted, here: false } : null);
    setFetched((x) => x && { ...x, again: true });
  }
  const mine = fetched?.key === key ? fetched.state : null;
  // A Follow while "Following" is open asks for the list again. The list on screen stays until the
  // new one is here, so the row a finger is on is not taken away and the pane does not jump.
  const kept = !mine && following && fetched?.key.startsWith(`following:${onlyPosts ? 'posts' : 'all'}:`) && fetched.state.status === 'ready' ? fetched.state : null;
  const state: State = nothingFollowed ? { status: 'ready', feed: fromList(null, { items: [], nextCursor: null }) } : (mine ?? kept ?? { status: 'loading' });
  const scroller = useRef<HTMLDivElement>(null);

  // Where "Pages to follow" sits is settled when the feed opens for a place (SPEC A20): at the top
  // when nothing is followed then, after the second item otherwise. A Follow does not move it (A22).
  const [opened, setOpened] = useState(() => ({ placeId, top: targets.length === 0 }));
  /** The line in the place of the last post that went, under the item `after` (null: at the top). It goes with its list. */
  const [line, setLine] = useState<{ how: 'done' | 'gone'; after: string | null } | null>(null);
  // "See all" of the row, by place. Held here: the row can be drawn afresh while it is open.
  const [seeAll, setSeeAll] = useState<string | null>(null);
  if (opened.placeId !== placeId) {
    setOpened({ placeId, top: targets.length === 0 });
    setSeeAll(null);
    setLine(null);
    setOwn(null);
  }
  const rowAtTop = following ? nothingFollowed || fromEmpty : opened.placeId === placeId ? opened.top : targets.length === 0;
  const allAnswer = seeAll === placeId ? suggestAnswerOf(placeId) : null;

  // Where the row was on screen before a list asked again came in, and back there once it is drawn.
  const rowWas = useRef<number | null>(null);
  const rowTop = () => scroller.current?.querySelector('[data-testid="suggest-row"]')?.getBoundingClientRect().top ?? null;
  // So with a list given back, or asked for again behind the reader: the item they are at stays where it is.
  const spotWas = useRef<Spot | null>(back?.spot ?? null);
  useLayoutEffect(() => {
    const [was, spot, box] = [rowWas.current, spotWas.current, scroller.current];
    rowWas.current = null;
    spotWas.current = null;
    if (!box) return;
    const now = rowTop();
    if (was !== null && now !== null) box.scrollTop += now - was;
    if (!spot) return;
    box.scrollTop = spot.top;
    const item = spot.item && itemAt(box, spot.item.key);
    if (item) box.scrollTop += below(box, item) - spot.item!.below;
  }, [fetched]);
  // The new post, or its line, is in view whole: what stands above the list can leave little room for it. One that is taller than the view begins at its top.
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!own || own.aside || !box) return;
    const part = own.here ? itemAt(box, `post:${own.post.id}`) : box.querySelector<HTMLElement>('[data-testid="now-posted-where"]');
    if (part) box.scrollBy({ top: Math.max(0, Math.min(below(box, part), below(box, part) + part.offsetHeight + 12 - box.clientHeight)) });
  }, [own]);

  /** A page of the list on screen: its first, or the one that starts at `cursor`. */
  const ask = (page: { older?: boolean; cursor?: string | null }, signal?: AbortSignal): Promise<NowList> =>
    following ? fetchFollowing(targets, { ...page, posts: onlyPosts }, signal) : fetchNowPage(nowUrl({ place: placeId, reach, ...page, posts: onlyPosts }), signal);

  /** The post of the reader's that a list has been looked through for. */
  const sought = useRef(posted);
  useEffect(() => {
    // Behind the list on screen, which stays: it was given back, somebody else reads it now, or the reader has posted.
    const behind = fetched?.key === key;
    if (nothingFollowed) sought.current = posted; // there is no list, and the line has said it
    if (nothingFollowed || (behind && !fetched.again)) return;
    const abort = new AbortController();
    /** Taken off the screen, or something else is asked for by now: nobody waits for this answer. */
    let left = false;
    const refresh = !!kept;
    const stood = scroller.current?.scrollTop ?? 0;
    const shown = behind && fetched.state.status === 'ready' ? fetched.state.feed : null;
    const request = ask({}, abort.signal).then((page) => {
      const first = fromList(following ? null : (page as NowPage), page);
      return shown ? readAgain(first, shown, (next) => ask(next, abort.signal)) : first;
    });
    // After a post the list is shown from its start: there it stands, or the line that says where it is. Not to a
    // reader who has gone on down the list while the answer was on its way.
    const seeks = !!posted && sought.current !== posted;
    const limit = seeks ? setTimeout(() => abort.abort(), POST_SOUGHT_MS) : undefined;
    const seek = (feed: Feed | null) => {
      if (!seeks) return false;
      clearTimeout(limit);
      sought.current = posted;
      const aside = Math.abs((scroller.current?.scrollTop ?? 0) - stood) > 8;
      setOwn({ post: posted, here: feed !== null && holds(feed, posted.id), aside });
      return !aside;
    };
    request.then(
      (feed) => {
        if (left) return;
        if (seek(feed)) spotWas.current = { top: 0, item: null };
        else if (behind && scroller.current) spotWas.current = spotOf(scroller.current);
        // The new list can be longer or shorter above the row a finger is on: remember where the row is.
        if (refresh) rowWas.current = rowTop();
        setFetched((x) => ({ key, state: { status: 'ready', feed: behind && x?.state.status === 'ready' ? goOn(x.state.feed, feed) : feed } }));
        if (!behind && !refresh) scroller.current?.scrollTo({ top: 0 });
      },
      () => {
        if (left) return;
        if (seek(null)) scroller.current?.scrollTo({ top: 0 });
        // No answer behind the list on screen: it stays as it is.
        setFetched((x) => (behind && x ? { key: x.key, state: x.state } : { key, state: { status: 'error' } }));
      },
    );
    return () => {
      left = true;
      clearTimeout(limit);
      abort.abort();
    };
    // `fetched` is read only to skip an answer already here; `targets` is in `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nothingFollowed, fetched?.again, posted]);

  const feed = state.status === 'ready' ? state.feed : null;
  const update = (change: (f: Feed) => Feed) => setFetched((x) => (x && x.key === key && x.state.status === 'ready' ? { ...x, state: { status: 'ready', feed: change(x.state.feed) } } : x));

  // The lists behind the chips (step 3, C25). A chip turned on asks anew and covers the list on screen;
  // taken off, the list it covered is back at once, as it was left. While posts are off it is asked anew, as before.
  const lists = useRef<Map<string, LeftList>>(new Map(left?.lists));
  const cover = () => {
    if (!following && !onlyPosts) lists.current.clear();
    if (mine?.status === 'ready' && scroller.current) lists.current.set(asked, { feed: { ...mine.feed, busy: false, failed: false }, spot: spotOf(scroller.current) });
  };
  const turn = (chips: { following: boolean; posts: boolean }, on: boolean) => {
    cover();
    setFollowing(chips.following);
    setOnlyPosts(chips.posts);
    setLine(null);
    setOwn(null);
    const next = asks(chips);
    const was = on || !posts ? undefined : lists.current.get(next);
    if (!was) return;
    spotWas.current = was.spot;
    setFetched({ key: `${next}#${attempt}`, state: { status: 'ready', feed: was.feed }, again: true });
  };

  // What Back finds here: read as this is taken off the screen, while it still stands there.
  const leaving = useRef<() => KeptFeed | null>(() => null);
  useLayoutEffect(() => {
    leaving.current = () => {
      if (!posts) return null;
      cover();
      return { place: placeId, member, chips: { reach, following, posts: onlyPosts, fromEmpty }, lists: lists.current };
    };
  });
  useLayoutEffect(
    () => () => {
      const feed = leaving.current();
      if (feed) keepFeed(feed);
    },
    [],
  );

  // "Show more" in the same window while there is a cursor; then "Older" (31 to 180 days back).
  const more = async () => {
    if (!feed || feed.busy || kept) return;
    const older = feed.cursor ? feed.older : true;
    const from = feed;
    update((f) => ({ ...f, busy: true, failed: false }));
    try {
      const list = await ask({ older, cursor: from.cursor });
      update((f) => underIt(f, from, list, older));
    } catch {
      update((f) => ({ ...f, busy: false, failed: true }));
    }
  };

  const mark = (item: NowItem) => followMark(item, targets);
  const loadFold = (open: string) => (following ? fetchFollowingFold(targets, open) : fetchNowFold(open));

  // Deleted in this tab, here or at its own address: an answer that was on its way may still bring it.
  const [gone, setGone] = useState(deletedHere);
  const head = feed?.head ?? null;
  // The wider area stands in only while the place itself has nothing; its own older items replace it.
  const fallback = head?.thin && feed && feed.items.length === 0 ? (head.fallback ?? null) : null;
  // The Earlier heading only with something under it, and never inside the wider area's items.
  const { recent, earlier } = shownParts(fallback ? { items: fallback.items, olderFrom: null } : (feed ?? { items: [], olderFrom: null }), gone);
  const shown = [...recent, ...earlier];
  const queue = shown.filter((i): i is NowEventItem => i.type === 'event').map((i) => i.card.recordId);
  const open = (recordId: string, list: string[] = queue) => {
    rememberOpener(document.activeElement);
    onOpen(recordId, list);
  };

  /** What gets the focus once a deleted post is off the screen. */
  const focus = useRef<string | 'heading' | null>(null);
  const drawn = useRef(shown);
  useEffect(() => {
    drawn.current = shown;
  });
  useEffect(() => {
    const [to, box] = [focus.current, scroller.current];
    focus.current = null;
    const el = to && box && (to === 'heading' ? box.querySelector('h2') : (itemAt(box, to)?.firstElementChild as HTMLElement | undefined));
    if (!el) return;
    el.tabIndex = -1;
    // An item stands where the finger was already; the heading may be out of sight.
    el.focus({ preventScroll: to !== 'heading' });
  }, [gone]);
  const onGone = (id: string, how: 'deleted' | 'gone') => {
    const { before, after } = beside(
      drawn.current.map((i) => ({ id: i.key })),
      `post:${id}`,
    );
    focus.current = after ?? before ?? 'heading';
    setGone((ids) => [...ids, id]);
    setLine({ how: how === 'deleted' ? 'done' : 'gone', after: before });
    // The page behind the feed can hold it too: the newest posts on the map's sheet, and the copy that Back shows.
    router.refresh();
  };
  const said = line && t(`posts.delete.${line.how}`);
  const goneLine = said && <GoneLine how={line.how} words={said} />;
  const elsewhere = own && !own.here ? own.post : null;
  const where = elsewhere && t('now.posts.where', { page: elsewhere.page.name });

  // The answer of "People's posts" says nothing of a wider reach: no event of the record was read for it.
  const wider = widerReach(reach);
  const headingPlace = head?.place ?? view.place;
  const heading = following
    ? t('now.heading.following')
    : headingPlace && headingPlace.placeId !== 'BD' && reach !== 'country'
      ? t('now.heading.place', { place: placeName(headingPlace, lang, 'in') })
      : t('now.heading.country');

  const choose = (to: Reach) => {
    setLine(null);
    setOwn(null);
    setFollowing(false);
    setChoice({ placeId, reach: to });
  };
  /** From a button of the list, which goes with the list: what it has chosen, at the top, has the focus then. */
  const chooseBelow = (to: Reach | 'posts') => {
    if (to === 'posts') turn({ following, posts: true }, true);
    else choose(to);
    if (posts) scroller.current?.querySelector<HTMLElement>(to === 'posts' ? '[data-testid="now-posts-chip"]' : `[data-reach="${to}"]`)?.focus();
  };

  const suggestions = <Suggestions placeId={placeId} onSeeAll={() => setSeeAll(placeId)} />;
  const list = (items: NowItem[], atTop = false): ReactNode => (
    <ul className="flex flex-col gap-3">
      {atTop && line?.after === null && goneLine}
      {items.map((item) => (
        <Fragment key={item.key}>
          <li data-key={item.key}>
            {item.type === 'post' ? (
              <LivePostLazy post={item.post} member={member} note={mark(item) && <NowMark />} onGone={onGone} />
            ) : item.type === 'event' ? (
              <NowItemCard item={item} marked={mark(item)} onOpen={(rid) => open(rid)} />
            ) : (
              <NowFold fold={item} marked={mark(item)} load={loadFold} markOf={mark} onOpen={open} />
            )}
          </li>
          {line?.after === item.key && goneLine}
        </Fragment>
      ))}
    </ul>
  );
  // The row goes after the second item, or after the only one; first when there is none. It stands between
  // two lists, not in an item: it is not drawn afresh, nor a sheet closed that was opened from it, when
  // another item comes to stand there.
  const cut = rowAtTop ? 0 : Math.min(2, recent.length);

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
          <p className="mt-0.5 text-caption text-muted">{t(!posts ? 'now.intro' : onlyPosts ? 'now.posts.only' : 'now.posts.intro')}</p>
        </div>
      </header>

      <div className="mx-auto flex max-w-[60rem] flex-col gap-3 px-4 pt-1 pb-6">
        <ReachRow
          options={options}
          value={following ? null : reach}
          onChange={choose}
        >
          <OnOffChip
            on={following}
            onChange={(on) => {
              setFromEmpty(on && targets.length === 0);
              turn({ following: on, posts: onlyPosts }, on);
            }}
            testId="now-following-chip"
          >
            {t('now.following.chip')}
          </OnOffChip>
          {posts && (
            <OnOffChip on={onlyPosts} onChange={(on) => turn({ following, posts: on }, on)} testId="now-posts-chip">
              {t('now.posts.chip')}
            </OnOffChip>
          )}
        </ReachRow>
        {posts && (
          // The key makes it a new line after a second post, so it is said again.
          <p role="status" className="sr-only">
            {said && <span key={gone.length}>{said}</span>}
            {where && <span key={elsewhere.id}>{where}</span>}
          </p>
        )}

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
        {rowAtTop && join}
        {elsewhere && (
          <div className="rounded-card border border-dashed border-line px-4 pt-3 pb-1 text-small" data-testid="now-posted-where">
            <p className="break-words text-fg">{where}</p>
            <Link href={postPath(elsewhere.id)} className="inline-flex min-h-11 items-center gap-1.5 font-medium text-accent">
              {t('now.posts.where.see')}
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
        )}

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
        {state.status === 'error' && !rowAtTop && join}

        {feed && !nothingFollowed && (
          <>
            {head?.thin && (
              <div className="flex flex-col items-start gap-2">
                <p className="text-body text-fg" data-testid="now-thin">
                  {t('now.thin')}
                </p>
                {head.wider && <WiderButton to={head.wider} onChoose={chooseBelow} />}
              </div>
            )}
            {onlyPosts && recent.length === 0 && (
              <div className="flex flex-col items-start gap-2">
                <p className="text-body text-fg" data-testid="now-posts-none">
                  {t(following ? 'now.posts.none.following' : 'now.posts.none')}
                </p>
                {!following && wider && <WiderButton to={wider} onChoose={chooseBelow} />}
              </div>
            )}
            {following && !onlyPosts && feed.items.length === 0 && <p className="text-body text-muted">{t('now.following.none')}</p>}
            {fallback && (
              <p className="text-small text-muted" data-testid="now-fallback">
                {t('now.fallback', { place: placeName(fallback.place, lang) })}
              </p>
            )}

            {cut > 0 && list(recent.slice(0, cut), true)}
            {!rowAtTop && suggestions}
            {!rowAtTop && join}
            {(recent.length > cut || cut === 0) && list(recent.slice(cut), cut === 0)}
            {earlier.length > 0 && (
              <>
                <h3 className="text-title font-semibold text-fg" data-testid="now-older-heading">
                  {t(onlyPosts ? 'now.posts.older' : 'now.older.heading')}
                </h3>
                {list(earlier)}
              </>
            )}

            {/* Under the wider area's items, Older still asks for the place's own; once asked, it is done. */}
            {(!fallback || !feed.older) &&
              (feed.ended ? (
                <EndedLine t={t} posts={posts && !onlyPosts}>
                  <button type="button" onClick={() => chooseBelow('posts')} className={buttonClass('outline')} data-testid="now-posts-open">
                    {t('now.posts.ended.open')}
                  </button>
                </EndedLine>
              ) : feed.cursor || !feed.older ? (
                <button type="button" onClick={() => void more()} disabled={feed.busy} aria-busy={feed.busy || undefined} className={buttonClass('outline', 'self-center')} data-testid={feed.cursor ? 'now-more' : 'now-older'}>
                  {feed.failed ? t('now.retry') : feed.cursor ? t('now.more') : t('now.older')}
                </button>
              ) : (
                <p className="text-small text-muted" data-testid="now-end">
                  {t(!onlyPosts ? 'now.end' : shown.length > 0 ? 'now.posts.end' : 'now.posts.end.none')}
                </p>
              ))}
          </>
        )}
      </div>
      {allAnswer && <SuggestAll answer={allAnswer} onClose={() => setSeeAll(null)} />}
    </div>
  );
}
