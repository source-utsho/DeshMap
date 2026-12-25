// The feed's first page from the server (network step 1, SPEC A14, A25; PLAN §2d card C5): on
// `/?…&pane=stories` with the switch on, the map route's HTML already holds the feed pane with the
// first Now items, so a phone on a slow connection, or a browser without scripts, reads them at
// once, each a plain link to its work's story (/s/<rid>). HomeShell shows it over the panes until
// FeedPane is on screen with the same page (its `first`), then drops it in the same commit, so the
// list neither jumps nor shows twice.
//
// A server component: links, plain HTML and the sheet's lazy Follow and Share buttons only
// (HomeSheetLazy), so the map route's first-load JavaScript pays nothing for it. The markup copies
// FeedPane's frame, NowView's header and list, ReachRow, NowItemCard and a closed NowFold class for
// class, because those are client modules a server component cannot call into. e2e/net1-first.spec.ts
// holds the two copies to the same places on screen; a change to one of them changes this file too.
//
// "Pages to follow" has its room here too (SuggestionsSkeleton), at the top, where the live feed
// puts the row for a visitor who follows nothing: the server cannot know what a device follows, so
// a visitor who does follow something sees the list move up once when the scripts take over.
// A person's post (step 3, C24) is the same PostCard in both, here without its menu.
// What only scripts can work (tabs, "Post", Join, chips, Follow, Share, "Show more", the room for the row) is
// marked `data-needs-script` and is not drawn in a browser without scripts (globals.css), so
// nothing there looks tappable and does nothing.

import { ArrowLeft, Building, HardHat, PenLine } from 'lucide-react';
import { CommentsWords, Likes, PostCard } from '@/components/posts/PostCard';
import { FollowButton, ShareButton } from '@/components/shell/HomeSheetLazy';
import { storyPath } from '@/components/story/story-nav';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { WORK_TYPE_ICONS } from '@/components/ui/icons';
import { Money } from '@/components/ui/Money';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { cardTitleLine } from '@/components/work/card-lines';
import { workHeadline } from '@/components/work/WorkCard';
import type { PlaceRef } from '@/lib/data/types';
import type { NowEventItem, NowFoldItem, NowPage } from '@/lib/data/now';
import { stageVar } from '@/lib/design/tokens';
import { formatDate } from '@/lib/format';
import { placeName, uiWord, workTypeLabel, type Lang, type Translator } from '@/lib/i18n';
import type { Reach } from '@/lib/now/rules';
import { postPath } from '@/lib/posts/paths';
import type { PostItem } from '@/lib/posts/types';
import { EndedLine } from './EndedLine';
import { JoinLine } from './JoinLine';
import { SuggestionsSkeleton } from './SuggestionsSkeleton';

interface Words {
  lang: Lang;
  t: Translator;
}

export interface NowFirstProps extends Words {
  page: NowPage;
  /** The reach the page was asked with: NowView's default for the place (defaultReach). */
  reach: Reach;
  options: readonly Reach[];
  /** The place on the map, which the heading names when the page does not. */
  place: Pick<PlaceRef, 'placeId' | 'nameBn' | 'nameEn' | 'tier'> | null;
  /** The map's address without the pane: where "Back to the map" goes. */
  mapHref: string;
  /** The reader could join: the live pane has the Join line for them (step 2). */
  join?: boolean;
  /** People's posts are on (step 3). */
  posts?: boolean;
}

/** ReachRow's chipClass (a client module's export, which a server component cannot call). */
const chipClass = (on: boolean) =>
  cn(
    'pressable inline-flex min-h-11 items-center gap-1.5 rounded-full border px-2.5 text-small whitespace-nowrap',
    on ? 'border-accent bg-accent-soft font-medium text-fg' : 'border-line bg-surface text-fg hover:bg-surface-2',
  );

export function NowFirst({ lang, t, page, reach, options, place, mapHref, join, posts }: NowFirstProps) {
  const fallback = page.thin && page.items.length === 0 ? (page.fallback ?? null) : null;
  const shown = fallback ? fallback.items : page.items;
  const headingPlace = page.place ?? place;
  const heading =
    headingPlace && headingPlace.placeId !== 'BD' && reach !== 'country' ? t('now.heading.place', { place: placeName(headingPlace, lang, 'in') }) : t('now.heading.country');

  const joinLine = (bar: boolean) =>
    join && (
      <JoinLine bar={bar} lead={t('now.join.lead')}>
        <button type="button" className={buttonClass('primary', 'flex-none px-4')}>
          {t('now.join.button')}
        </button>
      </JoinLine>
    );

  return (
    // Its own `.dm-panes` frame, drawn as Panes draws the open feed pane (globals.css), so it is
    // the same box on a phone and the same dialog over the dimmed map on a wide screen.
    <div className="dm-panes" data-pane="stories" data-now-first="" data-testid="now-first">
      <section className="dm-pane" data-side="stories" aria-labelledby="now-first-label">
        <div className="flex h-full flex-col">
          <span id="now-first-label" className="sr-only">
            {t('now.rail')}
          </span>
          <div data-needs-script="" className="flex-none border-b border-line bg-bg pt-[env(safe-area-inset-top,0px)]">
            <div className="mx-auto flex max-w-[60rem] items-center gap-2 px-4">
              <div role="tablist" aria-label={t('now.tab.label')} className="flex min-w-0 flex-1 gap-1">
                {(['now', 'all'] as const).map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={id === 'now'}
                    tabIndex={id === 'now' ? 0 : -1}
                    className={cn(
                      'pressable relative inline-flex min-h-12 items-center px-3 text-body',
                      id === 'now' ? 'font-semibold text-fg after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-full after:bg-accent' : 'text-muted hover:text-fg',
                    )}
                  >
                    {t(`now.tab.${id}`)}
                  </button>
                ))}
              </div>
              {posts && (
                <button type="button" className={buttonClass('soft', 'min-h-11 flex-none px-4 text-small')} data-testid="post-button">
                  <PenLine aria-hidden className="size-5" />
                  {t('compose.post.button')}
                </button>
              )}
            </div>
          </div>

          {!posts && joinLine(true)}

          <div role="tabpanel" aria-label={t('now.tab.now')} className="min-h-0 flex-1">
            <div className="dm-pane-scroll">
              <header className="mx-auto flex max-w-[60rem] items-start gap-2 px-4 pt-2 pb-1">
                {/* A link before the scripts come; Panes then takes it as a tap on the map's tab. */}
                <a
                  href={mapHref}
                  data-pane="map"
                  data-pane-link=""
                  className="pressable tap -ml-2 inline-flex flex-none items-center justify-center rounded-full text-fg hover:bg-surface-2"
                  aria-label={t('now.back')}
                  title={t('now.back')}
                >
                  <ArrowLeft aria-hidden className="size-5" />
                </a>
                <div className="min-w-0 flex-1 pt-2">
                  <h2 className="text-title font-bold text-fg">{heading}</h2>
                  <p className="mt-0.5 text-caption text-muted">{t(posts ? 'now.posts.intro' : 'now.intro')}</p>
                </div>
              </header>

              <div className="mx-auto flex max-w-[60rem] flex-col gap-3 px-4 pt-1 pb-6">
                <div data-needs-script="" className="flex flex-wrap items-center gap-2">
                  <div role="radiogroup" aria-label={t('now.reach.label')} className="flex flex-wrap gap-2">
                    {options.map((r) => (
                      <button key={r} type="button" role="radio" aria-checked={r === reach} className={chipClass(r === reach)}>
                        {t(`now.reach.${r}`)}
                      </button>
                    ))}
                  </div>
                  <button type="button" aria-pressed={false} className={chipClass(false)}>
                    {t('now.following.chip')}
                  </button>
                  {posts && (
                    <button type="button" aria-pressed={false} className={chipClass(false)}>
                      {t('now.posts.chip')}
                    </button>
                  )}
                </div>

                <div data-needs-script="">
                  <SuggestionsSkeleton />
                </div>
                {posts && joinLine(false)}

                {page.thin && (
                  <div className="flex flex-col items-start gap-2">
                    <p className="text-body text-fg">{t('now.thin')}</p>
                    {page.wider && (
                      <button type="button" data-needs-script="" className={buttonClass('outline')}>
                        {t(`now.wider.${page.wider as Exclude<Reach, 'union'>}`)}
                      </button>
                    )}
                  </div>
                )}
                {fallback && <p className="text-small text-muted">{t('now.fallback', { place: placeName(fallback.place, lang) })}</p>}

                <ul className="flex flex-col gap-3">
                  {shown.map((item) => (
                    <li key={item.key} className="flex flex-col gap-3" data-key={item.key}>
                      {item.type === 'post' ? (
                        <FirstPost post={item.post} lang={lang} t={t} />
                      ) : item.type === 'event' ? (
                        <FirstCard item={item} lang={lang} t={t} />
                      ) : (
                        <FirstFold fold={item} lang={lang} t={t} />
                      )}
                    </li>
                  ))}
                </ul>

                {!fallback &&
                  (page.ended ? (
                    <EndedLine t={t} posts={posts}>
                      <button type="button" data-needs-script="" className={buttonClass('outline')}>
                        {t('now.posts.ended.open')}
                      </button>
                    </EndedLine>
                  ) : (
                    <button type="button" data-needs-script="" className={buttonClass('outline', 'self-center')}>
                      {page.nextCursor ? t('now.more') : t('now.older')}
                    </button>
                  ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/** LivePost as the server draws it: no menu, and the way to its comments a plain link to its own address. */
function FirstPost({ post, lang, t }: Words & { post: PostItem }) {
  return (
    <PostCard
      post={post}
      lang={lang}
      t={t}
      actions={
        <>
          <Likes n={post.likes} t={t} />
          <a href={postPath(post.id)} className="inline-flex min-h-11 min-w-11 items-center gap-1.5 text-muted no-underline hover:text-fg" data-testid="post-comments">
            <CommentsWords n={post.comments} none={t('posts.comments.open')} t={t} />
          </a>
        </>
      }
    />
  );
}

/** NowItemCard as the server draws it: the headline a plain link to the story. */
function FirstCard({ item, lang, t }: Words & { item: NowEventItem }) {
  const work = item.card;
  const TypeIcon = WORK_TYPE_ICONS[work.workType];
  const headline = workHeadline(work, lang);
  const title = cardTitleLine(work, headline);
  return (
    <article
      className="relative flex flex-col overflow-hidden rounded-card border border-line bg-surface py-3 pr-4 pl-5"
      data-testid="now-item"
      data-event={item.event}
      data-record-id={work.recordId}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: stageVar(work.stage) }} />
      <div className="flex flex-wrap items-center gap-2">
        <span aria-hidden className="flex size-8 flex-none items-center justify-center rounded-full" style={{ backgroundColor: stageVar(work.stage), color: 'var(--surface)' }}>
          <TypeIcon className="size-4" />
        </span>
        <span className="text-small font-semibold text-fg" data-testid="now-item-kind">
          {t(`now.kind.${item.event}`)}
        </span>
      </div>

      <p className="mt-2 text-body text-fg">{t(`now.say.${item.event}`, { date: formatDate(item.date, lang) })}</p>

      <h3 className="mt-1 text-card font-semibold text-fg">
        <a href={storyPath(work.recordId)} data-testid="now-item-link" className="clamp-3 text-fg no-underline after:absolute after:inset-0 after:content-['']">
          {headline}
          <span className="sr-only">
            {' '}
            — {uiWord('workType', lang)}: {workTypeLabel(work.workType, lang)}
          </span>
          {title && <span className="sr-only"> — {uiWord('officialTitle', lang)}: {title}</span>}
        </a>
      </h3>
      {title && (
        <p aria-hidden className="line-clamp-1 mt-0.5 text-small break-words text-muted">
          {title}
        </p>
      )}

      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-muted">
        {work.place && <span className="min-w-0 break-words">{placeName(work.place, lang)}</span>}
        <PrecisionBadge precision={work.precision} lang={lang} />
      </p>

      <div className="mt-2">
        <Money taka={work.valueTaka} kind={work.valueKind ?? undefined} lang={lang} />
      </div>

      {(work.office || work.firm) && (
        <div className="mt-2 flex flex-col gap-1 text-small text-muted">
          {work.office && (
            <p className="flex min-w-0 items-start gap-1.5">
              <Building aria-hidden className="mt-[0.1875rem] size-4 flex-none" />
              <span className="sr-only">{uiWord('office', lang)}: </span>
              <span className="clamp-2 min-w-0 break-words">{work.office.name}</span>
            </p>
          )}
          {work.firm && (
            <p className="flex min-w-0 items-start gap-1.5">
              <HardHat aria-hidden className="mt-[0.1875rem] size-4 flex-none" />
              <span className="sr-only">{uiWord('firm', lang)}: </span>
              <span className="clamp-2 min-w-0 break-words">{work.firm.name}</span>
            </p>
          )}
        </div>
      )}

      <div data-needs-script="" className="relative z-[1] mt-2.5 flex items-center gap-2">
        <FollowButton kind="work" id={work.recordId} className="min-h-11 px-4 text-small" />
        <ShareButton kind="work" id={work.recordId} title={headline} iconOnly />
      </div>
    </article>
  );
}

/** A closed NowFold: what one office did on one day, its works behind a button the scripts work. */
function FirstFold({ fold, lang, t }: Words & { fold: NowFoldItem }) {
  return (
    <article className="flex flex-col rounded-card border border-line bg-surface-2 p-4" data-testid="now-fold" data-event={fold.event} data-office-id={fold.officeId}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-small font-semibold text-fg">{t(`now.kind.${fold.event}`)}</span>
      </div>
      <p className="mt-2 flex min-w-0 items-start gap-1.5 text-small text-muted">
        <Building aria-hidden className="mt-[0.1875rem] size-4 flex-none" />
        <span className="sr-only">{uiWord('office', lang)}: </span>
        <span className="clamp-2 min-w-0 break-words">{fold.officeName}</span>
      </p>
      <p className="mt-2 text-body text-fg">{t(`now.fold.${fold.event}`, { n: fold.n, date: formatDate(fold.date, lang) })}</p>
      <button type="button" data-needs-script="" className={buttonClass('outline', 'mt-3 self-start')}>
        {t('now.fold.open', { n: fold.n })}
      </button>
    </article>
  );
}
