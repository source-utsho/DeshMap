import { Building, HardHat } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { cn } from '@/components/ui/cn';
import { DateText } from '@/components/ui/DateText';
import { WORK_TYPE_ICONS } from '@/components/ui/icons';
import { Money } from '@/components/ui/Money';
import { PrecisionBadge } from '@/components/ui/PrecisionBadge';
import { StageChip } from '@/components/ui/StageChip';
import type { WorkCardData } from '@/lib/data/types';
import { daysUntil, type DateInput } from '@/lib/format';
import { placeName, stageDateLabel, uiWord, workTypeLabel, type Lang } from '@/lib/i18n';
import { workPath } from '@/lib/ids';
import { cardShowsPlace, cardTitleLine } from './card-lines';

export interface WorkCardProps {
  work: WorkCardData;
  lang: Lang;
  /** The heading level in the page's outline: h3 under a feed section's h2 (default), h2 in a flat list. */
  headingLevel?: 'h2' | 'h3';
  /** Inside a place's feed: that place, which a card placed exactly there does not repeat. */
  feedPlaceId?: string;
  /** For tests and the styleguide; defaults to the present moment. */
  now?: DateInput;
  className?: string;
}

/** The plain headline in the page's language, else the other language's, else the source title. */
export function workHeadline(work: Pick<WorkCardData, 'headlineBn' | 'headlineEn' | 'title'>, lang: Lang): string {
  const own = lang === 'bn' ? work.headlineBn : work.headlineEn;
  const other = lang === 'bn' ? work.headlineEn : work.headlineBn;
  return own || other || work.title || uiWord('noTitle', lang);
}

/**
 * A work in a list (docs/SPEC.md §2, docs/DESIGN.md "Cards"): the stage bar on the leading edge, the
 * plain headline, where it is and how sure that is, the value (the loudest thing), the stage, the
 * one date that matters now, and who does or buys it. The whole card is one link to the work.
 * Renders on the server and in the browser (no hooks): words come from the glossary.
 */
export function WorkCard({ work, lang, headingLevel = 'h3', feedPlaceId, now, className }: WorkCardProps) {
  const TypeIcon = WORK_TYPE_ICONS[work.workType];
  const Heading = headingLevel;
  const days = work.keyDate ? daysUntil(work.keyDate, now) : null;
  const past = days !== null && days < 0;
  const headline = workHeadline(work, lang);
  const title = cardTitleLine(work, headline);
  const showPlace = cardShowsPlace(work, feedPlaceId);
  const party = work.firm ? { icon: HardHat, label: uiWord('firm', lang), name: work.firm.name } : work.office ? { icon: Building, label: uiWord('office', lang), name: work.office.name } : null;

  return (
    <Card stage={work.stage} className={cn('transition-colors duration-150 hover:border-muted/60', className)}>
      <div data-testid="work-card" data-work-id={work.workId} data-stage={work.stage} data-precision={work.precision}>
        <Heading className="clamp-2 text-card font-semibold text-fg">
          {/* The link's box covers the whole card: one tap target, one stop for the keyboard. */}
          <Link href={workPath(work.recordId)} className="text-fg no-underline after:absolute after:inset-0 after:content-['']">
            {headline}
            {/* The title is part of the link's name: two repairs by one office have the same
                headline, and a keyboard or screen-reader stop must tell them apart (review round 2). */}
            {/* (the browser puts a space before an out-of-flow span: a dash reads well after it, a full stop did not) */}
            {title && <span className="sr-only">— {uiWord('officialTitle', lang)}: {title}</span>}
          </Link>
        </Heading>
        {/* What exactly: the headline is a type and a place, the official title names the object.
            Read once, as part of the link above. */}
        {title && (
          <p aria-hidden className="clamp-2 mt-1 text-small break-words text-muted" data-testid="work-card-title">
            {title}
          </p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {work.place && showPlace && (
            <span className="inline-flex min-w-0 items-center gap-1 text-small text-muted">
              <TypeIcon aria-hidden className="size-4 flex-none" />
              <span className="sr-only">
                {uiWord('workType', lang)}: {workTypeLabel(work.workType, lang)}.
              </span>
              <span className="min-w-0 break-words">{placeName(work.place, lang)}</span>
            </span>
          )}
          {!showPlace && (
            <span className="inline-flex items-center text-muted">
              <TypeIcon aria-hidden className="size-4" />
              <span className="sr-only">
                {uiWord('workType', lang)}: {workTypeLabel(work.workType, lang)}.
              </span>
            </span>
          )}
          <PrecisionBadge precision={work.precision} lang={lang} />
        </div>

        <div className="mt-2.5 flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
          <Money taka={work.valueTaka} kind={work.valueKind ?? undefined} lang={lang} />
          <StageChip stage={work.stage} lang={lang} planStale={work.planStale} />
        </div>

        {(work.keyDate || party) && (
          <div className="mt-2.5 flex flex-col gap-0.5 text-small text-muted">
            {work.keyDate && (
              <p>
                {/* "Closes" or "Closed" is read from the clock: around midnight (when a tender closes) the
                    server's render and the browser's can differ, as DateText's "today" can */}
                <span suppressHydrationWarning>{stageDateLabel(work.stage, lang, past, { recordId: work.recordId })}</span> <DateText date={work.keyDate} lang={lang} now={now} className="text-fg" />
              </p>
            )}
            {party && (
              <p className="flex min-w-0 items-start gap-1.5">
                <party.icon aria-hidden className="mt-[0.1875rem] size-4 flex-none" />
                <span className="sr-only">{party.label}: </span>
                <span className="clamp-2 min-w-0 break-words">{party.name}</span>
              </p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
