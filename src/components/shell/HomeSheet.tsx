// The map route's sheet, rendered on the server (docs/DESIGN.md "Layout": peek = place name and a
// one-line summary; half = the feed). Three views: the country (nothing chosen yet), a place, a
// work's preview. The interactive parts are small client components (HomeSheetActions.tsx).

import { ArrowLeft, ArrowRight, Navigation, X } from 'lucide-react';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { FeedSections } from '@/components/feed/FeedSections';
import { buttonClass } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { LanguageSwitch } from '@/components/ui/LanguageSwitch';
import { Mark } from '@/components/ui/Mark';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { StageChip } from '@/components/ui/StageChip';
import { AboutPlaceLine } from '@/components/work/AboutHere';
import { WorkCard, workHeadline } from '@/components/work/WorkCard';
import type { AboutMark } from '@/lib/data/about';
import type { PlaceFeed, PlaceRef, WorkCardData } from '@/lib/data/types';
import { stageVar } from '@/lib/design/tokens';
import { formatTaka } from '@/lib/format';
import { PRECISIONS, STAGE_KEYS, placeCrumbName, placeName, stageLabel, type Lang, type Translator } from '@/lib/i18n';
import { placePath, workPath } from '@/lib/ids';
import type { ThemeChoice } from '@/lib/theme';
import { HomeCtas } from './HomeSheetActions';
import { FollowButton, FollowingLink, NearMeCard, SheetFocus, ShareButton, ThemeSwitch } from './HomeSheetLazy';

interface Words {
  lang: Lang;
  t: Translator;
}

export interface NowNumbers {
  n: number;
  taka: number | null;
  perPerson: number | null;
  byStage: { stage: (typeof STAGE_KEYS)[number]; n: number }[];
}

/** On wide screens the panel starts with the product's name; on phones the search pill carries the mark. */
function Brand({ t }: Pick<Words, 't'>) {
  return (
    <div className="mb-4 hidden items-center gap-2.5 lg:flex">
      <Mark className="size-9" />
      <div className="min-w-0">
        <p className="text-card leading-6 font-bold text-fg">{t('common.app.name')}</p>
        <p className="text-caption text-muted">{t('common.app.tagline')}</p>
      </div>
    </div>
  );
}

const closeClass = 'pressable tap -mr-2 inline-flex flex-none items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-fg';

/** "এখন ৪২টি কাজ" — the number on the place's chip — or what is true when there are none. */
export function nowLine({ t }: Words, now: NowNumbers, chosen: boolean): string {
  if (now.n === 0) return t(chosen ? 'map.now.noneChosen' : 'map.now.none');
  return t(chosen ? 'map.now.worksChosen' : 'map.now.works', { n: now.n });
}

/** The place's works now, stage by stage, and their value: the same count as its chip on the map. */
export function NowSummary({ lang, t, now, chosen, headingId, compact = false }: Words & { now: NowNumbers; chosen: boolean; headingId?: string; compact?: boolean }) {
  const stages = now.byStage.filter((s) => s.n > 0);
  const money = now.taka !== null && now.taka > 0 ? [t('map.now.taka', { taka: formatTaka(now.taka, lang) }), ...(now.perPerson ? [t('map.now.perPerson', { taka: formatTaka(now.perPerson, lang) })] : [])] : [];
  return (
    // A place's sheet has the count in its header already ("এখন ৭৩টি কাজ"): there the summary is two
    // quiet lines, so the works themselves start higher (review round 1, 9 Dec 2026).
    // (compact with no money line: nothing to see, so no empty row in the sheet's spacing either)
    <div className={compact ? (money.length ? '' : 'sr-only') : 'rounded-card border border-line bg-surface px-4 py-3'} data-testid="now-summary" data-n={now.n}>
      <p id={headingId} className={compact ? 'sr-only' : 'num text-title font-semibold text-fg'}>
        {nowLine({ lang, t }, now, chosen)}
      </p>
      {/* In a place's sheet the feed's section headings show these numbers right below: there the
          list is for screen readers only. */}
      {stages.length > 0 && (
        <ul className={compact ? 'sr-only' : 'mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-small text-fg'}>
          {stages.map((s) => (
            <li key={s.stage} className="num inline-flex items-center gap-1.5" data-stage={s.stage} data-n={s.n}>
              <span aria-hidden className="size-2.5 flex-none rounded-full" style={{ background: stageVar(s.stage) }} />
              {s.stage === 'tender_open' || s.stage === 'under_way' || s.stage === 'overdue'
                ? t(`map.now.stage.${s.stage}`, { n: s.n })
                : t('map.now.stage.other', { stage: stageLabel(s.stage, lang), n: s.n })}
            </li>
          ))}
        </ul>
      )}
      {money.length > 0 && (
        <p className={cn('num text-small text-muted', !compact && 'mt-1')}>
          {/* Where the line is too short for both, each stays whole. */}
          {money.map((fact, i) => (
            <Fragment key={fact}>
              {i > 0 && ' · '}
              <span className="inline-block">{fact}</span>
            </Fragment>
          ))}
        </p>
      )}
      {/* A place's sheet leaves this out (it said the same on every place and pushed the works down;
          the layers panel says it): review round 2. */}
      {!compact && <p className="mt-1.5 text-caption text-muted">{t('map.now.explain')}</p>}
    </div>
  );
}

/* ───────────────────────── the country ───────────────────────── */

export function CountryHeader({ t }: Words) {
  return (
    <div className="px-4 pb-3">
      <Brand t={t} />
      <div className="flex items-center gap-3">
        {/* (tabIndex -1: SheetFocus hands the keyboard here when the view changes under it) */}
        <h1 tabIndex={-1} className="min-w-0 flex-1 text-card font-semibold text-fg">{t('map.home.peek.title')}</h1>
        <SheetFocus view="country" />
        <LanguageSwitch variant="other" />
      </div>
      {/* The round near-me button's own icon, so the line points at what is on the screen. */}
      <p className="flex items-center gap-1.5 text-small text-muted" data-testid="peek-summary">
        <Navigation aria-hidden className="size-4 flex-none text-accent" />
        {/* Wraps rather than cut: the line is the first screen's one instruction (review round 2). */}
        <span className="min-w-0 lg:hidden">{t('map.home.peek.summary')}</span>
        <span className="hidden min-w-0 lg:inline">{t('map.home.peek.summaryWide')}</span>
      </p>
    </div>
  );
}

/** Every body takes `me`, the link to "My page" for a signed-in member (network step 3, C27): drawn by the page, on the server. */
export function CountryBody({ lang, t, feed, now, chosen, notice, themeChoice, me }: Words & { feed: PlaceFeed; now: NowNumbers; chosen: boolean; notice: string | null; themeChoice: ThemeChoice; me?: ReactNode }) {
  return (
    <div className="flex flex-col gap-6 px-4 pt-1 pb-8">
      <HomeCtas />
      {/* What DeshMap is, its sources and privacy: the country view's only links off the map (the feed below never ends). */}
      <nav aria-label={t('common.nav.more')} className="-mt-4">
        <ul className="flex flex-wrap items-center gap-x-5 text-small">
          {/* The way to /following, once anything is followed (the header has no room for it here). */}
          <li className="empty:hidden">
            <FollowingLink className="-ml-2.5" />
          </li>
          {me && <li>{me}</li>}
          <li>
            <Link href="/about" className="inline-flex min-h-11 items-center text-muted hover:text-fg" data-testid="home-about">
              {t('common.nav.about')}
            </Link>
          </li>
          <li>
            <Link href="/data" className="inline-flex min-h-11 items-center text-muted hover:text-fg" data-testid="home-data">
              {t('common.nav.data')}
            </Link>
          </li>
          <li>
            <Link href="/privacy" className="inline-flex min-h-11 items-center text-muted hover:text-fg" data-testid="home-privacy">
              {t('common.nav.privacy')}
            </Link>
          </li>
        </ul>
      </nav>
      {notice && (
        <p role="status" className="rounded-card border border-dashed border-line px-4 py-3 text-small text-muted">
          {notice}
        </p>
      )}

      <section aria-labelledby="home-country" className="flex flex-col gap-3">
        <h2 id="home-country" className="text-title font-semibold text-fg">
          {t('map.home.country.heading')}
        </h2>
        <NowSummary lang={lang} t={t} now={now} chosen={chosen} />
      </section>

      <FeedSections feed={feed} />

      <section aria-labelledby="home-stages" className="border-t border-line pt-5">
        <h2 id="home-stages" className="text-body font-semibold text-fg">
          {t('map.home.intro.heading')}
        </h2>
        <p className="mt-0.5 text-small text-muted">{t('map.home.intro.body')}</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {STAGE_KEYS.map((stage) => (
            <li key={stage}>
              <StageChip stage={stage} lang={lang} />
            </li>
          ))}
        </ul>
        <h3 className="mt-5 text-body font-semibold text-fg">{t('map.home.precision.heading')}</h3>
        <p className="mt-0.5 text-small text-muted">{t('map.home.precision.body')}</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {PRECISIONS.map((precision) => (
            <li key={precision}>
              <PrecisionBadge precision={precision} lang={lang} />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="home-settings">
        <h2 id="home-settings" className="text-body font-semibold text-fg">
          {t('map.home.settings.heading')}
        </h2>
        <div className="mt-3 flex flex-wrap gap-3">
          <LanguageSwitch />
          <ThemeSwitch serverChoice={themeChoice} />
        </div>
      </section>
    </div>
  );
}

/* ───────────────────────── a place ───────────────────────── */

export interface SheetPlace extends PlaceRef {
  parent: PlaceRef | null;
}

export function PlaceHeader({
  lang,
  t,
  place,
  now,
  chosen,
  closeHref,
  parentHref,
}: Words & { place: SheetPlace; now: NowNumbers; chosen: boolean; closeHref: string; parentHref?: string }) {
  return (
    <div className="px-4 pb-3">
      <Brand t={t} />
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 tabIndex={-1} className="text-card font-semibold text-fg" data-testid="place-title">
            {placeName(place, lang)}
          </h1>
          <SheetFocus view={place.placeId} />
          {/* The place above (one tap up; the sheet had a trail of its own that said the same and
              pushed the works down: review round 2), then what is true now. Wraps, never cut:
              "এখন কোনো কাজ চলছে না, টেন্ডার…" lost its point at the ellipsis. */}
          <div className="num text-small text-muted" data-testid="place-now">
            {place.parent &&
              (parentHref ? (
                <nav aria-label={t('map.place.trail')} className="inline">
                  <Link href={parentHref} scroll={false} className="relative text-muted no-underline after:absolute after:-inset-x-1 after:-inset-y-3.5 after:content-[''] hover:text-accent hover:underline" data-testid="place-up">
                    {placeCrumbName(place.parent, lang)}
                  </Link>
                </nav>
              ) : (
                placeCrumbName(place.parent, lang)
              ))}
            {place.parent && ' · '}
            <span>{nowLine({ lang, t }, now, chosen)}</span>
          </div>
        </div>
        <FollowingLink />
        <Link href={closeHref} aria-label={t('map.place.close')} title={t('map.place.close')} className={closeClass} data-testid="place-close" scroll={false}>
          <X aria-hidden className="size-5" />
        </Link>
      </div>
    </div>
  );
}

export function PlaceBody({
  lang,
  t,
  place,
  feed,
  now,
  chosen,
  posts,
  me,
}: Words & { place: SheetPlace; feed: PlaceFeed; now: NowNumbers; chosen: boolean; posts?: ReactNode; me?: ReactNode }) {
  const name = placeName(place, lang);
  const summary = <NowSummary lang={lang} t={t} now={now} chosen={chosen} compact />;
  return (
    <div className="flex flex-col gap-4 px-4 pt-1 pb-8">
      <NearMeCard placeId={place.placeId} />
      {/* The way to "My page" stands at the end of the money line, under the closing cross: the row of
          buttons below is full at 360 px. Its 44 px reach from the top of the sheet's body, which cuts
          what stands out of it, to just above those buttons. */}
      {me ? (
        <div className="flex items-end gap-1">
          {summary}
          <div className="-mt-1 -mr-2 -mb-3 ml-auto">{me}</div>
        </div>
      ) : (
        summary
      )}
      {/* One row of fixed height: the follow and share buttons arrive after the page (HomeSheetLazy)
          and must not move the feed when they do (no layout shift; review round 1). */}
      <div className="flex h-11 flex-nowrap items-center gap-2 whitespace-nowrap" data-testid="place-actions">
        <Link href={placePath(place)} className={buttonClass('soft', 'min-h-11 px-4 text-small')} data-testid="place-page-link">
          {t('map.place.pageShort')}
          <ArrowRight aria-hidden className="size-4" />
        </Link>
        <FollowButton kind="place" id={place.placeId} className="min-h-11 px-4 text-small" />
        <ShareButton kind="place" id={place.placeId} title={name} iconOnly />
      </div>
      {/* The posts under the first list of works: the sheet opens on what it always showed, and they are
          within reach, which the end of a feed that grows as it is read is not (network step 3, C26). */}
      <FeedSections feed={feed} between={posts} />
    </div>
  );
}

/* ───────────────────────── a work, chosen on the map ───────────────────────── */

export function WorkHeader({ t, backHref, backLabel }: Words & { backHref: string; backLabel: string }) {
  return (
    <div className="px-4 pb-3">
      <Brand t={t} />
      <div className="flex items-center gap-2">
        <Link href={backHref} className="pressable -ml-1 inline-flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-full px-1 text-small font-medium text-accent no-underline" data-testid="work-back" scroll={false}>
          <ArrowLeft aria-hidden className="size-4 flex-none" />
          <span className="truncate">{backLabel}</span>
        </Link>
        <Link href={backHref} aria-label={t('map.place.close')} title={backLabel} className={closeClass} scroll={false}>
          <X aria-hidden className="size-5" />
        </Link>
      </div>
      <h1 className="text-small font-medium text-muted">{t('map.work.label')}</h1>
    </div>
  );
}

export function WorkBody({ lang, t, card, about = [], posts, me }: Words & { card: WorkCardData; about?: readonly AboutMark[]; posts?: ReactNode; me?: ReactNode }) {
  const open = (
    <Link href={workPath(card.recordId)} className={buttonClass('primary', 'w-full')} data-testid="work-open">
      {t('map.work.open')}
      <ArrowRight aria-hidden className="size-5" />
    </Link>
  );
  return (
    <div className="flex flex-col gap-4 px-4 pt-1 pb-8" data-testid="work-preview">
      {/* The map is a picture: what its ring says is said here in words, for a screen reader (about-here A12). */}
      {about.length > 0 && (
        <p role="status" className="sr-only" data-testid="about-aria">
          {t('loc.about.aria', { headline: workHeadline(card, lang) })}
        </p>
      )}
      <WorkCard work={card} lang={lang} headingLevel="h2" />
      <AboutPlaceLine marks={about} lang={lang} t={t} />
      {me ? (
        <div className="flex items-center gap-2">
          {open}
          {me}
        </div>
      ) : (
        open
      )}
      {posts}
    </div>
  );
}
